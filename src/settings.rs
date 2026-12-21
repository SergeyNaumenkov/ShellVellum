use crate::storage::write_atomic;
use serde_json::{Map, Value};
use std::{
    env, fs,
    io::{self, Write},
    path::{Path, PathBuf},
};

const DEFAULT_LANGUAGE: &str = "en";

pub const SCHEMA: &str = include_str!("../ui/settings.json");
static FIELDS: std::sync::LazyLock<Map<String, Value>> =
    std::sync::LazyLock::new(|| serde_json::from_str(SCHEMA).expect("Invalid settings schema"));

fn valid(key: &str, value: &Value) -> bool {
    let Some(field) = FIELDS.get(key) else {
        return false;
    };
    if key == "theme" {
        return value.as_str().is_some_and(crate::themes::contains);
    }
    match field["options"].as_array() {
        Some(choices) => choices.contains(value),
        None => value.is_boolean(),
    }
}

// Only expose recognized preferences to the WebView, never arbitrary file contents.
pub fn initial_values() -> String {
    let settings = directory().and_then(|dir| load(&dir)).unwrap_or_default();
    let mut values = settings.values;
    values.retain(|key, value| valid(key, value));
    Value::Object(values).to_string().replace('<', "\\u003c")
}

pub fn save_changes(data: &str) -> io::Result<&'static str> {
    let changes: Map<String, Value> = serde_json::from_str(data)?;
    apply_changes(&directory()?, changes)
}

fn apply_changes(dir: &Path, changes: Map<String, Value>) -> io::Result<&'static str> {
    if changes.iter().any(|(key, value)| !valid(key, value)) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "Invalid preference",
        ));
    }
    let mut settings = load(dir)?;
    settings.values.extend(changes);
    settings.save(dir)?;
    Ok(settings.language())
}
pub(crate) fn directory() -> io::Result<PathBuf> {
    let root = env::var_os("APPDATA").ok_or_else(|| io::Error::other("APPDATA"))?;
    Ok(PathBuf::from(root).join("ShellVellum"))
}

pub(crate) fn legacy_directory(dir: &Path) -> PathBuf {
    dir.with_file_name("Termnote")
}

pub fn load_language() -> &'static str {
    directory()
        .and_then(|dir| load(&dir))
        .map(|settings| settings.language())
        .unwrap_or(DEFAULT_LANGUAGE)
}

pub fn save_language(language: &str) -> io::Result<()> {
    let dir = directory()?;
    // Read the latest file so another window's unrelated settings survive.
    let mut settings = load(&dir)?;
    settings.set_language(language);
    settings.save(&dir)
}

// Keep fields from newer versions even when this build does not use them.
#[derive(Default)]
struct Settings {
    values: Map<String, Value>,
}

impl Settings {
    fn language(&self) -> &'static str {
        match self.values.get("language").and_then(Value::as_str) {
            Some("ru") => "ru",
            _ => DEFAULT_LANGUAGE,
        }
    }

    fn set_language(&mut self, language: &str) {
        self.values.insert("language".into(), Value::from(language));
    }

    fn save(&self, dir: &Path) -> io::Result<()> {
        fs::create_dir_all(dir)?;
        let json = serde_json::to_string_pretty(&self.values)?;
        write_atomic(&dir.join("settings.json"), &json)
    }
}

fn load(dir: &Path) -> io::Result<Settings> {
    load_from(dir, Some(&legacy_directory(dir)))
}

fn read_preference(dir: &Path, legacy: Option<&Path>, name: &str) -> io::Result<Vec<u8>> {
    match fs::read(dir.join(name)) {
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            legacy.map_or(Err(err), |dir| fs::read(dir.join(name)))
        }
        result => result,
    }
}

fn load_from(dir: &Path, legacy: Option<&Path>) -> io::Result<Settings> {
    let mut settings = Settings::default();
    let current = fs::read(dir.join("settings.json"));
    let importing = current
        .as_ref()
        .is_err_and(|e| e.kind() == io::ErrorKind::NotFound)
        && legacy.is_some();
    let source = if let (true, Some(legacy)) = (importing, legacy) {
        fs::read(legacy.join("settings.json"))
    } else {
        current
    };
    match source {
        Ok(bytes) => {
            // Accept UTF-8 files edited with Windows tools that add a BOM.
            let json = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(&bytes);
            match serde_json::from_slice::<Value>(json) {
                Ok(Value::Object(values)) => {
                    settings = Settings { values };
                    let theme = match settings.values.get("theme").and_then(Value::as_str) {
                        Some("termnote-dark") => Some("shellvellum-dark"),
                        Some("termnote-light") => Some("shellvellum-light"),
                        _ => None,
                    };
                    if let Some(theme) = theme {
                        settings.values.insert("theme".into(), Value::from(theme));
                    }
                    if !importing
                        && theme.is_none()
                        && matches!(
                            settings.values.get("language").and_then(Value::as_str),
                            Some("en" | "ru")
                        )
                    {
                        return Ok(settings);
                    }
                }
                _ => {
                    // Do not overwrite an unreadable document without a recoverable copy.
                    fs::create_dir_all(dir)?;
                    let mut backup = tempfile::Builder::new()
                        .prefix("settings-invalid-")
                        .suffix(".bak")
                        .tempfile_in(dir)?;
                    backup.write_all(&bytes)?;
                    backup.as_file().sync_all()?;
                    backup.keep()?;
                }
            }
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            // Only consult the old preference when no JSON file exists.
            match read_preference(dir, legacy, "language.txt") {
                Ok(old) if std::str::from_utf8(&old).is_ok_and(|s| s.trim() == "ru") => {
                    settings.set_language("ru");
                }
                Err(err)
                    if !matches!(
                        err.kind(),
                        io::ErrorKind::NotFound | io::ErrorKind::InvalidData
                    ) =>
                {
                    return Err(err);
                }
                _ => {}
            }
        }
        Err(err) => return Err(err),
    }
    settings.set_language(settings.language());
    settings.save(dir)?;
    Ok(settings)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn changes_are_validated_and_merged() -> io::Result<()> {
        let temp = tempfile::tempdir()?;
        let dir = temp.path();
        for (key, field) in FIELDS.iter() {
            assert!(valid(key, &field["default"]), "{key}");
        }
        let update = |s: &str| apply_changes(dir, serde_json::from_str(s)?);
        update(r##"{"language":"ru","accent":"#70e1bc","fontSize":18}"##)?;
        update(r#"{"lineNumbers":false}"#)?;
        assert!(update(r#"{"fontSize":-1,"language":"en"}"#).is_err());
        assert!(update(r#"{"unknown":true}"#).is_err());
        let saved = load(dir)?;
        assert_eq!(saved.language(), "ru");
        assert_eq!(saved.values["fontSize"], 18);
        assert_eq!(saved.values["lineNumbers"], false);
        Ok(())
    }

    #[test]
    fn first_launch_creates_english_settings() -> io::Result<()> {
        let temp = tempfile::tempdir()?;
        let dir = temp.path().join("ShellVellum");
        assert_eq!(load_from(&dir, None)?.language(), "en");
        let file: Value = serde_json::from_slice(&fs::read(dir.join("settings.json"))?)?;
        assert_eq!(file["language"], "en");
        Ok(())
    }

    #[test]
    fn imports_termnote_settings_once() -> io::Result<()> {
        let temp = tempfile::tempdir()?;
        let dir = temp.path().join("ShellVellum");
        let legacy = legacy_directory(&dir);
        fs::create_dir(&legacy)?;
        let original = r#"{"language":"ru","theme":"termnote-light","fontSize":18}"#;
        fs::write(legacy.join("settings.json"), original)?;
        let mut settings = load(&dir)?;
        assert_eq!(settings.language(), "ru");
        assert_eq!(settings.values["theme"], "shellvellum-light");
        assert_eq!(settings.values["fontSize"], 18);
        settings.set_language("en");
        settings.save(&dir)?;
        assert_eq!(load(&dir)?.language(), "en");
        assert_eq!(fs::read_to_string(legacy.join("settings.json"))?, original);
        Ok(())
    }

    #[test]
    fn migration_preserves_legacy_file_but_json_wins_afterwards() -> io::Result<()> {
        let temp = tempfile::tempdir()?;
        let dir = temp.path();
        fs::write(dir.join("language.txt"), "ru\r\n")?;
        let mut settings = load(dir)?;
        assert_eq!(settings.language(), "ru");
        settings.set_language("en");
        settings.save(dir)?;
        assert_eq!(load(dir)?.language(), "en");
        assert_eq!(fs::read_to_string(dir.join("language.txt"))?, "ru\r\n");
        Ok(())
    }

    #[test]
    fn unknown_fields_survive_language_changes() -> io::Result<()> {
        let temp = tempfile::tempdir()?;
        let dir = temp.path();
        fs::write(
            dir.join("settings.json"),
            "\u{feff}{\"language\":42,\"editor\":{\"size\":16}}",
        )?;
        let mut settings = load(dir)?;
        assert_eq!(settings.language(), "en");
        settings.set_language("ru");
        settings.save(dir)?;
        let reloaded = load(dir)?;
        assert_eq!(reloaded.language(), "ru");
        assert_eq!(reloaded.values["editor"]["size"], 16);
        Ok(())
    }

    #[test]
    fn malformed_json_is_backed_up_before_recovery() -> io::Result<()> {
        let temp = tempfile::tempdir()?;
        let dir = temp.path();
        fs::write(dir.join("settings.json"), "{bad")?;
        assert_eq!(load(dir)?.language(), "en");
        assert_eq!(load(dir)?.language(), "en");
        let backups: Vec<_> = fs::read_dir(dir)?
            .filter_map(Result::ok)
            .filter(|f| f.path().extension().is_some_and(|ext| ext == "bak"))
            .collect();
        assert_eq!(backups.len(), 1);
        assert_eq!(fs::read_to_string(backups[0].path())?, "{bad");
        Ok(())
    }
}
