use serde_json::{Value, json};
use std::{fs, sync::LazyLock};

const DARK: &str = include_str!("../ui/themes/shellvellum-dark.json");

// Keep the same catalog for the WebView and settings validation until restart.
static CATALOG: LazyLock<Value> = LazyLock::new(|| {
    let mut themes = json!({});
    for (id, source) in [
        ("shellvellum-dark", DARK),
        (
            "obsidian-black",
            include_str!("../ui/themes/obsidian-black.json"),
        ),
        (
            "shellvellum-light",
            include_str!("../ui/themes/shellvellum-light.json"),
        ),
        ("dracula", include_str!("../ui/themes/dracula.json")),
        ("nord", include_str!("../ui/themes/nord.json")),
        ("tokyo-night", include_str!("../ui/themes/tokyo-night.json")),
    ] {
        themes[id] = parse(source).expect("Invalid built-in theme");
    }
    if let Ok(dir) = crate::settings::directory() {
        load_custom(&mut themes, &crate::settings::legacy_directory(&dir));
        load_custom(&mut themes, &dir);
    }
    themes
});

fn load_custom(themes: &mut Value, dir: &std::path::Path) {
    let Ok(files) = fs::read_dir(dir.join("themes")) else {
        return;
    };
    for file in files.flatten().take(100) {
        let path = file.path();
        if path.extension().and_then(|s| s.to_str()) != Some("json")
            || !file
                .metadata()
                .is_ok_and(|m| m.is_file() && m.len() <= 32768)
        {
            continue;
        }
        let Some(id) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if let Some(theme) = fs::read_to_string(&path).ok().and_then(|s| parse(&s)) {
            themes[format!("user-{id}")] = theme;
        }
    }
}

// Only known color roles can become CSS properties. Partial palettes inherit the base.
fn parse(source: &str) -> Option<Value> {
    let data: Value = serde_json::from_str(source.trim_start_matches('\u{feff}')).ok()?;
    let name = data["name"].as_str()?.trim();
    if name.is_empty() || name.chars().count() > 64 {
        return None;
    }
    let scheme = match data.get("scheme") {
        None => "dark",
        Some(value) => value.as_str()?,
    };
    let base = match scheme {
        "light" => include_str!("../ui/themes/shellvellum-light.json"),
        "dark" => DARK,
        _ => return None,
    };
    let mut theme: Value = serde_json::from_str(base).ok()?;
    theme["name"] = json!(name);
    for (key, value) in data["colors"].as_object()? {
        let hex = value.as_str()?.strip_prefix('#')?;
        if hex.len() != 6 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
            return None;
        }
        *theme["colors"].get_mut(key)? = value.clone();
    }
    Some(theme)
}

pub fn contains(id: &str) -> bool {
    CATALOG.get(id).is_some()
}

pub fn json() -> String {
    CATALOG.to_string().replace('<', "\\u003c")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn partial_palette_inherits_light_colors() -> Result<(), &'static str> {
        let theme = parse(r##"{"name":"Sky","scheme":"light","colors":{"accent":"#123AbC"}}"##)
            .ok_or("Valid partial theme rejected")?;
        assert_eq!(theme["colors"]["accent"], "#123AbC");
        assert_eq!(
            theme["colors"]["text"],
            CATALOG["shellvellum-light"]["colors"]["text"]
        );
        for id in [
            "shellvellum-dark",
            "shellvellum-light",
            "obsidian-black",
            "nord",
            "dracula",
            "tokyo-night",
        ] {
            assert_eq!(
                CATALOG[id]["colors"].as_object().map(serde_json::Map::len),
                Some(18),
                "{id}"
            );
        }
        Ok(())
    }

    #[test]
    fn reject_invalid_overrides() {
        assert!(parse(r#"{"name":"Bad","colors":{"text":"url(x)"}}"#).is_none());
        assert!(parse(r##"{"name":"Bad","colors":{"unknown":"#123456"}}"##).is_none());
        assert!(!contains("missing"));
    }
}
