use std::{
    fs, io,
    path::{Path, PathBuf},
};
use winit::window::Window;

const PROJECT_EXTENSION: &str = "shellVell";

#[derive(Default)]
pub struct Project {
    pub file: Option<PathBuf>,
    // Keep Ctrl+S bound to the current file while the editor validates
    // the new notebook and checks whether to discard unsaved changes.
    pending: Option<PathBuf>,
}

fn dialog(window: &Window) -> rfd::FileDialog {
    rfd::FileDialog::new().set_parent(window)
}

fn check_extension(path: &Path) -> io::Result<()> {
    if path.extension().is_some_and(|ext| {
        ext.eq_ignore_ascii_case(PROJECT_EXTENSION) || ext.eq_ignore_ascii_case("json")
    }) {
        Ok(())
    } else {
        Err(io::Error::other(crate::locale::text("extension")))
    }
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
        let Some(path) = dialog(window)
            .add_filter("ShellVellum notebooks", &[PROJECT_EXTENSION, "json"])
            .pick_file()
        else {
            return Ok(None);
        };
        self.open_path(&path).map(Some)
    }

    pub fn open_path(&mut self, path: &Path) -> io::Result<(String, String)> {
        self.pending = None;
        check_extension(path)?;
        let path = std::path::absolute(path)?;
        let text = fs::read_to_string(&path)?;
        let name = filename(&path);
        self.pending = Some(path);
        Ok((name, text))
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
                    .unwrap_or_else(|| format!("project.{PROJECT_EXTENSION}"));
                let Some(path) = dialog(window)
                    .add_filter("ShellVellum notebook", &[PROJECT_EXTENSION])
                    .add_filter("JSON", &["json"])
                    .set_file_name(name)
                    .save_file()
                else {
                    return Ok(None);
                };
                path
            }
        };
        check_extension(&path)?;
        crate::storage::write_atomic(&path, content)?;
        let name = filename(&path);
        self.file = Some(path);
        Ok(Some(name))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opening_native_and_legacy_files_only_stages_the_path() -> io::Result<()> {
        let folder = tempfile::tempdir()?;
        let legacy = folder.path().join("old.termnote.json");
        let native = folder.path().join("Мой проект.SHELLVELL");
        let json = r#"{"version":1,"nextExecution":1,"active":-1,"blocks":[]}"#;
        fs::write(&legacy, json)?;
        fs::write(&native, json)?;

        let mut project = Project::default();
        project.open_path(&legacy)?;
        assert!(project.accept());
        let (name, text) = project.open_path(&native)?;
        assert_eq!(name, "Мой проект.SHELLVELL");
        assert_eq!(text, json);
        assert_eq!(project.file.as_deref(), Some(legacy.as_path()));
        assert!(
            project
                .open_path(&folder.path().join("missing.shellVell"))
                .is_err()
        );
        assert!(!project.accept());
        project.open_path(&native)?;
        assert!(project.accept());
        assert_eq!(project.file.as_deref(), Some(native.as_path()));
        Ok(())
    }

    #[test]
    fn replace_session() -> io::Result<()> {
        let folder = tempfile::tempdir()?;
        let path = folder.path().join("тест.json");
        crate::storage::write_atomic(&path, "{\"blocks\":[]}")?;
        crate::storage::write_atomic(&path, "{}")?;
        assert_eq!(fs::read_to_string(path)?, "{}");
        Ok(())
    }
}
