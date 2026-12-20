use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};
use winit::window::Window;

#[derive(Default)]
pub struct Project {
    pub file: Option<PathBuf>,
    // Keep Ctrl+S bound to the current file while the editor validates
    // Ctrl+S the new JSON and checks whether to discard unsaved changes.
    pending: Option<PathBuf>,
}

fn dialog(window: &Window) -> rfd::FileDialog {
    rfd::FileDialog::new()
        .set_parent(window)
        .add_filter("Termnote JSON", &["json"])
}

fn filename(path: &Path) -> String {
    path.file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned()
}

impl Project {
    pub fn open(&mut self, window: &Window) -> io::Result<Option<(String, String)>> {
        self.pending = None;
        let Some(path) = dialog(window).pick_file() else {
            return Ok(None);
        };
        let text = fs::read_to_string(&path)?;
        let name = filename(&path);
        self.pending = Some(path);
        Ok(Some((name, text)))
    }

    pub fn accept(&mut self) -> bool {
        let Some(path) = self.pending.take() else {
            return false;
        };
        self.file = Some(path);
        true
    }

    pub fn save(
        &mut self,
        window: &Window,
        content: &str,
        save_as: bool,
    ) -> io::Result<Option<String>> {
        let current = self.file.as_deref();
        let path = match current {
            Some(path) if !save_as => path.to_owned(),
            _ => {
                let name = current
                    .map(filename)
                    .unwrap_or_else(|| "project.termnote.json".into());
                let Some(path) = dialog(window).set_file_name(name).save_file() else {
                    return Ok(None);
                };
                path
            }
        };
        if !path
            .extension()
            .is_some_and(|s| s.eq_ignore_ascii_case("json"))
        {
            return Err(io::Error::other(crate::locale::text("extension")));
        }
        write_session(&path, content)?;
        let name = filename(&path);
        self.file = Some(path);
        Ok(Some(name))
    }
}

// Write to a temporary file on the same volume before replacing the original.
fn write_session(path: &Path, content: &str) -> io::Result<()> {
    let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap_or(Path::new(".")))?;
    tmp.write_all(content.as_bytes())?;
    tmp.as_file().sync_all()?;
    tmp.persist(path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn replace_session() -> io::Result<()> {
        let folder = tempfile::tempdir()?;
        let path = folder.path().join("тест.json");
        write_session(&path, "{\"blocks\":[]}")?;
        write_session(&path, "{}")?;
        assert_eq!(fs::read_to_string(path)?, "{}");
        Ok(())
    }
}
