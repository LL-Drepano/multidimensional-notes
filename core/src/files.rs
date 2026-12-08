//! File allegati alle note (passo 4.7): le immagini del testo e le copertine
//! delle pagine. I file stanno nella cartella `files` accanto al database;
//! nel testo dei blocchi e nella copertina un file si indica con
//! `files/<nome>`, così il riferimento non dipende da dove sta il database.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde_json::Value;

use crate::Result;

/// Inizio dei riferimenti ai file della cartella, per esempio `files/schema-1a2b3c4d.png`.
pub const PREFIX: &str = "files/";

/// Cartella dei file per il database indicato.
pub fn files_dir(db_path: &Path) -> PathBuf {
    db_path.parent().map(|p| p.join("files")).unwrap_or_else(|| PathBuf::from("files"))
}

/// Vero se `name` è un nome di file semplice, senza cartelle: solo questi si
/// leggono e si scrivono nella cartella dei file.
pub fn is_safe_name(name: &str) -> bool {
    !name.is_empty()
        && name.chars().count() <= 200
        && !name.starts_with('.')
        && !name.chars().any(|c| matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|') || c.is_control())
}

/// Nome del file di un riferimento `files/<nome>`, se è valido.
pub fn name_of(reference: &str) -> Option<&str> {
    reference.strip_prefix(PREFIX).filter(|name| is_safe_name(name))
}

/// Salva un file nella cartella con un nome nuovo, ricavato dal nome
/// originale più otto caratteri casuali; restituisce il nome.
pub fn save(dir: &Path, original: &str, bytes: &[u8]) -> Result<String> {
    std::fs::create_dir_all(dir)?;
    let name = unique_name(original);
    std::fs::write(dir.join(&name), bytes)?;
    Ok(name)
}

/// Copia un file nella cartella; restituisce il nome del file copiato.
pub fn copy(dir: &Path, source: &Path) -> Result<String> {
    let bytes = std::fs::read(source)?;
    let original = source.file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    save(dir, &original, &bytes)
}

fn unique_name(original: &str) -> String {
    let path = Path::new(original);
    let extension = path
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .filter(|e| !e.is_empty() && e.len() <= 5 && e.chars().all(|c| c.is_ascii_alphanumeric()))
        .unwrap_or_else(|| "bin".to_string());
    let stem: String = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | ' '))
        .take(40)
        .collect();
    let stem = stem.trim().replace(' ', "-");
    let id = uuid::Uuid::new_v4().simple().to_string();
    if stem.is_empty() { format!("{}.{extension}", &id[..8]) } else { format!("{stem}-{}.{extension}", &id[..8]) }
}

/// Aggiunge a `out` i nomi dei file citati dalle immagini di un documento Tiptap.
pub fn referenced(doc: &Value, out: &mut BTreeSet<String>) {
    if doc.get("type").and_then(Value::as_str) == Some("image")
        && let Some(name) = doc.pointer("/attrs/src").and_then(Value::as_str).and_then(name_of)
    {
        out.insert(name.to_string());
    }
    for child in doc.get("content").and_then(Value::as_array).into_iter().flatten() {
        referenced(child, out);
    }
}

/// Tipo MIME di un file, dall'estensione del nome.
pub fn mime_type(name: &str) -> &'static str {
    let extension = Path::new(name).extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
    match extension.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "ico" => "image/x-icon",
        "avif" => "image/avif",
        _ => "application/octet-stream",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn i_file_si_salvano_con_un_nome_nuovo_e_sicuro() {
        let dir = tempfile::tempdir().unwrap();
        let name = save(dir.path(), "Schema di rete.PNG", b"abc").unwrap();
        assert!(name.starts_with("Schema-di-rete-") && name.ends_with(".png"), "{name}");
        assert_eq!(std::fs::read(dir.path().join(&name)).unwrap(), b"abc");
        let other = save(dir.path(), "../../strano<>", b"x").unwrap();
        assert!(is_safe_name(&other) && other.ends_with(".bin"), "{other}");
        assert_ne!(save(dir.path(), "Schema di rete.PNG", b"abc").unwrap(), name);
    }

    #[test]
    fn i_riferimenti_ai_file_si_controllano() {
        assert_eq!(name_of("files/a.png"), Some("a.png"));
        assert_eq!(name_of("files/../notes.db"), None);
        assert_eq!(name_of("files/sotto/a.png"), None);
        assert_eq!(name_of("https://example.com/a.png"), None);
        let doc = json!({ "type": "doc", "content": [
            { "type": "image", "attrs": { "src": "files/a.png" } },
            { "type": "paragraph", "content": [{ "type": "text", "text": "files/b.png" }] },
            { "type": "image", "attrs": { "src": "https://example.com/c.png" } },
        ] });
        let mut out = BTreeSet::new();
        referenced(&doc, &mut out);
        assert_eq!(out.into_iter().collect::<Vec<_>>(), ["a.png"]);
        assert_eq!(mime_type("A.JPG"), "image/jpeg");
    }
}
