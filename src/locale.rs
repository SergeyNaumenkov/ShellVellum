use serde_json::Value;
use std::{
    env, fs, io,
    path::PathBuf,
    sync::{
        LazyLock,
        atomic::{AtomicBool, Ordering},
    },
};

pub const MESSAGES: &str = include_str!("../ui/messages.json");
static TRANSLATIONS: LazyLock<Value> =
    LazyLock::new(|| serde_json::from_str(MESSAGES).expect("Invalid messages.json"));

// The PowerShell worker shares the UI language so switching languages
// preserves the running process and its session variables.
static ENGLISH: LazyLock<AtomicBool> =
    LazyLock::new(|| AtomicBool::new(preference_path().map_or(true, |path| read_english(&path))));

fn read_english(path: &std::path::Path) -> bool {
    !fs::read_to_string(path).is_ok_and(|saved| saved.trim() == "ru")
}

fn preference_path() -> io::Result<PathBuf> {
    let root = env::var_os("APPDATA").ok_or_else(|| io::Error::other("APPDATA"))?;
    Ok(PathBuf::from(root).join("Termnote").join("language.txt"))
}

pub fn current() -> &'static str {
    if ENGLISH.load(Ordering::Relaxed) {
        "en"
    } else {
        "ru"
    }
}

pub fn set(language: &str) -> io::Result<()> {
    if !matches!(language, "en" | "ru") {
        return Err(io::Error::other("Unsupported language"));
    }
    ENGLISH.store(language == "en", Ordering::Relaxed);
    write_preference(&preference_path()?, language)
}

fn write_preference(path: &std::path::Path, language: &str) -> io::Result<()> {
    fs::create_dir_all(path.parent().unwrap())?;
    fs::write(path, language)
}

pub fn text(key: &'static str) -> &'static str {
    TRANSLATIONS[key][current()].as_str().unwrap_or(key)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preference_survives_reload() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("Termnote/language.txt");
        assert!(read_english(&path));
        write_preference(&path, "unknown")?;
        assert!(read_english(&path));
        write_preference(&path, "en")?;
        assert!(read_english(&path));
        write_preference(&path, "ru")?;
        assert!(!read_english(&path));
        Ok(())
    }

    #[test]
    fn both_languages_have_every_translation() {
        for (key, entry) in TRANSLATIONS.as_object().unwrap() {
            for lang in ["ru", "en"] {
                assert!(
                    entry[lang].as_str().is_some_and(|s| !s.trim().is_empty()),
                    "{key}.{lang}"
                );
            }
        }
    }
}
