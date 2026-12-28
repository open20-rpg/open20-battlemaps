//! Pack translations: `data/translations/<language>.json` (Dungeondraft
//! ignores them) name a pack's assets and tags in other languages, for the
//! Library to show and search them in the interface's.
//!
//! What a file leaves out keeps the pack's own name.

use std::collections::HashMap;
use std::fs;
use std::path::Path;
use std::sync::Arc;

use serde::Deserialize;
use tauri::{AppHandle, Manager};

use super::library::LibraryState;
use super::registry::pack_dir;

const TRANSLATIONS_DIR: &str = "data/translations";

#[derive(Debug, Default, Deserialize)]
pub(crate) struct Translations {
    /// Tag name -> translation.
    #[serde(default)]
    pub tags: HashMap<String, String>,
    /// Category ("objects", "walls"…) -> asset name as the Library lists it -> translation.
    #[serde(default)]
    pub assets: HashMap<String, HashMap<String, String>>,
}

impl Translations {
    pub fn asset(&self, category: &str, name: &str) -> Option<&str> {
        self.assets.get(category)?.get(name).map(String::as_str)
    }
}

/// "es-AR" → "es". `None` for anything that isn't a language code: it ends
/// up in a file name.
pub(crate) fn language_code(language: &str) -> Option<String> {
    let code = language.split(['-', '_']).next()?.to_ascii_lowercase();
    let valid = (2..=3).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_lowercase());
    valid.then_some(code)
}

fn read(dir: &Path, code: &str) -> Translations {
    fs::read_to_string(dir.join(TRANSLATIONS_DIR).join(format!("{code}.json")))
        .ok()
        .and_then(|txt| serde_json::from_str(&txt).ok())
        .unwrap_or_default()
}

/// Load (and cache) a pack's translations into `code`; empty when it has none.
pub(crate) fn pack_translations(app: &AppHandle, pack_id: &str, code: &str) -> Arc<Translations> {
    let state = app.state::<LibraryState>();
    let key = format!("{pack_id}/{code}");
    if let Some(t) = state
        .translations
        .lock()
        .ok()
        .and_then(|m| m.get(&key).cloned())
    {
        return t;
    }
    let loaded = Arc::new(
        pack_dir(app, pack_id)
            .map(|dir| read(&dir, code))
            .unwrap_or_default(),
    );
    if let Ok(mut m) = state.translations.lock() {
        m.insert(key, loaded.clone());
    }
    loaded
}

/// Lowercase and without accents, so "armeria" finds "Armería" and "Árbol"
/// sorts among the A's.
pub(crate) fn fold(s: &str) -> String {
    s.chars()
        .flat_map(char::to_lowercase)
        .map(|c| match c {
            'á' | 'à' | 'â' | 'ä' | 'ã' | 'å' => 'a',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'í' | 'ì' | 'î' | 'ï' => 'i',
            'ó' | 'ò' | 'ô' | 'ö' | 'õ' => 'o',
            'ú' | 'ù' | 'û' | 'ü' => 'u',
            'ñ' => 'n',
            'ç' => 'c',
            c => c,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_the_language_out_of_a_locale() {
        assert_eq!(language_code("es-AR").as_deref(), Some("es"));
        assert_eq!(language_code("en").as_deref(), Some("en"));
        assert_eq!(language_code("../es"), None);
        assert_eq!(language_code(""), None);
    }

    #[test]
    fn reads_what_a_pack_translates() {
        let dir =
            std::env::temp_dir().join(format!("battle-maps-translations-{}", std::process::id()));
        let folder = dir.join(TRANSLATIONS_DIR);
        fs::create_dir_all(&folder).unwrap();
        fs::write(
            folder.join("es.json"),
            r#"{"tags": {"Trees": "Árboles"}, "assets": {"walls": {"Log Wall": "Muro de troncos"}}}"#,
        )
        .unwrap();
        fs::write(folder.join("fr.json"), "not json").unwrap();
        let es = read(&dir, "es");
        let broken = read(&dir, "fr");
        let missing = read(&dir, "de");
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(es.asset("walls", "Log Wall"), Some("Muro de troncos"));
        assert_eq!(es.asset("objects", "Log Wall"), None);
        assert_eq!(es.tags["Trees"], "Árboles");
        assert!(broken.assets.is_empty() && missing.tags.is_empty());
    }

    #[test]
    fn folds_case_and_accents() {
        assert_eq!(fold("Árbol PEQUEÑO"), "arbol pequeno");
    }
}
