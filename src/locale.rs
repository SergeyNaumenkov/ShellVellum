use serde_json::Value;
use std::{
    io,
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
static ENGLISH: AtomicBool = AtomicBool::new(true);

pub fn apply(language: &str) {
    ENGLISH.store(language == "en", Ordering::Relaxed);
}

pub fn initialize() {
    ENGLISH.store(crate::settings::load_language() == "en", Ordering::Relaxed);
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
    apply(language);
    crate::settings::save_language(language)
}
pub fn text(key: &'static str) -> &'static str {
    TRANSLATIONS[key][current()].as_str().unwrap_or(key)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn both_languages_have_every_translation() -> Result<(), &'static str> {
        for (key, entry) in TRANSLATIONS
            .as_object()
            .ok_or("Expected a translation map")?
        {
            for lang in ["ru", "en"] {
                assert!(
                    entry[lang].as_str().is_some_and(|s| !s.trim().is_empty()),
                    "{key}.{lang}"
                );
            }
        }
        Ok(())
    }
}
