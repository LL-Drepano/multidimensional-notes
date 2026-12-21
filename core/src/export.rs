//! Esportazione delle note in file leggibili senza l'app: un file Markdown
//! per ogni pagina e un file JSON con tutti i dati.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use crate::{Block, Data, Error, Result, doc_to_text, files};

/// Nome del file JSON con tutti i dati.
pub const JSON_FILE: &str = "notes.json";

/// Chiave dell'intestazione dei file Markdown creati dall'esportazione. Solo
/// i file che la contengono vengono sostituiti o cancellati: gli altri file
/// della cartella non vengono toccati.
const ID_KEY: &str = "mdnotes-id";

/// Cartella di esportazione predefinita. `MDNOTES_EXPORT` la sostituisce; se
/// è impostata solo `MDNOTES_DB`, l'esportazione va nella sottocartella
/// `export` accanto al database, così le prove non toccano i documenti.
pub fn default_export_dir() -> Result<PathBuf> {
    if let Some(dir) = std::env::var_os("MDNOTES_EXPORT") {
        return Ok(PathBuf::from(dir));
    }
    if let Some(db) = std::env::var_os("MDNOTES_DB") {
        let db = PathBuf::from(db);
        return Ok(db.parent().map(|p| p.join("export")).unwrap_or_else(|| PathBuf::from("export")));
    }
    Ok(dirs::document_dir().ok_or(Error::NoDataDir)?.join("Multidimensional Notes"))
}

/// Inizio provvisorio di un riferimento a un blocco nel Markdown di
/// [`doc_to_markdown`]: `[[mdnotes-ref:<id>|testo]]`. `export` lo sostituisce
/// con il nome del file della pagina (vedi [`resolve_references`]).
const REF_PREFIX: &str = "mdnotes-ref:";

/// Sostituisce i riferimenti provvisori `[[mdnotes-ref:<id>|testo]]` con
/// `target(id, testo)`.
fn resolve_references(md: &str, target: &dyn Fn(&str, &str) -> String) -> String {
    let start = format!("[[{REF_PREFIX}");
    let mut out = String::with_capacity(md.len());
    let mut rest = md;
    while let Some(i) = rest.find(&start) {
        out.push_str(&rest[..i]);
        let after = &rest[i + start.len()..];
        let parsed = after.find('|').and_then(|bar| after[bar..].find("]]").map(|end| (bar, bar + end)));
        let Some((bar, end)) = parsed else {
            out.push_str(&start);
            rest = after;
            continue;
        };
        out.push_str(&target(&after[..bar], &after[bar + 1..end]));
        rest = &after[end + 2..];
    }
    out.push_str(rest);
    out
}

/// Testo Markdown di un documento Tiptap.
pub fn doc_to_markdown(doc: &Value) -> String {
    let mut out = Vec::new();
    for node in children(doc) {
        let block = node_to_markdown(node, "");
        if !block.is_empty() {
            out.push(block);
        }
    }
    out.join("\n\n")
}

fn children(node: &Value) -> impl Iterator<Item = &Value> {
    node.get("content").and_then(Value::as_array).into_iter().flatten()
}

fn kind(node: &Value) -> &str {
    node.get("type").and_then(Value::as_str).unwrap_or("")
}

fn inline(node: &Value) -> String {
    children(node).map(inline_node).collect()
}

fn inline_node(node: &Value) -> String {
    match kind(node) {
        "hardBreak" => "  \n".to_string(),
        "inlineMath" => format!("${}$", node.pointer("/attrs/latex").and_then(Value::as_str).unwrap_or("")),
        "text" => {
            let mut text = node.get("text").and_then(Value::as_str).unwrap_or("").to_string();
            let all: Vec<&Value> = node.get("marks").and_then(Value::as_array).into_iter().flatten().collect();
            let marks: Vec<&str> = all.iter().map(|m| kind(m)).collect();
            let attr = |mark: &str, name: &str| -> Option<String> {
                all.iter()
                    .find(|m| kind(m) == mark)
                    .and_then(|m| m.pointer(&format!("/attrs/{name}")))
                    .and_then(Value::as_str)
                    .filter(|v| !v.is_empty())
                    .map(str::to_string)
            };
            // Il codice si unisce agli altri segni (dal 21 dicembre 2026, `src/editor/InlineCode.ts`): gli altri segni
            // stanno fuori dagli apici inversi, altrimenti nel codice si leggerebbero come caratteri.
            if marks.contains(&"code") {
                text = format!("`{text}`");
            }
            if marks.contains(&"bold") {
                text = format!("**{text}**");
            }
            if marks.contains(&"italic") {
                text = format!("*{text}*");
            }
            if marks.contains(&"strike") {
                text = format!("~~{text}~~");
            }
            if marks.contains(&"underline") {
                text = format!("<u>{text}</u>");
            }
            // Colore di sfondo: è l'evidenziazione di Obsidian, «==testo==».
            if attr("textStyle", "backgroundColor").is_some() {
                text = format!("=={text}==");
            }
            if let Some(color) = attr("textStyle", "color") {
                text = format!("<span style=\"color: {}\">{text}</span>", css_color(&color));
            }
            if let Some(href) = attr("link", "href") {
                text = format!("[{text}]({href})");
            }
            // Riferimento a un blocco: diventa «[[Pagina|testo]]» in `export`, che conosce i nomi dei file.
            if let Some(id) = attr("reference", "id") {
                text = format!("[[{REF_PREFIX}{id}|{text}]]");
            }
            text
        }
        _ => inline(node),
    }
}

/// Colori di Notion del tema chiaro, per i colori salvati come variabili CSS
/// (`var(--c-red)`, vedi `src/colors.ts`): fuori dall'app le variabili non esistono.
const TEXT_COLORS: [(&str, &str); 9] = [
    ("gray", "#787774"),
    ("brown", "#9f6b53"),
    ("orange", "#d9730d"),
    ("yellow", "#cb912f"),
    ("green", "#448361"),
    ("blue", "#337ea9"),
    ("purple", "#9065b0"),
    ("pink", "#c14c8a"),
    ("red", "#d44c47"),
];

/// Colore CSS utilizzabile fuori dall'app.
fn css_color(value: &str) -> String {
    let name = value.strip_prefix("var(--c-").and_then(|v| v.strip_suffix(')'));
    match name.and_then(|n| TEXT_COLORS.iter().find(|(c, _)| *c == n)) {
        Some((_, hex)) => hex.to_string(),
        None => value.to_string(),
    }
}

fn node_to_markdown(node: &Value, indent: &str) -> String {
    match kind(node) {
        "paragraph" => format!("{indent}{}", inline(node)),
        "heading" => {
            let level = node.pointer("/attrs/level").and_then(Value::as_u64).unwrap_or(1).clamp(1, 6) as usize;
            // I titoli del testo scendono di due livelli: # e ## sono usati da pagina e blocchi.
            format!("{indent}{} {}", "#".repeat((level + 2).min(6)), inline(node))
        }
        "bulletList" | "orderedList" => {
            let ordered = kind(node) == "orderedList";
            children(node)
                .enumerate()
                .map(|(i, item)| {
                    let marker = if ordered { format!("{}. ", i + 1) } else { "- ".to_string() };
                    let inner_indent = format!("{indent}{}", " ".repeat(marker.len()));
                    let parts: Vec<String> = children(item).map(|c| node_to_markdown(c, &inner_indent)).collect();
                    let body = parts.join("\n");
                    format!("{indent}{marker}{}", body.trim_start())
                })
                .collect::<Vec<_>>()
                .join("\n")
        }
        "taskList" => children(node)
            .map(|item| {
                let done = item.pointer("/attrs/checked").and_then(Value::as_bool).unwrap_or(false);
                let marker = if done { "- [x] " } else { "- [ ] " };
                let inner_indent = format!("{indent}      ");
                let parts: Vec<String> = children(item).map(|c| node_to_markdown(c, &inner_indent)).collect();
                format!("{indent}{marker}{}", parts.join("\n").trim_start())
            })
            .collect::<Vec<_>>()
            .join("\n"),
        "blockquote" => quoted(&blocks_to_markdown(node), indent),
        // Callout e toggle diventano callout di Obsidian («> [!tipo] titolo»); il toggle si può chiudere («-»).
        "callout" => {
            // Un callout può non avere l'icona (dal 21 dicembre 2026): allora dopo «[!note]» non c'è niente.
            let icon = node.pointer("/attrs/icon").and_then(Value::as_str).unwrap_or("💡");
            let head = if icon.is_empty() { "[!note]".to_string() } else { format!("[!note] {icon}") };
            quoted(&format!("{head}\n{}", blocks_to_markdown(node)), indent)
        }
        "details" => {
            let open = node.pointer("/attrs/open").and_then(Value::as_bool).unwrap_or(false);
            let summary = children(node).find(|c| kind(c) == "detailsSummary").map(inline).unwrap_or_default();
            let content = children(node).find(|c| kind(c) == "detailsContent").map(blocks_to_markdown).unwrap_or_default();
            quoted(&format!("[!summary]{} {summary}\n{content}", if open { "+" } else { "-" }), indent)
        }
        "codeBlock" => {
            // Il linguaggio va dopo «```», come lo leggono Obsidian e GitHub; il testo semplice non ne ha bisogno.
            let language = node.pointer("/attrs/language").and_then(Value::as_str).filter(|l| *l != "plaintext").unwrap_or("");
            let code: Vec<String> =
                doc_to_text(node).lines().map(|l| if l.is_empty() { String::new() } else { format!("{indent}{l}") }).collect();
            format!("{indent}```{language}\n{}\n{indent}```", code.join("\n"))
        }
        "blockMath" => {
            let latex = node.pointer("/attrs/latex").and_then(Value::as_str).unwrap_or("");
            let lines: Vec<String> = latex.lines().map(|l| format!("{indent}{l}")).collect();
            format!("{indent}$$\n{}\n{indent}$$", lines.join("\n"))
        }
        "horizontalRule" => format!("{indent}---"),
        "image" => {
            // Obsidian legge la larghezza scritta dopo il testo alternativo: `![testo|300](file)`.
            let attr = |name: &str| node.pointer(&format!("/attrs/{name}")).cloned().unwrap_or(Value::Null);
            let alt = attr("alt").as_str().unwrap_or("").replace(['[', ']', '|'], " ").trim().to_string();
            let width = attr("width").as_f64().map(|w| format!("|{}", w.round() as i64)).unwrap_or_default();
            let src = attr("src").as_str().unwrap_or("").replace(' ', "%20");
            // La didascalia va nella riga sotto l'immagine, in corsivo.
            let caption = attr("caption").as_str().map(str::trim).filter(|c| !c.is_empty()).map(|c| format!("\n{indent}*{c}*"));
            format!("{indent}![{alt}{width}]({src}){}", caption.unwrap_or_default())
        }
        "table" => table_to_markdown(node, indent),
        // Il Markdown non ha colonne (19 dicembre 2026): il contenuto delle colonne va una colonna dopo l'altra.
        "columns" => children(node)
            .map(|column| children(column).map(|c| node_to_markdown(c, indent)).filter(|b| !b.is_empty()).collect::<Vec<_>>().join("\n\n"))
            .filter(|b| !b.is_empty())
            .collect::<Vec<_>>()
            .join("\n\n"),
        _ => format!("{indent}{}", inline(node)),
    }
}

/// Elementi contenuti in un nodo, uno dopo l'altro, separati da una riga vuota.
fn blocks_to_markdown(node: &Value) -> String {
    children(node).map(|c| node_to_markdown(c, "")).filter(|b| !b.is_empty()).collect::<Vec<_>>().join("\n\n")
}

/// Testo citato: ogni riga comincia con «> ».
/// Tabella in Markdown (passo 4.6). Il Markdown vuole una riga di
/// intestazione: è sempre la prima riga della tabella.
fn table_to_markdown(node: &Value, indent: &str) -> String {
    let rows: Vec<Vec<String>> = children(node).map(|row| children(row).map(cell_to_markdown).collect()).collect();
    let width = rows.iter().map(Vec::len).max().unwrap_or(0);
    if width == 0 {
        return String::new();
    }
    let line = |cells: &[String]| {
        let mut cells = cells.to_vec();
        cells.resize(width, String::new());
        format!("{indent}| {} |", cells.join(" | "))
    };
    let mut lines = vec![line(&rows[0]), format!("{indent}|{}", " --- |".repeat(width))];
    lines.extend(rows[1..].iter().map(|r| line(r)));
    lines.join("\n")
}

/// Testo di una cella su una sola riga: gli a capo diventano `<br>` e le
/// barre verticali, che separano le celle, si proteggono con `\`.
fn cell_to_markdown(cell: &Value) -> String {
    children(cell)
        .map(|c| if matches!(kind(c), "paragraph" | "heading") { inline(c) } else { crate::doc_to_text(c) })
        .collect::<Vec<_>>()
        .join("<br>")
        .replace("  \n", "<br>")
        .replace('\n', "<br>")
        .replace('|', "\\|")
}

fn quoted(text: &str, indent: &str) -> String {
    text.lines()
        .map(|l| if l.is_empty() { format!("{indent}>") } else { format!("{indent}> {l}") })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Lunghezza massima, in caratteri, del nome di un file esportato senza
/// estensione: Windows rifiuta i nomi di file troppo lunghi.
const MAX_STEM_CHARS: usize = 100;

/// Nomi che Windows riserva ai dispositivi e non accetta come nomi di file.
const RESERVED: [&str; 22] = [
    "con", "prn", "aux", "nul", "com1", "com2", "com3", "com4", "com5", "com6", "com7", "com8", "com9", "lpt1",
    "lpt2", "lpt3", "lpt4", "lpt5", "lpt6", "lpt7", "lpt8", "lpt9",
];

/// Nome di file adatto a Windows, macOS e Linux.
fn file_stem(title: &str) -> String {
    let cleaned: String = title
        .trim()
        .chars()
        .map(|c| if "<>:\"/\\|?*".contains(c) || c.is_control() { '_' } else { c })
        .take(MAX_STEM_CHARS)
        .collect();
    let cleaned = cleaned.trim_end_matches(['.', ' ']).to_string();
    if cleaned.is_empty() {
        return "untitled".to_string();
    }
    if RESERVED.contains(&cleaned.to_lowercase().as_str()) { format!("{cleaned}_") } else { cleaned }
}

/// Nome con cui un blocco compare nei file esportati.
fn label(block: &Block) -> String {
    if !block.title.trim().is_empty() {
        return block.title.trim().to_string();
    }
    let text = doc_to_text(&block.content);
    let first = text.lines().find(|l| !l.trim().is_empty()).unwrap_or("").trim();
    if first.is_empty() {
        return "Empty block".to_string();
    }
    let short: String = first.chars().take(60).collect();
    if short.len() < first.len() { format!("{short}…") } else { short }
}

/// Esporta tutti i dati nella cartella indicata. Restituisce il numero di
/// file Markdown scritti. Se c'è la cartella dei file delle note, le
/// immagini e le copertine usate si copiano nella sottocartella `files`
/// dell'esportazione, così i riferimenti `files/<nome>` valgono anche lì.
pub fn export(data: &Data, dir: &Path, files_dir: Option<&Path>) -> Result<usize> {
    std::fs::create_dir_all(dir)?;
    if let Some(source) = files_dir {
        copy_files(data, source, &dir.join("files"))?;
    }

    // File JSON con tutti i dati, più il testo semplice di ogni blocco.
    let blocks: Vec<Value> = data
        .blocks
        .values()
        .map(|b| {
            let mut v = serde_json::to_value(b).unwrap_or(Value::Null);
            v["text"] = json!(doc_to_text(&b.content));
            v
        })
        .collect();
    let json = json!({
        "format": "multidimensional-notes",
        "version": 1,
        "blocks": blocks,
        "links": data.links.values().collect::<Vec<_>>(),
        "kinds": data.kinds,
    });
    write_if_changed(&dir.join(JSON_FILE), &serde_json::to_string_pretty(&json)?)?;

    // Nomi dei file delle pagine: titoli uguali ricevono un numero.
    let mut pages: Vec<&Block> = data.blocks.values().filter(|b| !b.title.trim().is_empty()).collect();
    pages.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()).then(a.created_at.cmp(&b.created_at)));
    let mut names: BTreeMap<&str, String> = BTreeMap::new();
    let mut used: HashSet<String> = HashSet::new();
    for page in &pages {
        let stem = file_stem(&page.title);
        let mut name = format!("{stem}.md");
        let mut n = 2;
        while !used.insert(name.to_lowercase()) {
            name = format!("{stem} ({n}).md");
            n += 1;
        }
        names.insert(page.id.as_str(), name);
    }
    let link_to = |id: &str| -> String {
        match (data.blocks.get(id), names.get(id)) {
            (Some(b), Some(name)) => format!("[[{}|{}]]", name.trim_end_matches(".md"), label(b)),
            (Some(b), None) => label(b),
            _ => String::new(),
        }
    };

    let mut written = HashSet::new();
    for page in &pages {
        let icon_line = if page.icon.is_empty() { String::new() } else { format!("icon: \"{}\"\n", page.icon) };
        let cover_line = if page.cover.is_empty() { String::new() } else { format!("cover: \"{}\"\n", page.cover) };
        let mut md = format!(
            "---\n{ID_KEY}: {}\npinned: {}\n{icon_line}{cover_line}---\n\n# {}\n",
            page.id,
            page.pinned,
            page.title.trim()
        );
        let parents: Vec<String> = links_of_block(data, &page.id).map(|l| link_to(&l.topic_id)).collect();
        if !parents.is_empty() {
            md += &format!("\nLinked to: {}\n", parents.join(", "));
        }
        let own = doc_to_markdown(&page.content);
        if !own.trim().is_empty() {
            md += &format!("\n{own}\n");
        }
        // I blocchi che la pagina mostra dentro un altro blocco non si ripetono fuori da quel blocco.
        let contained = crate::visible_links(data, &page.id);
        // Una pagina dinamica mostra prima i blocchi trovati dalla condizione,
        // tranne quelli collegati a mano, che seguono come nelle altre pagine.
        if let Some(condition) = &page.condition {
            md += &format!("\n*Dynamic page. Condition: {}.*\n", condition.describe(|id| link_to(id)));
            let found = data.dynamic.get(&page.id).into_iter().flatten();
            for id in found.filter(|id| !contained.iter().any(|l| &l.block_id == *id)) {
                if let Some(block) = data.blocks.get(id) {
                    md += &block_section(data, block, None, &link_to, 2, &[&page.id]);
                }
            }
        }
        for link in contained {
            let Some(block) = data.blocks.get(&link.block_id) else { continue };
            md += &block_section(data, block, Some((link, page)), &link_to, 2, &[&page.id]);
        }
        // Un riferimento a una pagina, o a un blocco con un titolo, rimanda al suo file; altrimenti resta testo.
        let md = resolve_references(&md, &|id, text| match names.get(id) {
            Some(name) => format!("[[{}|{text}]]", name.trim_end_matches(".md")),
            None => text.to_string(),
        });
        let name = &names[page.id.as_str()];
        write_if_changed(&dir.join(name), &md)?;
        written.insert(name.to_lowercase());
    }

    // Cancella i file delle pagine che non esistono più, solo se li aveva creati l'esportazione.
    for entry in std::fs::read_dir(dir)? {
        let path = entry?.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else { continue };
        if !name.to_lowercase().ends_with(".md") || written.contains(&name.to_lowercase()) {
            continue;
        }
        let created_by_export = std::fs::read_to_string(&path)
            .map(|s| s.starts_with("---\n") && s.lines().nth(1).is_some_and(|l| l.starts_with(&format!("{ID_KEY}:"))))
            .unwrap_or(false);
        if created_by_export {
            std::fs::remove_file(&path)?;
        }
    }
    Ok(pages.len())
}

/// Copia nella cartella `to` i file usati dalle immagini, dalle icone e dalle
/// copertine, se non ci sono già con la stessa dimensione.
fn copy_files(data: &Data, from: &Path, to: &Path) -> Result<()> {
    let mut names = BTreeSet::new();
    for block in data.blocks.values() {
        files::referenced(&block.content, &mut names);
        for reference in [&block.icon, &block.cover] {
            if let Some(name) = files::name_of(reference) {
                names.insert(name.to_string());
            }
        }
    }
    for name in names {
        let source = from.join(&name);
        let Ok(meta) = std::fs::metadata(&source) else { continue };
        let target = to.join(&name);
        if std::fs::metadata(&target).is_ok_and(|m| m.len() == meta.len()) {
            continue;
        }
        std::fs::create_dir_all(to)?;
        std::fs::copy(&source, &target)?;
    }
    Ok(())
}

/// Sezione di un blocco nel file di una pagina, con un titolo Markdown di
/// livello `level` (`##` per i blocchi della pagina). `link` è il collegamento
/// del blocco alla pagina, con la pagina; manca per i blocchi trovati dalla
/// condizione di una pagina dinamica, che quindi non hanno una prospettiva.
/// Un blocco che nella pagina mostra i suoi blocchi (interruttore «Show its
/// blocks here») contiene le loro sezioni, un livello più in basso; `outer`
/// sono la pagina e i blocchi che contengono la sezione, perché un blocco non
/// si ripeta dentro sé stesso.
fn block_section(
    data: &Data,
    block: &Block,
    link: Option<(&crate::Link, &Block)>,
    link_to: &dyn Fn(&str) -> String,
    level: usize,
    outer: &[&str],
) -> String {
    let expands = outer.first().is_some_and(|page| crate::shows_blocks(data, &block.id, page)) && !outer.contains(&block.id.as_str());
    // Un blocco con il titolo nascosto si vede nella pagina come testo della
    // pagina: si esporta solo il testo, senza titolo né prospettiva.
    if !block.show_title && !expands {
        let text = doc_to_markdown(&block.content);
        return if text.trim().is_empty() { String::new() } else { format!("\n{text}\n") };
    }
    let mut md = format!("\n{} {}\n", "#".repeat(level.min(6)), label(block));
    if let Some((link, _)) = link
        && !link.kind.is_empty()
    {
        md += &format!("\n*Type: {}*\n", link.kind);
    }
    let text = doc_to_markdown(&block.content);
    if !text.trim().is_empty() {
        md += &format!("\n{text}\n");
    }
    if let Some((link, page)) = link
        && (!link.perspective.trim().is_empty() || !link.highlight.is_empty())
    {
        let mut lines: Vec<String> = link.perspective.trim().lines().map(|l| format!("> {l}")).collect();
        if !link.highlight.is_empty() {
            let review = if link.highlight_needs_review(block) { " (to review: no longer in the text)" } else { "" };
            lines.push(format!("> *Highlighted passage:* “{}”{review}", link.highlight.replace('\n', " ")));
        }
        md += &format!("\n> **{} perspective:**\n{}\n", page.title.trim(), lines.join("\n"));
    }
    let page_id = link.map(|(_, page)| page.id.as_str());
    let others: Vec<String> =
        links_of_block(data, &block.id).filter(|l| Some(l.topic_id.as_str()) != page_id).map(|l| link_to(&l.topic_id)).collect();
    if !others.is_empty() {
        md += &format!("\n{}: {}\n", if page_id.is_some() { "Also in" } else { "In" }, others.join(", "));
    }
    if expands {
        let inner = crate::visible_links(data, &block.id);
        let outer: Vec<&str> = outer.iter().copied().chain([block.id.as_str()]).collect();
        for l in inner {
            if let Some(child) = data.blocks.get(&l.block_id) {
                md += &block_section(data, child, Some((l, block)), link_to, level + 1, &outer);
            }
        }
    }
    md
}

/// Collegamenti di un blocco verso i suoi argomenti, in ordine di titolo.
fn links_of_block<'a>(data: &'a Data, block_id: &'a str) -> impl Iterator<Item = &'a crate::Link> {
    let mut links: Vec<&crate::Link> = data.links.values().filter(|l| l.block_id == block_id).collect();
    links.sort_by_key(|l| data.blocks.get(&l.topic_id).map(|b| b.title.to_lowercase()).unwrap_or_default());
    links.into_iter()
}

/// Scrive il file solo se il contenuto è cambiato, così i programmi che
/// sincronizzano la cartella non vedono modifiche inutili.
fn write_if_changed(path: &Path, content: &str) -> Result<()> {
    if std::fs::read_to_string(path).is_ok_and(|old| old == content) {
        return Ok(());
    }
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, content)?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Store, text_to_doc};

    #[test]
    fn esporta_una_pagina_markdown_per_argomento_e_il_json() {
        let dir = tempfile::tempdir().unwrap();
        let s = Store::open_in_memory().unwrap();
        let n = export(&s.load().unwrap(), dir.path(), None).unwrap();
        assert_eq!(n, 5); // quattro pagine più il blocco Transformer, che ha un titolo
        let python = std::fs::read_to_string(dir.path().join("Python.md")).unwrap();
        assert!(python.starts_with("---\nmdnotes-id: python\n"));
        assert!(python.contains("# Python"));
        assert!(python.contains("## Transformer"));
        assert!(python.contains("*Type: implementation*"));
        assert!(python.contains("A Transformer is a deep learning architecture"));
        assert!(python.contains(
            "> **Python perspective:**\n> Implemented with PyTorch and tensors.\n> *Highlighted passage:* “implementable in Python”\n"
        ));
        assert!(python.contains("Also in: [[Machine Learning|Machine Learning]], [[Mathematics|Mathematics]]"));
        let transformer = std::fs::read_to_string(dir.path().join("Transformer.md")).unwrap();
        assert!(transformer.contains("Linked to: [[Machine Learning|Machine Learning]]"));
        let json: Value = serde_json::from_str(&std::fs::read_to_string(dir.path().join(JSON_FILE)).unwrap()).unwrap();
        assert_eq!(json["blocks"].as_array().unwrap().len(), 5);
        assert_eq!(json["links"].as_array().unwrap().len(), 4);
        assert!(json["blocks"].as_array().unwrap().iter().any(|b| b["text"].as_str().unwrap().contains("Transformer")));
    }

    #[test]
    fn un_blocco_esporta_i_blocchi_che_mostra_un_livello_piu_in_basso() {
        let dir = tempfile::tempdir().unwrap();
        let mut s = Store::open_in_memory().unwrap();
        let group = s.create_block_in("python").unwrap();
        s.set_title(&group, "Argomenti prioritari").unwrap();
        s.set_show_blocks_in(&group, "python", true).unwrap();
        let link = s.link_between("transformer", "python").unwrap();
        s.move_link_into(&link.id, &group, 0).unwrap();
        // Un gruppo dentro sé stesso (fatto con un collegamento a mano) non si ripete all'infinito.
        let inner = s.create_block_in(&group).unwrap();
        s.set_title(&inner, "Interno").unwrap();
        s.set_show_blocks_in(&inner, "python", true).unwrap();
        s.link(&group, &inner, "").unwrap();
        export(&s.load().unwrap(), dir.path(), None).unwrap();
        let python = std::fs::read_to_string(dir.path().join("Python.md")).unwrap();
        let group_at = python.find("## Argomenti prioritari").unwrap();
        let transformer_at = python.find("### Transformer").unwrap();
        assert!(group_at < transformer_at);
        assert!(python.contains("> **Argomenti prioritari perspective:**\n> Implemented with PyTorch"));
        assert!(python.contains("### Interno"));
        assert!(python.contains("#### Argomenti prioritari"));
        assert!(!python.contains("##### Transformer"));
        // Il Transformer è collegato anche alla pagina, ma si vede solo dentro il gruppo.
        assert!(!python.contains("\n## Transformer"));
    }

    #[test]
    fn un_blocco_con_il_titolo_nascosto_esporta_solo_il_testo() {
        let dir = tempfile::tempdir().unwrap();
        let mut s = Store::open_in_memory().unwrap();
        let note = s.create_block_in("python").unwrap();
        s.set_title(&note, "Nota nascosta").unwrap();
        s.set_content(&note, &text_to_doc("Testo sempre visibile")).unwrap();
        s.set_show_title(&note, false).unwrap();
        export(&s.load().unwrap(), dir.path(), None).unwrap();
        let python = std::fs::read_to_string(dir.path().join("Python.md")).unwrap();
        assert!(python.contains("\nTesto sempre visibile\n"));
        assert!(!python.contains("## Nota nascosta"));
        assert!(!python.contains("Nota nascosta perspective"));
    }

    #[test]
    fn i_riferimenti_diventano_link_di_obsidian() {
        let dir = tempfile::tempdir().unwrap();
        let s = Store::open_in_memory().unwrap();
        let page = s.create_block("Formattazione", None, true).unwrap();
        let untitled = s.create_block("", None, false).unwrap();
        let mark = |id: &str| json!([{ "type": "reference", "attrs": { "id": id } }]);
        let doc = json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [
            { "type": "text", "text": "formattato", "marks": mark(&page) },
            { "type": "text", "text": " e " },
            { "type": "text", "text": "senza titolo", "marks": mark(&untitled) },
            { "type": "text", "text": " e " },
            { "type": "text", "text": "eliminato", "marks": mark("nessuno") }
        ] }] });
        s.set_content("transformer", &doc).unwrap();
        export(&s.load().unwrap(), dir.path(), None).unwrap();
        let python = std::fs::read_to_string(dir.path().join("Python.md")).unwrap();
        assert!(python.contains("[[Formattazione|formattato]] e senza titolo e eliminato"), "{python}");
        assert!(!python.contains("mdnotes-ref"));
        assert_eq!(resolve_references("a [[mdnotes-ref:x]] b", &|_, t| t.to_string()), "a [[mdnotes-ref:x]] b");
    }

    #[test]
    fn una_pagina_dinamica_esporta_la_condizione_e_i_blocchi_trovati() {
        use crate::{Condition, Mode, Rule, Test};
        let dir = tempfile::tempdir().unwrap();
        let mut s = Store::open_in_memory().unwrap();
        let page = s.create_block("Da studiare", None, true).unwrap();
        let rule = Rule { not: false, test: Test::Text { words: "deep learning".into() } };
        s.set_condition(&page, Some(&Condition { mode: Mode::Any, rules: vec![rule] })).unwrap();
        // Un blocco collegato a mano compare una volta sola, con la sua prospettiva.
        s.link("python", &page, "Linguaggio da ripassare").unwrap();
        export(&s.load().unwrap(), dir.path(), None).unwrap();
        let md = std::fs::read_to_string(dir.path().join("Da studiare.md")).unwrap();
        assert!(md.contains("\n*Dynamic page. Condition: contains the words “deep learning”.*\n"), "{md}");
        assert!(md.contains("\n## Transformer\n"));
        assert!(md.contains("A Transformer is a deep learning architecture"));
        assert!(md.contains("In: [[Machine Learning|Machine Learning]], [[Mathematics|Mathematics]]"));
        assert_eq!(md.matches("\n## Python\n").count(), 1);
        assert!(md.contains("> **Da studiare perspective:**\n> Linguaggio da ripassare\n"));
        let json: Value = serde_json::from_str(&std::fs::read_to_string(dir.path().join(JSON_FILE)).unwrap()).unwrap();
        let exported = json["blocks"].as_array().unwrap().iter().find(|b| b["id"] == page.as_str()).unwrap();
        assert_eq!(exported["condition"]["rules"][0]["words"], "deep learning");
    }

    #[test]
    fn cancella_solo_i_file_creati_dall_esportazione() {
        let dir = tempfile::tempdir().unwrap();
        let s = Store::open_in_memory().unwrap();
        let id = s.create_block("Da eliminare", None, true).unwrap();
        std::fs::write(dir.path().join("Mio file.md"), "appunti miei").unwrap();
        export(&s.load().unwrap(), dir.path(), None).unwrap();
        assert!(dir.path().join("Da eliminare.md").exists());
        s.delete_block(&id).unwrap();
        export(&s.load().unwrap(), dir.path(), None).unwrap();
        assert!(!dir.path().join("Da eliminare.md").exists());
        assert_eq!(std::fs::read_to_string(dir.path().join("Mio file.md")).unwrap(), "appunti miei");
    }

    #[test]
    fn titoli_uguali_o_con_caratteri_vietati_hanno_nomi_validi() {
        let dir = tempfile::tempdir().unwrap();
        let s = Store::open_in_memory().unwrap();
        s.create_block("A/B: prova?", None, false).unwrap();
        s.create_block("python", None, false).unwrap();
        export(&s.load().unwrap(), dir.path(), None).unwrap();
        assert!(dir.path().join("A_B_ prova_.md").exists());
        assert_eq!(file_stem(&"x".repeat(300)).chars().count(), MAX_STEM_CHARS);
        assert_eq!(file_stem("con"), "con_");
        assert!(dir.path().join("python (2).md").exists() || dir.path().join("Python (2).md").exists());
    }

    #[test]
    fn converte_il_testo_formattato_in_markdown() {
        let doc = json!({ "type": "doc", "content": [
            { "type": "heading", "attrs": { "level": 1 }, "content": [{ "type": "text", "text": "Titolo" }] },
            { "type": "paragraph", "content": [
                { "type": "text", "text": "grassetto", "marks": [{ "type": "bold" }] },
                { "type": "text", "text": " e " },
                { "type": "text", "text": "codice", "marks": [{ "type": "code" }] }
            ] },
            { "type": "bulletList", "content": [
                { "type": "listItem", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "uno" }] }] },
                { "type": "listItem", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "due" }] }] }
            ] }
        ] });
        assert_eq!(doc_to_markdown(&doc), "### Titolo\n\n**grassetto** e `codice`\n\n- uno\n- due");
        assert_eq!(doc_to_markdown(&text_to_doc("")), "");
    }

    #[test]
    fn il_codice_con_altri_segni_li_tiene_fuori_dagli_apici() {
        let doc = json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [
            { "type": "text", "text": "f(x)", "marks": [{ "type": "bold" }, { "type": "code" }, { "type": "textStyle", "attrs": { "color": "var(--c-red)" } }] }
        ] }] });
        assert_eq!(doc_to_markdown(&doc), "<span style=\"color: #d44c47\">**`f(x)`**</span>");
    }

    #[test]
    fn esporta_cose_da_fare_callout_e_toggle() {
        let p = |t: &str| json!({ "type": "paragraph", "content": [{ "type": "text", "text": t }] });
        let doc = json!({ "type": "doc", "content": [
            { "type": "taskList", "content": [
                { "type": "taskItem", "attrs": { "checked": true }, "content": [p("fatto")] },
                { "type": "taskItem", "attrs": { "checked": false }, "content": [p("da fare")] },
            ] },
            { "type": "callout", "attrs": { "icon": "⚠️", "color": "gray" }, "content": [p("Attenzione"), p("seconda riga")] },
            { "type": "details", "attrs": { "open": false }, "content": [
                { "type": "detailsSummary", "content": [{ "type": "text", "text": "Interprete" }] },
                { "type": "detailsContent", "content": [p("contenuto")] },
            ] },
            { "type": "blockquote", "content": [p("citazione")] },
        ] });
        assert_eq!(
            doc_to_markdown(&doc),
            "- [x] fatto\n- [ ] da fare\n\n> [!note] ⚠️\n> Attenzione\n>\n> seconda riga\n\n> [!summary]- Interprete\n> contenuto\n\n> citazione"
        );
        // Un callout senza icona.
        let doc = json!({ "type": "doc", "content": [{ "type": "callout", "attrs": { "icon": "", "color": "gray" }, "content": [p("Nota")] }] });
        assert_eq!(doc_to_markdown(&doc), "> [!note]\n> Nota");
    }

    #[test]
    fn esporta_le_colonne_una_dopo_l_altra() {
        let p = |t: &str| json!({ "type": "paragraph", "content": [{ "type": "text", "text": t }] });
        let doc = json!({ "type": "doc", "content": [
            p("prima"),
            { "type": "columns", "content": [
                { "type": "column", "attrs": { "width": 2 }, "content": [{ "type": "image", "attrs": { "src": "files/a.png", "alt": "a" } }, p("sotto a")] },
                { "type": "column", "content": [{ "type": "image", "attrs": { "src": "files/b.png", "alt": "b" } }] },
                { "type": "column", "content": [{ "type": "paragraph" }] },
            ] },
            p("dopo"),
        ] });
        assert_eq!(doc_to_markdown(&doc), "prima\n\n![a](files/a.png)\n\nsotto a\n\n![b](files/b.png)\n\ndopo");
        // La ricerca trova il testo delle colonne, e l'esportazione copia le loro immagini.
        assert_eq!(crate::doc_to_plain_text(&doc), "prima\n\nsotto a\n\n\ndopo");
        let mut names = std::collections::BTreeSet::new();
        files::referenced(&doc, &mut names);
        assert_eq!(names.into_iter().collect::<Vec<_>>(), ["a.png", "b.png"]);
    }

    #[test]
    fn esporta_immagini_icona_e_copertina() {
        let doc = json!({ "type": "doc", "content": [
            { "type": "image", "attrs": { "src": "files/schema 1.png", "alt": "Schema [rete]", "width": 320.4 } },
            { "type": "image", "attrs": { "src": "https://example.com/a.png", "alt": null, "width": null } },
            { "type": "image", "attrs": { "src": "files/b.png", "alt": "b", "align": "left", "caption": " Didascalia " } },
        ] });
        assert_eq!(
            doc_to_markdown(&doc),
            "![Schema  rete|320](files/schema%201.png)\n\n![](https://example.com/a.png)\n\n![b](files/b.png)\n*Didascalia*"
        );

        let notes = tempfile::tempdir().unwrap();
        let files_dir = notes.path().join("files");
        let name = files::save(&files_dir, "copertina.png", b"png").unwrap();
        let s = Store::open_in_memory().unwrap();
        s.set_icon("python", "🐍").unwrap();
        s.set_cover("python", &format!("files/{name}")).unwrap();
        let out = tempfile::tempdir().unwrap();
        export(&s.load().unwrap(), out.path(), Some(&files_dir)).unwrap();
        let md = std::fs::read_to_string(out.path().join("Python.md")).unwrap();
        assert!(md.contains("icon: \"🐍\"\n") && md.contains(&format!("cover: \"files/{name}\"\n")), "{md}");
        assert_eq!(std::fs::read(out.path().join("files").join(&name)).unwrap(), b"png");

        // Un'icona fatta da un'immagine si scrive nell'intestazione e il suo file si copia.
        let logo = files::save(&files_dir, "logo.png", b"logo").unwrap();
        s.set_icon("python", &format!("files/{logo}")).unwrap();
        export(&s.load().unwrap(), out.path(), Some(&files_dir)).unwrap();
        let md = std::fs::read_to_string(out.path().join("Python.md")).unwrap();
        assert!(md.contains(&format!("icon: \"files/{logo}\"\n")), "{md}");
        assert_eq!(std::fs::read(out.path().join("files").join(&logo)).unwrap(), b"logo");
    }

    #[test]
    fn esporta_le_tabelle() {
        let cell = |kind: &str, content: Value| json!({ "type": kind, "content": [{ "type": "paragraph", "content": content }] });
        let text = |t: &str| json!([{ "type": "text", "text": t }]);
        let doc = json!({ "type": "doc", "content": [{ "type": "table", "content": [
            { "type": "tableRow", "content": [cell("tableHeader", text("Comando")), cell("tableHeader", text("Effetto"))] },
            { "type": "tableRow", "content": [
                cell("tableCell", json!([{ "type": "text", "text": "a|b", "marks": [{ "type": "code" }] }])),
                cell("tableCell", json!([{ "type": "text", "text": "riga" }, { "type": "hardBreak" }, { "type": "text", "text": "due" }])),
            ] },
            { "type": "tableRow", "content": [{ "type": "tableCell", "content": [{ "type": "paragraph" }] }] },
        ] }] });
        assert_eq!(
            doc_to_markdown(&doc),
            "| Comando | Effetto |\n| --- | --- |\n| `a\\|b` | riga<br>due |\n|  |  |"
        );
    }

    #[test]
    fn esporta_le_formule() {
        let doc = json!({ "type": "doc", "content": [
            { "type": "paragraph", "content": [
                { "type": "text", "text": "Sia " },
                { "type": "inlineMath", "attrs": { "latex": "x^2" } },
            ] },
            { "type": "blockMath", "attrs": { "latex": "a\n+ b" } },
        ] });
        assert_eq!(doc_to_markdown(&doc), "Sia $x^2$\n\n$$\na\n+ b\n$$");
        assert_eq!(crate::doc_to_plain_text(&doc), "Sia x^2\na\n+ b");
    }

    #[test]
    fn esporta_il_codice_con_il_linguaggio() {
        let code = |language: Value, text: &str| json!({ "type": "codeBlock", "attrs": { "language": language }, "content": [{ "type": "text", "text": text }] });
        let doc = json!({ "type": "doc", "content": [
            code(json!("python"), "def f():\n    return 1"),
            code(json!("plaintext"), "testo"),
            code(Value::Null, "senza"),
            { "type": "bulletList", "content": [{ "type": "listItem", "content": [
                { "type": "paragraph", "content": [{ "type": "text", "text": "voce" }] },
                code(json!("bash"), "ls\n\npwd"),
            ] }] },
        ] });
        assert_eq!(
            doc_to_markdown(&doc),
            "```python\ndef f():\n    return 1\n```\n\n```\ntesto\n```\n\n```\nsenza\n```\n\n- voce\n  ```bash\n  ls\n\n  pwd\n  ```"
        );
    }

    #[test]
    fn esporta_sottolineato_link_e_colori() {
        let doc = json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [
            { "type": "text", "text": "sotto", "marks": [{ "type": "underline" }] },
            { "type": "text", "text": " " },
            { "type": "text", "text": "sito", "marks": [{ "type": "link", "attrs": { "href": "https://example.com" } }] },
            { "type": "text", "text": " " },
            { "type": "text", "text": "rosso", "marks": [{ "type": "textStyle", "attrs": { "color": "var(--c-red)" } }] },
            { "type": "text", "text": " " },
            { "type": "text", "text": "giallo", "marks": [{ "type": "textStyle", "attrs": { "color": null, "backgroundColor": "var(--bg-yellow)" } }] },
        ] }] });
        assert_eq!(
            doc_to_markdown(&doc),
            "<u>sotto</u> [sito](https://example.com) <span style=\"color: #d44c47\">rosso</span> ==giallo=="
        );
    }
}
