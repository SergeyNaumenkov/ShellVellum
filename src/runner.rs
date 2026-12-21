use std::{
    io::{self, BufRead, BufReader, Write},
    os::windows::{
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    },
    path::Path,
    process::{ChildStdin, ChildStdout, Command, Stdio},
    sync::mpsc::{self, Sender},
    thread,
};
use windows_sys::Win32::System::JobObjects::*;

#[derive(Debug, PartialEq, Eq)]
enum Outcome {
    Success,
    Error,
    Warning,
    Skipped,
}

impl Outcome {
    fn status(&self) -> &'static str {
        match self {
            Self::Success => "ok",
            Self::Error => "error",
            Self::Warning => "warning",
            Self::Skipped => "skipped",
        }
    }
}

struct Shell {
    _job: Option<OwnedHandle>,
    input: ChildStdin,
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
                concat!(
                    include_str!("variables.ps1"),
                    "\n",
                    include_str!("runner.ps1")
                ),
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
        let (Some(input), Some(output)) = (child.stdin.take(), child.stdout.take()) else {
            return Err(io::Error::other(crate::locale::text("startFailed")));
        };
        Ok(Self {
            _job: Some(job),
            input,
            output: BufReader::new(output),
            marker: String::new(),
        })
    }

    #[cfg(test)]
    fn execute(&mut self, code: &str, emit: impl FnMut(&str)) -> io::Result<Outcome> {
        self.request(&serde_json::json!(code), emit)
    }

    fn request(
        &mut self,
        data: &serde_json::Value,
        mut emit: impl FnMut(&str),
    ) -> io::Result<Outcome> {
        if self.marker.is_empty() {
            self.output.read_line(&mut self.marker)?;
            self.marker = self.marker.trim().to_owned();
            if self.marker.is_empty() {
                return Err(io::Error::other(crate::locale::text("startFailed")));
            }
        }
        writeln!(self.input, "{data}")?;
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
                return match status {
                    "0" => Ok(Outcome::Success),
                    "1" => Ok(Outcome::Error),
                    "2" => Ok(Outcome::Warning),
                    "3" => Ok(Outcome::Skipped),
                    _ => Err(io::Error::new(
                        io::ErrorKind::InvalidData,
                        "Unknown shell status",
                    )),
                };
            }
            emit(&text);
        }
    }
}

enum Request {
    Run(serde_json::Value),
    Variables(serde_json::Value),
}

pub struct Runner {
    _job: Option<OwnedHandle>,
    tx: Sender<Request>,
}
impl Runner {
    pub fn start(
        dir: Option<&Path>,
        send: impl Fn(&str, &str) + Send + 'static,
    ) -> io::Result<Self> {
        let mut shell = Shell::start(dir)?;
        // Keep only the UI's job handle so Stop can interrupt a blocked reader.
        let job = shell._job.take();
        let (tx, rx) = mpsc::channel::<Request>();
        thread::spawn(move || {
            for request in rx {
                // Inspection shares the command queue but never emits notebook output or done.
                let code = match request {
                    Request::Run(code) => code,
                    Request::Variables(data) => {
                        let mut reply = String::new();
                        match shell.request(&data, |part| reply.push_str(part)) {
                            Ok(Outcome::Success) => send("variables", &reply),
                            Ok(_) => send("variableError", ""),
                            Err(_) => {
                                send("sessionLost", "");
                                break;
                            }
                        }
                        continue;
                    }
                };
                let mut bytes = 0;
                let mut lines = 0;
                match shell.request(&code, |s| {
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
                    Ok(outcome) => send("done", outcome.status()),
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
    pub fn run(&self, code: serde_json::Value) -> io::Result<()> {
        self.enqueue(Request::Run(code))
    }

    pub fn variables(&self, data: &str) -> io::Result<()> {
        let change: serde_json::Value = serde_json::from_str(data)?;
        self.enqueue(Request::Variables(serde_json::json!({"change":change})))
    }

    fn enqueue(&self, request: Request) -> io::Result<()> {
        self.tx
            .send(request)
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
        let receive = || {
            rx.recv_timeout(std::time::Duration::from_secs(8))
                .map_err(io::Error::other)
        };
        assert_eq!(receive()?, ("output".into(), "ready".into()));
        drop(runner);
        assert_eq!(receive()?.0, "output");
        assert_eq!(receive()?, ("done".into(), "closed".into()));
        Ok(())
    }
    #[test]
    fn notebook() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let mut shell = Shell::start(Some(dir.path()))?;
        assert_eq!(shell.execute("$n = 40\ncd ..", |_| {})?, Outcome::Success);
        let mut text = String::new();
        assert_eq!(
            shell.execute("'Привет'; $n + 2; $pwd.Path", |s| text.push_str(s))?,
            Outcome::Success
        );
        let parent = dir
            .path()
            .parent()
            .ok_or_else(|| io::Error::other("Temporary directory has no parent"))?;
        assert!(
            text.contains("Привет")
                && text.contains("42")
                && text.contains(&*parent.to_string_lossy()),
            "{text}"
        );
        assert_eq!(shell.execute("throw 'oops'", |_| {})?, Outcome::Error);
        assert_eq!(shell.execute("Write-Error 'oops'", |_| {})?, Outcome::Error);
        assert_eq!(shell.execute("cmd.exe /c exit 7", |_| {})?, Outcome::Error);
        assert_eq!(shell.execute("$n", |_| {})?, Outcome::Success);
        Ok(())
    }
    #[test]
    fn distinguish_native_stderr_from_failures() -> io::Result<()> {
        let mut shell = Shell::start(None)?;
        let mut output = String::new();
        let notice = r#"cmd.exe /c "echo installed & echo.1>&2 & echo notice 1>&2 & echo update 1>&2 & exit /b 0""#;
        assert_eq!(
            shell.execute(notice, |s| output.push_str(s))?,
            Outcome::Warning
        );
        for expected in ["installed", "notice", "update"] {
            assert!(output.contains(expected), "{output}");
        }
        for metadata in [
            "CategoryInfo",
            "FullyQualifiedErrorId",
            "NativeCommandError",
            "System.Management.Automation.RemoteException",
        ] {
            assert!(!output.contains(metadata), "{output}");
        }
        assert_eq!(
            shell.execute("Write-Warning 'check'", |_| {})?,
            Outcome::Warning
        );
        assert_eq!(
            shell.execute("Write-Warning 'check'; Write-Error 'bad'", |_| {})?,
            Outcome::Error
        );
        output.clear();
        assert_eq!(
            shell.execute(r#"cmd.exe /c "echo failed 1>&2 & exit /b 7""#, |s| output
                .push_str(s))?,
            Outcome::Error
        );
        assert!(
            output.contains("failed") && output.contains("Exit code: 7"),
            "{output}"
        );
        assert_eq!(shell.execute("'clean'", |_| {})?, Outcome::Success);
        Ok(())
    }

    #[test]
    fn source_blocks_are_data_and_refresh_on_each_run() -> io::Result<()> {
        let mut shell = Shell::start(None)?;
        let mut text = String::new();
        let data = serde_json::json!({
            "code": "$blocks.myScript; $blocks.other",
            "snippets": [
                {"name":"myScript", "source":"print('hello')\nprint(42)"},
                {"name":"other", "source":"throw 'not executed'"}
            ]
        });
        assert_eq!(
            shell.request(&data, |s| text.push_str(s))?,
            Outcome::Success
        );
        assert_eq!(
            text.lines().collect::<Vec<_>>(),
            ["print('hello')", "print(42)", "throw 'not executed'"]
        );
        text.clear();
        let data = serde_json::json!({"code":"$blocks.Count","snippets":[]});
        assert_eq!(
            shell.request(&data, |s| text.push_str(s))?,
            Outcome::Success
        );
        assert_eq!(text.trim(), "0");
        Ok(())
    }

    #[test]
    fn block_input_is_a_literal_string() -> io::Result<()> {
        let mut shell = Shell::start(None)?;
        for answer in ["Привет \"мир\" $HOME", ""] {
            let request = serde_json::json!({
                "code": "'[' + $blockInput + ']'",
                "blockInput": answer,
                "snippets": []
            });
            let mut output = String::new();
            assert_eq!(
                shell.request(&request, |text| output.push_str(text))?,
                Outcome::Success
            );
            assert_eq!(output.trim_end(), format!("[{answer}]"));
        }
        Ok(())
    }

    #[test]
    fn conditions_use_live_values_and_never_execute_the_command() -> io::Result<()> {
        let mut shell = Shell::start(None)?;
        assert_eq!(shell.execute("$n = 42", |_| {})?, Outcome::Success);
        for (expression, expected) in [
            ("$n -eq 42 -and $forms.deploy.verbose", Outcome::Success),
            ("$forms.deploy.verbose -eq $false", Outcome::Skipped),
            ("$false", Outcome::Skipped),
            ("'false'", Outcome::Error),
            ("throw 'bad condition'", Outcome::Error),
            ("$n -eq", Outcome::Error),
        ] {
            let request = serde_json::json!({
                "code": "throw 'body must not run'",
                "condition": expression,
                "forms": [{"name":"deploy","fields":[{"key":"verbose","value":true}]}],
                "snippets": []
            });
            let mut output = String::new();
            let result = shell.request(&request, |s| output.push_str(s))?;
            assert_eq!(result, expected, "{expression}: {output}");
            assert!(!output.contains("body must not run"));
            assert_eq!(output.is_empty(), result != Outcome::Error);
        }
        Ok(())
    }

    #[test]
    fn forms_preserve_types_and_refresh_between_commands() -> io::Result<()> {
        let mut shell = Shell::start(None)?;
        let mut request = serde_json::json!({
            "code": "$forms.deploy.server; $forms.deploy.port + 1; $forms.deploy.verbose -is [bool]; $forms.deploy.verbose; $forms.deploy.env",
            "forms": [{"name":"deploy","fields":[
                {"key":"server","value":"$(throw 'literal')"},
                {"key":"port","value":8080},
                {"key":"verbose","value":false},
                {"key":"env","value":"Local"}
            ]}],
            "snippets": []
        });
        let mut output = String::new();
        assert_eq!(
            shell.request(&request, |s| output.push_str(s))?,
            Outcome::Success
        );
        assert_eq!(
            output.lines().collect::<Vec<_>>(),
            ["$(throw 'literal')", "8081", "True", "False", "Local"]
        );
        request["forms"] = serde_json::json!([]);
        request["code"] = serde_json::json!("$forms.ContainsKey('deploy')");
        output.clear();
        assert_eq!(
            shell.request(&request, |s| output.push_str(s))?,
            Outcome::Success
        );
        assert_eq!(output.trim(), "False");
        Ok(())
    }

    #[test]
    fn inspect_and_edit_session() -> io::Result<()> {
        let mut shell = Shell::start(None)?;
        assert_eq!(
            shell.execute(
                "$n=42; $word='hello'; $xs=1,2; $obj=[pscustomobject]@{test=123}; $flag=$true",
                |_| {}
            )?,
            Outcome::Success
        );
        let mut reply = String::new();
        assert_eq!(
            shell.request(&serde_json::json!({"change":null}), |s| reply.push_str(s))?,
            Outcome::Success,
            "{reply}"
        );
        let items: Vec<serde_json::Value> = serde_json::from_str(&reply)?;
        assert_eq!(items.len(), 5, "{reply}");
        assert!(
            items
                .iter()
                .any(|v| v["name"] == "xs" && v["children"][1]["value"] == "2")
        );
        assert!(
            items
                .iter()
                .any(|v| v["name"] == "obj" && v["children"][0]["value"] == "123")
        );
        for (name, kind, value, valid) in [
            ("n", "Int32", "abc", false),
            ("n", "Int32", "12", true),
            ("word", "String", "$(42)", true),
            ("flag", "Boolean", "false", true),
        ] {
            let change = serde_json::json!({"change":{"name":name,"type":kind,"value":value}});
            assert_eq!(
                shell.request(&change, |_| {})?,
                if valid {
                    Outcome::Success
                } else {
                    Outcome::Error
                }
            );
        }
        let mut text = String::new();
        assert_eq!(
            shell.execute("$n+1; $word; $flag", |s| text.push_str(s))?,
            Outcome::Success
        );
        assert_eq!(text.lines().collect::<Vec<_>>(), ["13", "$(42)", "False"]);
        Ok(())
    }
}
