use std::{
    io::{self, BufRead, BufReader, Write},
    os::windows::{
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    },
    path::Path,
    process::{Child, ChildStdout, Command, Stdio},
    sync::mpsc::{self, Sender},
    thread,
};
use windows_sys::Win32::System::JobObjects::*;

struct Shell {
    _job: Option<OwnedHandle>,
    child: Child,
    output: BufReader<ChildStdout>,
    marker: String,
}

impl Shell {
    fn start(dir: Option<&Path>) -> io::Result<Self> {
        // Closing the last job handle also stops programs started by the shell.
        let job = unsafe {
            let raw = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if raw.is_null() {
                return Err(io::Error::last_os_error());
            }
            let handle = OwnedHandle::from_raw_handle(raw);
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                raw,
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                std::mem::size_of_val(&limits) as u32,
            ) == 0
            {
                return Err(io::Error::last_os_error());
            }
            handle
        };
        let mut cmd = Command::new("powershell.exe");
        if let Some(path) = dir {
            cmd.current_dir(path);
        }
        let mut child = cmd
            .args([
                "-NoLogo",
                "-NoProfile",
                "-NonInteractive",
                "-Command",
                include_str!("runner.ps1"),
            ])
            .creation_flags(0x08000000)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        // Both handles remain owned and valid throughout the call.
        if unsafe { AssignProcessToJobObject(job.as_raw_handle(), child.as_raw_handle()) } == 0 {
            let error = io::Error::last_os_error();
            let _ = child.kill();
            return Err(error);
        }
        let output = BufReader::new(child.stdout.take().unwrap());
        Ok(Self {
            _job: Some(job),
            child,
            output,
            marker: String::new(),
        })
    }

    fn execute(&mut self, code: &str, mut emit: impl FnMut(&str)) -> io::Result<bool> {
        if self.marker.is_empty() {
            self.output.read_line(&mut self.marker)?;
            self.marker = self.marker.trim().to_owned();
            if self.marker.is_empty() {
                return Err(io::Error::other(crate::locale::text("startFailed")));
            }
        }
        writeln!(
            self.child.stdin.as_mut().unwrap(),
            "{}",
            serde_json::json!(code)
        )?;
        let mut buf = Vec::new();
        loop {
            buf.clear();
            use std::io::Read;
            if self
                .output
                .by_ref()
                .take(1024 * 1024)
                .read_until(b'\n', &mut buf)?
                == 0
            {
                return Err(io::Error::other(crate::locale::text("sessionEnded")));
            }
            let text = String::from_utf8_lossy(&buf);
            let line = text.trim_end_matches(['\r', '\n']);
            if let Some((tail, status)) = line.rsplit_once(&self.marker) {
                if !tail.is_empty() {
                    emit(tail)
                }
                return Ok(status == "0");
            }
            emit(&text);
        }
    }
}

pub struct Runner {
    _job: Option<OwnedHandle>,
    tx: Sender<String>,
}
impl Runner {
    pub fn start(
        dir: Option<&Path>,
        send: impl Fn(&str, &str) + Send + 'static,
    ) -> io::Result<Self> {
        let mut shell = Shell::start(dir)?;
        // Keep only the UI's job handle so Stop can interrupt a blocked reader.
        let job = shell._job.take();
        let (tx, rx) = mpsc::channel::<String>();
        thread::spawn(move || {
            for code in rx {
                let mut bytes = 0;
                let mut lines = 0;
                match shell.execute(&code, |s| {
                    if bytes >= 1024 * 1024 || lines >= 10000 {
                        return;
                    }
                    bytes += s.len();
                    lines += 1;
                    send("output", s);
                    if bytes >= 1024 * 1024 || lines >= 10000 {
                        send("output", crate::locale::text("limit"));
                    }
                }) {
                    Ok(ok) => send("done", if ok { "ok" } else { "error" }),
                    Err(e) => {
                        send("output", &e.to_string());
                        send("done", "closed");
                        break;
                    }
                }
            }
        });
        Ok(Self { _job: job, tx })
    }
    pub fn run(&self, code: String) -> io::Result<()> {
        self.tx
            .send(code)
            .map_err(|_| io::Error::other(crate::locale::text("sessionClosed")))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stop_interrupts_running_cell() -> io::Result<()> {
        let (tx, rx) = mpsc::channel();
        let runner = Runner::start(None, move |event, text| {
            let _ = tx.send((event.to_owned(), text.trim().to_owned()));
        })?;
        runner.run("'ready'; Start-Sleep -Seconds 30".into())?;
        let receive = || rx.recv_timeout(std::time::Duration::from_secs(8)).unwrap();
        assert_eq!(receive(), ("output".into(), "ready".into()));
        drop(runner);
        assert_eq!(receive().0, "output");
        assert_eq!(receive(), ("done".into(), "closed".into()));
        Ok(())
    }
    #[test]
    fn notebook() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let mut shell = Shell::start(Some(dir.path()))?;
        assert!(shell.execute("$n = 40\ncd ..", |_| {})?);
        let mut text = String::new();
        assert!(shell.execute("'Привет'; $n + 2; $pwd.Path", |s| text.push_str(s))?);
        assert!(
            text.contains("Привет")
                && text.contains("42")
                && text.contains(&*dir.path().parent().unwrap().to_string_lossy()),
            "{text}"
        );
        assert!(!shell.execute("throw 'oops'", |_| {})?);
        assert!(!shell.execute("Write-Error 'oops'", |_| {})?);
        assert!(!shell.execute("cmd.exe /c exit 7", |_| {})?);
        assert!(shell.execute("$n", |_| {})?);
        Ok(())
    }
}
