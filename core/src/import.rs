//! Importazione di una cartella di file Markdown, per esempio esportata da
//! Notion o presa da una raccolta di note di Obsidian.
//!
//! Ogni file diventa una pagina. Il testo che precede la prima sezione
//! diventa il testo della pagina e ogni sezione diventa un blocco collegato
//! alla pagina. Le sezioni cominciano con i titoli del livello più alto usato
//! nel file, di solito `##`. Nei file esportati da Notion senza titoli, le
//! sezioni sono i toggle, che l'esportazione scrive come voci di elenco con
//! un contenuto annidato. I riferimenti a un'altra pagina (`[[Pagina]]`, o un
//! link a un altro file `.md` della cartella) diventano collegamenti con la
//! prospettiva vuota.

use std::collections::{BTreeSet, HashMap};
use std::path::{Component, Path, PathBuf};

use pulldown_cmark::{CodeBlockKind, Event, LinkType, Options, Parser, Tag, TagEnd};
use serde::Serialize;
use serde_json::{Value, json};

use crate::{Block, Error, Id, Result, Store, doc_to_text, files};

/// Esito di un'importazione.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportReport {
    /// File Markdown importati.
    pub files: usize,
    pub pages_created: usize,
    /// Pagine che esistevano già con lo stesso titolo: i blocchi nuovi sono
    /// stati aggiunti a queste pagine.
    pub pages_existing: usize,
    pub blocks_created: usize,
    /// Sezioni non importate perché la pagina aveva già un blocco con lo
    /// stesso titolo e lo stesso testo, per esempio dopo un'importazione
    /// precedente della stessa cartella.
    pub blocks_existing: usize,
    pub links_created: usize,
    /// Immagini copiate nella cartella dei file.
    pub images_copied: usize,
    /// Immagini citate nei file ma non trovate, rimaste come testo.
    pub images_missing: usize,
    /// Pagine citate nei riferimenti ma non trovate, senza ripetizioni.
    pub unresolved: Vec<String>,
    /// File non importati, con il motivo.
    pub skipped: Vec<SkippedFile>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SkippedFile {
    pub path: String,
    pub reason: String,
}

fn count(n: usize, one: &str, many: &str) -> String {
    format!("{n} {}", if n == 1 { one } else { many })
}

impl ImportReport {
    /// Riassunto in italiano, da mostrare all'utente.
    pub fn summary(&self) -> String {
        let mut s = format!(
            "Import completed: {} read, {}, {} and {}.",
            count(self.files, "file", "files"),
            count(self.pages_created, "new page", "new pages"),
            count(self.blocks_created, "new block", "new blocks"),
            count(self.links_created, "new link", "new links"),
        );
        if self.images_copied > 0 {
            s += &format!(" {} into the files folder.", count(self.images_copied, "image copied", "images copied"));
        }
        if self.images_missing > 0 {
            s += &format!(" {} not found, left as text.", count(self.images_missing, "image", "images"));
        }
        if self.pages_existing > 0 {
            s += &format!(
                " {} with the title of a file already existed: the import used {} instead of creating {}.",
                count(self.pages_existing, "page", "pages"),
                if self.pages_existing == 1 { "it" } else { "them" },
                if self.pages_existing == 1 { "a new one" } else { "new ones" },
            );
        }
        if self.blocks_existing > 0 {
            s += &format!(
                " {} already in the page and {} not imported again.",
                count(self.blocks_existing, "section was", "sections were"),
                if self.blocks_existing == 1 { "was" } else { "were" }
            );
        }
        if !self.unresolved.is_empty() {
            let names: Vec<String> = self.unresolved.iter().map(|n| format!("“{n}”")).collect();
            s += &format!(" References to pages not found: {}.", names.join(", "));
        }
        if !self.skipped.is_empty() {
            let files: Vec<String> = self.skipped.iter().map(|f| format!("{} ({})", f.path, f.reason)).collect();
            s += &format!(" Files not imported: {}.", files.join("; "));
        }
        s
    }
}

/// Nome del segno provvisorio che, nel testo convertito, ricorda la pagina
/// citata da un riferimento. Viene tolto prima di salvare il testo.
const REFERENCE_MARK: &str = "mdnotesReference";

/// Inizio provvisorio dell'indirizzo di un'immagine locale: segue il percorso
/// del file rispetto alla cartella importata. L'importazione copia il file
/// nella cartella dei file e sostituisce l'indirizzo con `files/<nome>`.
const IMPORT_IMAGE: &str = "import:";

/// Tipo dei collegamenti fra una sottopagina e la sua pagina madre (è uno dei tipi iniziali).
const PART_OF: &str = "part of";

/// Lunghezza massima, in caratteri, della prima riga di un toggle di Notion
/// che diventa il titolo del blocco.
const MAX_TOGGLE_TITLE: usize = 100;

fn options() -> Options {
    Options::ENABLE_TABLES
        | Options::ENABLE_STRIKETHROUGH
        | Options::ENABLE_TASKLISTS
        | Options::ENABLE_WIKILINKS
        | Options::ENABLE_MATH
}

/// Pagina citata da un riferimento.
#[derive(Debug, Clone, PartialEq)]
enum Target {
    /// Titolo, da `[[Pagina]]`.
    Title(String),
    /// Chiave di un file della cartella (vedi [`file_key`]), da un link a un
    /// file `.md`, e nome del file da mostrare se il file non c'è.
    File { key: String, name: String },
}

/// Un file letto e diviso in testo della pagina e sezioni.
#[derive(Debug)]
struct ParsedFile {
    key: String,
    title: String,
    tags: Vec<String>,
    /// Numero di cartelle fra la cartella scelta e il file.
    depth: usize,
    /// Chiave della cartella del file (vedi [`file_key`]).
    dir_key: String,
    /// Nome del file senza estensione e senza l'identificativo di Notion, in minuscolo.
    name_key: String,
    /// Cartella del file, se ce n'è una: chiave della cartella che la
    /// contiene e nome della cartella come `name_key`. Serve a trovare la
    /// pagina madre, cioè il file con lo stesso nome della cartella.
    parent_folder: Option<(String, String)>,
    text: Vec<Value>,
    text_refs: Vec<Target>,
    sections: Vec<Section>,
}

#[derive(Debug)]
struct Section {
    title: String,
    nodes: Vec<Value>,
    refs: Vec<Target>,
}

// ---- Conversione da Markdown a documento Tiptap --------------------------

#[derive(Debug, Clone, Copy, PartialEq)]
enum FrameKind {
    /// Nodo che contiene altri blocchi (documento, elenco, citazione…).
    Block,
    /// Nodo che contiene testo (paragrafo, titolo).
    Inline,
    /// Paragrafo aggiunto per il testo che sta direttamente in una voce di elenco.
    Implicit,
    /// Blocco di codice: raccoglie il testo così com'è.
    Code,
    /// Blocco HTML: raccoglie il testo e poi toglie i tag.
    Html,
    /// Riquadro di avviso di Notion (`<aside>` … `</aside>`): diventa una citazione.
    Aside,
}

struct Frame {
    node: Value,
    kind: FrameKind,
    children: Vec<Value>,
    text: String,
}

/// Costruisce i nodi Tiptap dagli eventi del parser Markdown.
struct Builder<'a> {
    stack: Vec<Frame>,
    /// Segni attivi (grassetto, corsivo…); `None` per i segni che l'editor non ha.
    marks: Vec<Option<Value>>,
    /// Testo alternativo e indirizzo dell'immagine in corso.
    image: Option<String>,
    image_dest: String,
    /// Vero dentro la riga di intestazione di una tabella.
    table_head: bool,
    /// Numero di tag `<u>` aperti: il testo è sottolineato se è maggiore di zero.
    underline: usize,
    /// Cartella del file, relativa alla cartella importata.
    dir: &'a Path,
}

impl<'a> Builder<'a> {
    fn new(dir: &'a Path) -> Self {
        Builder {
            stack: vec![Frame { node: json!({ "type": "doc" }), kind: FrameKind::Block, children: Vec::new(), text: String::new() }],
            marks: Vec::new(),
            image: None,
            image_dest: String::new(),
            table_head: false,
            underline: 0,
            dir,
        }
    }

    /// Nodi del primo livello del documento.
    fn finish(mut self) -> Vec<Value> {
        while self.stack.len() > 1 {
            self.end_block();
        }
        self.stack.pop().map(|f| f.children).unwrap_or_default()
    }

    fn top(&mut self) -> &mut Frame {
        self.stack.last_mut().expect("il documento resta sempre nella pila")
    }

    fn add(&mut self, node: Value) {
        self.top().children.push(node);
    }

    fn close_implicit(&mut self) {
        if self.top().kind == FrameKind::Implicit {
            self.end_frame();
        }
    }

    fn start_block(&mut self, node: Value, kind: FrameKind) {
        self.close_implicit();
        self.stack.push(Frame { node, kind, children: Vec::new(), text: String::new() });
    }

    fn end_block(&mut self) {
        self.close_implicit();
        // Un riquadro di avviso rimasto aperto si chiude con l'elemento che lo contiene.
        while self.top().kind == FrameKind::Aside {
            self.end_frame();
            self.close_implicit();
        }
        self.end_frame();
    }

    fn end_frame(&mut self) {
        if self.stack.len() <= 1 {
            return;
        }
        let frame = self.stack.pop().expect("controllato sopra");
        if frame.kind == FrameKind::Html {
            self.add_html(&frame.text);
            return;
        }
        for node in finish_frame(frame) {
            self.add(node);
        }
    }

    /// Aggiunge il contenuto di un blocco HTML. Notion scrive un riquadro di
    /// avviso come un blocco `<aside>` con l'icona, poi il testo in Markdown,
    /// poi un blocco `</aside>`: il primo blocco apre un callout, l'ultimo
    /// lo chiude.
    fn add_html(&mut self, html: &str) {
        let lower = html.to_lowercase();
        let opens = lower.matches("<aside").count();
        let closes = lower.matches("</aside>").count();
        let nodes = self.html_nodes(html);
        if opens > closes {
            self.close_implicit();
            self.stack.push(Frame { node: json!({ "type": "callout" }), kind: FrameKind::Aside, children: nodes, text: String::new() });
            return;
        }
        if opens > 0 && opens == closes {
            // Riquadro intero in un solo blocco HTML.
            self.close_implicit();
            let frame = Frame { node: json!({ "type": "callout" }), kind: FrameKind::Aside, children: nodes, text: String::new() };
            for node in finish_frame(frame) {
                self.add(node);
            }
            return;
        }
        for node in nodes {
            self.add(node);
        }
        if closes > opens {
            self.close_implicit();
            if self.top().kind == FrameKind::Aside {
                self.end_frame();
            }
        }
    }

    /// Nodi di un blocco HTML: il testo senza i tag, letto a sua volta come
    /// Markdown. Notion, per esempio, scrive i riquadri di avviso come
    /// `<aside>` con dentro testo Markdown.
    fn html_nodes(&self, html: &str) -> Vec<Value> {
        let text = strip_html(html);
        let text: Vec<&str> = text.lines().map(str::trim).collect();
        let mut builder = Builder::new(self.dir);
        for event in Parser::new_ext(&text.join("\n"), options()) {
            builder.event(event);
        }
        builder.finish()
    }

    /// Aggiunge un nodo di testo, aprendo un paragrafo se serve.
    fn inline(&mut self, node: Value) {
        match self.top().kind {
            FrameKind::Inline | FrameKind::Implicit => self.add(node),
            FrameKind::Block | FrameKind::Aside => {
                self.stack.push(Frame {
                    node: json!({ "type": "paragraph" }),
                    kind: FrameKind::Implicit,
                    children: vec![node],
                    text: String::new(),
                });
            }
            FrameKind::Code | FrameKind::Html => {}
        }
    }

    /// Mette il testo nell'immagine, nella cella, nel codice o nell'HTML in
    /// corso; restituisce falso se il testo va invece nel documento.
    fn capture(&mut self, text: &str) -> bool {
        if let Some(alt) = &mut self.image {
            alt.push_str(text);
            return true;
        }
        let top = self.top();
        if matches!(top.kind, FrameKind::Code | FrameKind::Html) {
            top.text.push_str(text);
            return true;
        }
        false
    }

    /// Formula LaTeX (passo 4.5): diventa un nodo dell'editor, o resta testo
    /// tra «$» dove si raccoglie solo testo (per esempio nel codice).
    fn math(&mut self, kind: &str, latex: &str) {
        let latex = clean_latex(latex);
        let source = if kind == "inlineMath" { format!("${latex}$") } else { format!("$${latex}$$") };
        if latex.is_empty() || self.capture(&source) {
            return;
        }
        self.inline(json!({ "type": kind, "attrs": { "latex": latex } }));
    }

    fn text(&mut self, text: &str) {
        self.marked_text(text, None);
    }

    /// Testo con i segni aperti intorno e, se c'è, il segno `extra` (per il codice).
    fn marked_text(&mut self, text: &str, extra: Option<Value>) {
        if text.is_empty() || self.capture(text) {
            return;
        }
        let mut marks: Vec<Value> = self.marks.iter().flatten().cloned().collect();
        if self.underline > 0 {
            marks.push(json!({ "type": "underline" }));
        }
        marks.extend(extra);
        let mut node = json!({ "type": "text", "text": text });
        if !marks.is_empty() {
            node["marks"] = Value::Array(marks);
        }
        self.inline(node);
    }

    fn event(&mut self, event: Event) {
        match event {
            Event::Start(tag) => self.start(tag),
            Event::End(tag) => self.end(tag),
            Event::Text(t) => self.text(&t),
            // Il codice prende anche i segni intorno, per esempio il grassetto di «**`codice`**».
            Event::Code(t) => self.marked_text(&t, Some(json!({ "type": "code" }))),
            Event::Html(t) => {
                if !self.capture(&t) {
                    self.close_implicit();
                    self.add_html(&t);
                }
            }
            Event::InlineHtml(t) => {
                let tag = t.trim().to_lowercase();
                if tag == "<u>" {
                    self.underline += 1;
                } else if tag == "</u>" {
                    self.underline = self.underline.saturating_sub(1);
                } else if tag.starts_with("<br") && !self.capture(" ") {
                    self.inline(json!({ "type": "hardBreak" }));
                }
            }
            // In Markdown un a capo semplice vale come uno spazio, ma Notion e Obsidian lo mostrano come a capo.
            Event::SoftBreak | Event::HardBreak => {
                if !self.capture(" ") {
                    self.inline(json!({ "type": "hardBreak" }));
                }
            }
            Event::Rule => {
                self.close_implicit();
                self.add(json!({ "type": "horizontalRule" }));
            }
            Event::TaskListMarker(done) => self.text(if done { "☑ " } else { "☐ " }),
            Event::FootnoteReference(label) => self.text(&format!("[^{label}]")),
            Event::InlineMath(t) => self.math("inlineMath", &t),
            // Per ora la formula su una riga propria resta nel paragrafo: la separa `finish_frame`.
            Event::DisplayMath(t) => self.math("blockMath", &t),
        }
    }

    fn start(&mut self, tag: Tag) {
        match tag {
            Tag::Paragraph => self.start_block(json!({ "type": "paragraph" }), FrameKind::Inline),
            Tag::Heading { level, .. } => {
                self.start_block(json!({ "type": "heading", "attrs": { "level": level as u8 } }), FrameKind::Inline)
            }
            Tag::BlockQuote(_) => self.start_block(json!({ "type": "blockquote" }), FrameKind::Block),
            Tag::CodeBlock(kind) => {
                let language = match kind {
                    CodeBlockKind::Fenced(info) => info.split_whitespace().next().map(code_language),
                    CodeBlockKind::Indented => None,
                };
                self.start_block(json!({ "type": "codeBlock", "attrs": { "language": language } }), FrameKind::Code)
            }
            Tag::HtmlBlock => self.start_block(json!({}), FrameKind::Html),
            Tag::List(first) => {
                let node = match first {
                    Some(n) => json!({ "type": "orderedList", "attrs": { "start": n } }),
                    None => json!({ "type": "bulletList" }),
                };
                self.start_block(node, FrameKind::Block)
            }
            Tag::Item => self.start_block(json!({ "type": "listItem" }), FrameKind::Block),
            // Tabelle (passo 4.6): la prima riga del Markdown è l'intestazione.
            Tag::Table(_) => self.start_block(json!({ "type": "table" }), FrameKind::Block),
            Tag::TableHead => {
                self.table_head = true;
                self.start_block(json!({ "type": "tableRow" }), FrameKind::Block)
            }
            Tag::TableRow => self.start_block(json!({ "type": "tableRow" }), FrameKind::Block),
            Tag::TableCell => {
                let kind = if self.table_head { "tableHeader" } else { "tableCell" };
                self.start_block(json!({ "type": kind }), FrameKind::Block)
            }
            Tag::Emphasis => self.marks.push(Some(json!({ "type": "italic" }))),
            Tag::Strong => self.marks.push(Some(json!({ "type": "bold" }))),
            Tag::Strikethrough => self.marks.push(Some(json!({ "type": "strike" }))),
            Tag::Superscript | Tag::Subscript => self.marks.push(None),
            Tag::Link { link_type, dest_url, .. } => {
                let mark = self.link_mark(link_type, &dest_url);
                self.marks.push(mark)
            }
            Tag::Image { dest_url, .. } => {
                self.image = Some(String::new());
                self.image_dest = dest_url.trim().to_string();
            }
            // Note a piè di pagina, elenchi di definizioni e metadati: le opzioni del parser non li attivano.
            _ => {}
        }
    }

    fn end(&mut self, tag: TagEnd) {
        match tag {
            TagEnd::Paragraph
            | TagEnd::Heading(_)
            | TagEnd::BlockQuote(_)
            | TagEnd::CodeBlock
            | TagEnd::HtmlBlock
            | TagEnd::List(_)
            | TagEnd::Item
            | TagEnd::Table
            | TagEnd::TableRow
            | TagEnd::TableCell => self.end_block(),
            TagEnd::TableHead => {
                self.table_head = false;
                self.end_block()
            }
            TagEnd::Emphasis | TagEnd::Strong | TagEnd::Strikethrough | TagEnd::Superscript | TagEnd::Subscript | TagEnd::Link => {
                self.marks.pop();
            }
            // Immagine (passo 4.8): un nodo dell'editor; un file locale si copia più tardi (vedi `resolve_images`).
            TagEnd::Image => {
                if let Some(alt) = self.image.take() {
                    let dest = std::mem::take(&mut self.image_dest);
                    let src = if dest.contains("://") || dest.starts_with("data:") {
                        dest
                    } else {
                        let path = self.dir.join(percent_decode(dest.split(['#', '?']).next().unwrap_or("")));
                        format!("{IMPORT_IMAGE}{}", path.to_string_lossy().replace('\\', "/"))
                    };
                    let source = image_text(alt.trim());
                    if !self.capture(&source) {
                        self.inline(json!({ "type": "image", "attrs": { "src": src, "alt": alt.trim() } }));
                    }
                }
            }
            _ => {}
        }
    }

    /// Segno per il testo di un link: link web, riferimento a un'altra
    /// pagina, oppure nessun segno (per esempio per un link a un PDF).
    fn link_mark(&self, link_type: LinkType, dest: &str) -> Option<Value> {
        if let LinkType::WikiLink { .. } = link_type {
            return Some(json!({ "type": REFERENCE_MARK, "attrs": { "title": wiki_title(dest) } }));
        }
        let dest = dest.trim();
        if link_type == LinkType::Email {
            return Some(json!({ "type": "link", "attrs": { "href": format!("mailto:{dest}") } }));
        }
        if dest.contains("://") || dest.starts_with("mailto:") {
            return Some(json!({ "type": "link", "attrs": { "href": dest } }));
        }
        let path = percent_decode(dest.split('#').next().unwrap_or(""));
        if path.to_lowercase().ends_with(".md") {
            let path = self.dir.join(path);
            let stem = path.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            return Some(json!({
                "type": REFERENCE_MARK,
                "attrs": { "file": file_key(&path), "name": strip_notion_id(&stem).0 },
            }));
        }
        None
    }
}

/// Nodi prodotti da un elemento chiuso.
fn finish_frame(frame: Frame) -> Vec<Value> {
    let Frame { mut node, kind, mut children, text } = frame;
    match kind {
        FrameKind::Code => {
            let code = text.trim_end_matches('\n');
            if !code.is_empty() {
                node["content"] = json!([{ "type": "text", "text": code }]);
            }
            vec![node]
        }
        // I blocchi HTML li converte `Builder::add_html`.
        FrameKind::Html => Vec::new(),
        FrameKind::Aside => {
            // Il riquadro diventa un callout (passo 4.3). L'icona (per esempio 💡) sta da sola nel primo
            // paragrafo, come la scrive Notion, oppure all'inizio del primo paragrafo: diventa l'icona del callout.
            let is_icon = |t: &str| !t.is_empty() && t.chars().count() <= 3 && !t.is_ascii() && !t.chars().any(char::is_alphanumeric);
            let mut icon = "💡".to_string();
            if children.first().is_some_and(|n| n["type"] == "paragraph" && is_icon(&plain_text(n))) {
                icon = plain_text(&children.remove(0));
            } else if let Some(first) = children.first_mut().filter(|n| n["type"] == "paragraph").and_then(|n| n.pointer_mut("/content/0")) {
                let text = first["text"].as_str().unwrap_or_default().to_string();
                if let Some((head, rest)) = text.split_once(' ').filter(|(head, _)| first.get("marks").is_none() && is_icon(head)) {
                    icon = head.to_string();
                    first["text"] = json!(rest.trim_start());
                }
            }
            if children.is_empty() {
                children.push(json!({ "type": "paragraph" }));
            }
            vec![json!({ "type": "callout", "attrs": { "icon": icon, "color": "gray" }, "content": children })]
        }
        FrameKind::Inline if children.iter().any(is_block_in_line) => {
            if node["type"] == "paragraph" {
                return split_block_math(children);
            }
            // In un titolo la formula resta nella riga e l'immagine diventa testo.
            for child in &mut children {
                if child["type"] == "blockMath" {
                    child["type"] = json!("inlineMath");
                } else if child["type"] == "image" {
                    *child = json!({ "type": "text", "text": image_text(child["attrs"]["alt"].as_str().unwrap_or("")) });
                }
            }
            node["content"] = Value::Array(children);
            vec![node]
        }
        FrameKind::Block | FrameKind::Inline | FrameKind::Implicit => {
            match node["type"].as_str() {
                // Nello schema dell'editor una voce di elenco comincia sempre con un paragrafo.
                Some("listItem") if children.first().and_then(|c| c["type"].as_str()) != Some("paragraph") => {
                    children.insert(0, json!({ "type": "paragraph" }))
                }
                Some("blockquote" | "tableCell" | "tableHeader") if children.is_empty() => children.push(json!({ "type": "paragraph" })),
                Some("bulletList" | "orderedList") if children.is_empty() => return Vec::new(),
                _ => {}
            }
            if !children.is_empty() {
                node["content"] = Value::Array(children);
            }
            vec![node]
        }
    }
}

/// Testo di un blocco HTML senza i tag, con le entità più comuni decodificate.
fn strip_html(html: &str) -> String {
    let mut out = String::new();
    let mut tag = String::new();
    let mut in_tag = false;
    for c in html.chars() {
        match c {
            '<' => {
                in_tag = true;
                tag.clear();
            }
            '>' if in_tag => {
                in_tag = false;
                let name = tag.trim_start_matches('/').to_lowercase();
                if name.starts_with("br") || name.starts_with('p') || name.starts_with("div") || name.starts_with("summary") {
                    out.push('\n');
                }
            }
            _ if in_tag => tag.push(c),
            _ => out.push(c),
        }
    }
    out.replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&")
}

/// Decodifica le sequenze `%XX` dei link (per esempio `%20` per lo spazio).
fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let hex = |b: u8| (b as char).to_digit(16).map(|d| d as u8);
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%'
            && i + 2 < bytes.len()
            && let (Some(high), Some(low)) = (hex(bytes[i + 1]), hex(bytes[i + 2]))
        {
            out.push(high * 16 + low);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Titolo della pagina citata da `[[…]]`: senza l'eventuale cartella, la
/// sezione dopo `#` e l'estensione `.md`.
fn wiki_title(dest: &str) -> String {
    let target = dest.split('#').next().unwrap_or("");
    let name = target.rsplit(['/', '\\']).next().unwrap_or("");
    let name = name.strip_suffix(".md").unwrap_or(name);
    name.trim().to_string()
}

/// Chiave con cui si confrontano i percorsi dei file della cartella:
/// relativa alla cartella, con `/` come separatore, in minuscolo.
fn file_key(path: &Path) -> String {
    let mut parts: Vec<String> = Vec::new();
    for component in path.components() {
        match component {
            Component::Normal(p) => parts.push(p.to_string_lossy().to_lowercase()),
            Component::ParentDir => {
                parts.pop();
            }
            _ => {}
        }
    }
    parts.join("/")
}

/// Toglie dal nome di un file esportato da Notion l'identificativo di 32
/// cifre esadecimali che Notion aggiunge in fondo. Restituisce anche se il
/// nome lo aveva, cioè se il file viene da Notion.
fn strip_notion_id(stem: &str) -> (String, bool) {
    if let Some((name, id)) = stem.trim().rsplit_once(' ')
        && id.len() == 32
        && id.chars().all(|c| c.is_ascii_hexdigit())
    {
        return (name.trim().to_string(), true);
    }
    (stem.trim().to_string(), false)
}

/// Intestazione YAML del file (tra due righe `---`) e resto del testo.
fn split_front_matter(text: &str) -> (&str, &str) {
    let Some(rest) = text.strip_prefix("---\n") else { return ("", text) };
    if let Some(body) = rest.strip_prefix("---\n") {
        return ("", body);
    }
    if let Some(end) = rest.find("\n---\n") {
        return (&rest[..end], &rest[end + 5..]);
    }
    match rest.strip_suffix("\n---") {
        Some(front) => (front, ""),
        None => ("", text),
    }
}

/// Tag scritti nell'intestazione YAML, come fa Obsidian: `tags: [a, b]`,
/// `tags: a, b` oppure un elenco di righe `- a` sotto `tags:`. Senza «#» e
/// virgolette, una volta sola anche se ripetuti con maiuscole diverse, in
/// ordine alfabetico. L'importazione li trasforma in collegamenti a pagine
/// con lo stesso nome.
fn front_matter_tags(front: &str) -> Vec<String> {
    let mut raw: Vec<String> = Vec::new();
    let mut in_list = false;
    for line in front.lines() {
        if in_list {
            if let Some(item) = line.trim_start().strip_prefix("- ") {
                raw.push(item.to_string());
                continue;
            }
            in_list = false;
        }
        let Some(value) = line.strip_prefix("tags:").or_else(|| line.strip_prefix("tag:")) else { continue };
        let value = value.trim();
        if value.is_empty() {
            in_list = true;
        } else {
            raw.extend(value.trim_start_matches('[').trim_end_matches(']').split(',').map(str::to_string));
        }
    }
    let mut tags: Vec<String> = raw
        .iter()
        .map(|t| t.trim().trim_matches(['"', '\'']).trim().trim_start_matches('#').trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();
    tags.sort_by_key(|t| t.to_lowercase());
    tags.dedup_by(|a, b| a.to_lowercase() == b.to_lowercase());
    tags
}

fn heading_level(node: &Value) -> Option<u64> {
    (node["type"] == "heading").then(|| node["attrs"]["level"].as_u64()).flatten()
}

fn plain_text(node: &Value) -> String {
    doc_to_text(node).trim().to_string()
}

/// Toglie dai nodi i segni dei riferimenti e restituisce le pagine citate.
fn take_refs(nodes: &mut [Value], refs: &mut Vec<Target>) {
    for node in nodes {
        if let Some(marks) = node.get_mut("marks").and_then(Value::as_array_mut) {
            marks.retain(|m| {
                if m["type"] != REFERENCE_MARK {
                    return true;
                }
                if let Some(title) = m["attrs"]["title"].as_str() {
                    refs.push(Target::Title(title.to_string()));
                }
                if let Some(key) = m["attrs"]["file"].as_str() {
                    let name = m["attrs"]["name"].as_str().unwrap_or(key).to_string();
                    refs.push(Target::File { key: key.to_string(), name });
                }
                false
            });
            if marks.is_empty()
                && let Some(object) = node.as_object_mut()
            {
                object.remove("marks");
            }
        }
        if let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) {
            take_refs(children, refs);
        }
    }
}

/// Nodi che il Markdown mette dentro un paragrafo ma che nell'editor stanno
/// su una riga propria: le formule fra `$$` e le immagini.
fn is_block_in_line(node: &Value) -> bool {
    node["type"] == "blockMath" || node["type"] == "image"
}

/// Testo che sostituisce un'immagine dove l'immagine non può stare o non si trova.
fn image_text(alt: &str) -> String {
    if alt.is_empty() { "[immagine]".to_string() } else { format!("[immagine: {alt}]") }
}

/// Divide un paragrafo che contiene formule su una riga propria o immagini:
/// ognuna diventa un nodo a sé, il testo intorno resta in paragrafi.
fn split_block_math(children: Vec<Value>) -> Vec<Value> {
    let mut out = Vec::new();
    let mut line = Vec::new();
    let flush = |line: &mut Vec<Value>, out: &mut Vec<Value>| {
        // Gli a capo e gli spazi accanto alla formula non servono più.
        while line.last().is_some_and(is_blank_inline) {
            line.pop();
        }
        let start = line.iter().position(|n| !is_blank_inline(n)).unwrap_or(line.len());
        let content: Vec<Value> = line.drain(..).skip(start).collect();
        if !content.is_empty() {
            out.push(json!({ "type": "paragraph", "content": content }));
        }
    };
    for child in children {
        if is_block_in_line(&child) {
            flush(&mut line, &mut out);
            out.push(child);
        } else {
            line.push(child);
        }
    }
    flush(&mut line, &mut out);
    out
}

fn is_blank_inline(node: &Value) -> bool {
    node["type"] == "hardBreak" || (node["type"] == "text" && node["text"].as_str().is_some_and(|t| t.trim().is_empty()))
}

/// Testo LaTeX di una formula, senza spazi ai lati. Notion esporta una
/// formula in corsivo come `$*x*$`: gli asterischi non fanno parte della formula.
fn clean_latex(latex: &str) -> String {
    let mut latex = latex.trim();
    for wrapper in ["**", "*", "_"] {
        if latex.len() > 2 * wrapper.len() && latex.starts_with(wrapper) && latex.ends_with(wrapper) {
            latex = latex[wrapper.len()..latex.len() - wrapper.len()].trim();
        }
    }
    latex.to_string()
}

/// Copia nella cartella dei file le immagini locali dei nodi (indirizzo
/// `import:<percorso>`) e scrive nel nodo il riferimento `files/<nome>`.
/// Un'immagine che non si trova diventa un paragrafo con il testo alternativo.
fn resolve_images(nodes: &mut [Value], root: &Path, files_dir: Option<&Path>, report: &mut ImportReport) -> Result<()> {
    for node in nodes {
        let local = node["type"] == "image" && node["attrs"]["src"].as_str().is_some_and(|s| s.starts_with(IMPORT_IMAGE));
        if local {
            let path = root.join(node["attrs"]["src"].as_str().unwrap_or("").trim_start_matches(IMPORT_IMAGE));
            match files_dir.filter(|_| path.is_file()) {
                Some(files_dir) => {
                    let name = files::copy(files_dir, &path)?;
                    node["attrs"]["src"] = json!(format!("{}{name}", files::PREFIX));
                    report.images_copied += 1;
                }
                None => {
                    let alt = node["attrs"]["alt"].as_str().unwrap_or("").to_string();
                    *node = json!({ "type": "paragraph", "content": [{ "type": "text", "text": image_text(&alt) }] });
                    report.images_missing += 1;
                }
            }
        }
        if let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) {
            resolve_images(children, root, files_dir, report)?;
        }
    }
    Ok(())
}

/// Nome del linguaggio di un blocco di codice come lo usa l'editor (i nomi
/// di highlight.js, passo 4.4): per esempio Notion scrive «plain text» e
/// «c++», l'editor usa «plaintext» e «cpp».
fn code_language(name: &str) -> String {
    let name = name.to_lowercase();
    let known = match name.as_str() {
        "plain" | "text" | "txt" => "plaintext",
        "c++" => "cpp",
        "c#" => "csharp",
        "sh" | "shell" | "zsh" => "bash",
        "ps1" | "pwsh" | "ps" => "powershell",
        "py" => "python",
        "js" => "javascript",
        "ts" => "typescript",
        "yml" => "yaml",
        "html" => "xml",
        "rs" => "rust",
        "docker" => "dockerfile",
        "tex" => "latex",
        "md" => "markdown",
        "toml" => "ini",
        _ => return name,
    };
    known.to_string()
}

/// Porta i titoli del testo al livello dell'editor: il livello `base + 1`
/// del Markdown diventa il livello 1. È l'inverso dell'esportazione, che
/// scrive i titoli di livello 1 dei blocchi come `###`.
fn shift_headings(nodes: &mut [Value], base: u64) {
    for node in nodes {
        if let Some(level) = heading_level(node) {
            // L'editor ha quattro livelli di titolo, come Notion (passo 4.3).
            node["attrs"]["level"] = json!(level.saturating_sub(base).clamp(1, 4));
        }
        if let Some(children) = node.get_mut("content").and_then(Value::as_array_mut) {
            shift_headings(children, base);
        }
    }
}

fn doc(nodes: Vec<Value>) -> Value {
    let content = if nodes.is_empty() { vec![json!({ "type": "paragraph" })] } else { nodes };
    json!({ "type": "doc", "content": content })
}

/// Dove va il prossimo contenuto di un file di Notion.
#[derive(Debug, PartialEq)]
enum Destination {
    PageText,
    /// L'ultimo blocco creato, che comincia con un titolo.
    LastSection,
    /// Un blocco senza titolo, da creare con il primo contenuto non vuoto.
    NewSection,
}

fn put(node: Value, dest: &mut Destination, text: &mut Vec<Value>, sections: &mut Vec<Section>) {
    match dest {
        Destination::PageText => text.push(node),
        Destination::LastSection => match sections.last_mut() {
            Some(section) => section.nodes.push(node),
            None => text.push(node),
        },
        Destination::NewSection => {
            // Notion lascia spesso paragrafi vuoti: da soli non creano un blocco.
            if node["type"] == "paragraph" && node.get("content").is_none() {
                return;
            }
            sections.push(Section { title: String::new(), nodes: vec![node], refs: Vec::new() });
            *dest = Destination::LastSection;
        }
    }
}

/// Legge un file. Restituisce il motivo per cui il file non va importato, se ce n'è uno.
fn parse_file(rel: &Path, source: &str) -> std::result::Result<ParsedFile, String> {
    let source = source.replace("\r\n", "\n");
    let (front, body) = split_front_matter(&source);
    if front.lines().any(|l| l.starts_with("mdnotes-id:")) {
        return Err("it is a file exported by Multidimensional Notes".to_string());
    }
    let stem = rel.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
    let (file_title, from_notion) = strip_notion_id(&stem);
    let dir = rel.parent().unwrap_or(Path::new(""));
    let mut builder = Builder::new(dir);
    for event in Parser::new_ext(body, options()) {
        builder.event(event);
    }
    let mut nodes = builder.finish();

    // Il titolo è il primo titolo `#`, se il file comincia con quello (come fa Notion); altrimenti il nome del file.
    let mut title = file_title;
    if nodes.first().and_then(heading_level) == Some(1) {
        let first = nodes.remove(0);
        let text = plain_text(&first);
        if !text.is_empty() {
            title = text;
        }
    }

    let mut text = Vec::new();
    let mut sections: Vec<Section> = Vec::new();
    let mut base = 1;
    let section_from = |mut heading: Value| {
        let mut refs = Vec::new();
        take_refs(std::slice::from_mut(&mut heading), &mut refs);
        Section { title: plain_text(&heading), nodes: Vec::new(), refs }
    };
    if from_notion {
        // Nei file di Notion ogni titolo e ogni toggle (una voce di primo livello di un elenco puntato con un
        // contenuto annidato) diventa un blocco, nell'ordine del file. Il testo che segue un toggle o una riga
        // «---» va in un blocco senza titolo, così l'ordine di lettura resta quello di Notion.
        let mut dest = Destination::PageText;
        for node in nodes {
            if heading_level(&node).is_some() {
                sections.push(section_from(node));
                dest = Destination::LastSection;
            } else if node["type"] == "horizontalRule" && dest != Destination::PageText {
                dest = Destination::NewSection;
            } else if node["type"] == "bulletList" {
                let mut plain = Vec::new();
                for item in node["content"].as_array().cloned().unwrap_or_default() {
                    let children = item["content"].as_array().cloned().unwrap_or_default();
                    if children.len() > 1 && children[0]["type"] == "paragraph" {
                        if !plain.is_empty() {
                            let list = json!({ "type": "bulletList", "content": std::mem::take(&mut plain) });
                            put(list, &mut dest, &mut text, &mut sections);
                        }
                        // Una prima riga lunga o una definizione («X = …») resta nel testo: un blocco con un
                        // titolo è anche una pagina, e una frase intera non è un buon nome di pagina.
                        let first = plain_text(&children[0]);
                        let section = if first.chars().count() <= MAX_TOGGLE_TITLE && !first.contains(" = ") {
                            Section { nodes: children[1..].to_vec(), ..section_from(children[0].clone()) }
                        } else {
                            Section { title: String::new(), nodes: children, refs: Vec::new() }
                        };
                        sections.push(section);
                        dest = Destination::NewSection;
                    } else {
                        plain.push(item);
                    }
                }
                if !plain.is_empty() {
                    put(json!({ "type": "bulletList", "content": plain }), &mut dest, &mut text, &mut sections);
                }
            } else {
                put(node, &mut dest, &mut text, &mut sections);
            }
        }
    } else if let Some(level) = nodes.iter().filter_map(heading_level).min() {
        base = level;
        for node in nodes {
            if heading_level(&node) == Some(level) {
                sections.push(section_from(node));
            } else if let Some(section) = sections.last_mut() {
                section.nodes.push(node);
            } else {
                text.push(node);
            }
        }
    } else {
        text = nodes;
    }

    let mut text_refs = Vec::new();
    take_refs(&mut text, &mut text_refs);
    shift_headings(&mut text, base);
    for section in &mut sections {
        take_refs(&mut section.nodes, &mut section.refs);
        shift_headings(&mut section.nodes, base);
    }
    // Una sottopagina di Notion sta in una cartella con lo stesso nome del file della pagina madre, accanto a quel file.
    let parent_folder = dir.file_name().map(|name| {
        let grandparent = dir.parent().unwrap_or(Path::new(""));
        (file_key(grandparent), strip_notion_id(&name.to_string_lossy()).0.to_lowercase())
    });
    Ok(ParsedFile {
        key: file_key(rel),
        title,
        tags: front_matter_tags(front),
        depth: dir.components().count(),
        dir_key: file_key(dir),
        name_key: strip_notion_id(&stem).0.to_lowercase(),
        parent_folder,
        text,
        text_refs,
        sections,
    })
}

/// File `.md` della cartella e delle sottocartelle, con il percorso relativo
/// alla cartella, in ordine. I file e le cartelle nascosti (il cui nome
/// comincia con un punto, come `.obsidian`) non vengono letti.
fn markdown_files(root: &Path) -> std::io::Result<Vec<PathBuf>> {
    let mut files = Vec::new();
    let mut pending = vec![PathBuf::new()];
    while let Some(rel) = pending.pop() {
        for entry in std::fs::read_dir(root.join(&rel))? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') {
                continue;
            }
            let path = rel.join(&name);
            if entry.file_type()?.is_dir() {
                pending.push(path);
            } else if name.to_lowercase().ends_with(".md") {
                files.push(path);
            }
        }
    }
    files.sort();
    Ok(files)
}

impl Store {
    /// Importa i file Markdown della cartella `dir` e delle sue
    /// sottocartelle (vedi la descrizione del modulo). Se esiste già una
    /// pagina con lo stesso titolo di un file, i blocchi nuovi vanno in
    /// quella pagina, e il testo del file diventa il testo della pagina solo
    /// se la pagina non ne ha uno. Le pagine dei file della cartella scelta
    /// vengono fissate nella barra laterale. Se qualcosa non va, il database
    /// resta com'era prima dell'importazione.
    /// Importa i file Markdown della cartella `dir`. Le immagini locali
    /// citate nei file si copiano nella cartella dei file `files_dir`; senza
    /// cartella dei file restano testo.
    pub fn import_markdown(&mut self, dir: &Path, files_dir: Option<&Path>) -> Result<ImportReport> {
        let unreadable = |e: std::io::Error| Error::ImportDir { dir: dir.display().to_string(), reason: e.to_string() };
        let files = markdown_files(dir).map_err(unreadable)?;
        let mut report = ImportReport::default();
        let mut parsed = Vec::new();
        for rel in files {
            let shown = rel.to_string_lossy().replace('\\', "/");
            match std::fs::read_to_string(dir.join(&rel)) {
                Ok(text) => match parse_file(&rel, &text) {
                    Ok(mut file) => {
                        resolve_images(&mut file.text, dir, files_dir, &mut report)?;
                        for section in &mut file.sections {
                            resolve_images(&mut section.nodes, dir, files_dir, &mut report)?;
                        }
                        parsed.push(file)
                    }
                    Err(reason) => report.skipped.push(SkippedFile { path: shown, reason }),
                },
                Err(_) => report.skipped.push(SkippedFile {
                    path: shown,
                    reason: "it cannot be read as UTF-8 text".to_string(),
                }),
            }
        }
        report.files = parsed.len();
        self.conn.execute_batch("BEGIN IMMEDIATE")?;
        match self.import_files(parsed, &mut report) {
            Ok(()) => {
                self.conn.execute_batch("COMMIT")?;
                Ok(report)
            }
            Err(e) => {
                let _ = self.conn.execute_batch("ROLLBACK");
                Err(e)
            }
        }
    }

    fn import_files(&mut self, files: Vec<ParsedFile>, report: &mut ImportReport) -> Result<()> {
        // Pagine esistenti per titolo, senza distinguere maiuscole e minuscole: se più pagine hanno lo stesso titolo vale la più vecchia.
        let data = self.load()?;
        let mut existing: Vec<&Block> = data.blocks.values().filter(|b| !b.title.trim().is_empty()).collect();
        existing.sort_by_key(|b| b.created_at);
        let mut by_title: HashMap<String, Id> = HashMap::new();
        for block in existing {
            by_title.entry(block.title.trim().to_lowercase()).or_insert_with(|| block.id.clone());
        }
        let before: BTreeSet<Id> = by_title.values().cloned().collect();

        // Vengono fissate le pagine dei file meno annidati: di solito quelli della cartella scelta.
        let top_depth = files.iter().map(|f| f.depth).min().unwrap_or(0);
        let mut by_file: HashMap<String, Id> = HashMap::new();
        let mut pages = Vec::new();
        let mut matched = BTreeSet::new();
        for file in &files {
            let key = file.title.to_lowercase();
            let id = match by_title.get(&key) {
                Some(id) => {
                    if before.contains(id) {
                        matched.insert(id.clone());
                    }
                    id.clone()
                }
                None => {
                    let id = self.create_block(&file.title, None, file.depth == top_depth)?;
                    report.pages_created += 1;
                    by_title.insert(key, id.clone());
                    id
                }
            };
            by_file.insert(file.key.clone(), id.clone());
            pages.push(id);
        }
        report.pages_existing = matched.len();

        // Pagina madre di ogni file e sottopagine di ogni file, nell'ordine in
        // cui la pagina madre le cita, poi in ordine di titolo.
        let by_name: HashMap<(String, String), usize> =
            files.iter().enumerate().map(|(i, f)| ((f.dir_key.clone(), f.name_key.clone()), i)).collect();
        let mut children_of: Vec<Vec<usize>> = vec![Vec::new(); files.len()];
        for (i, file) in files.iter().enumerate() {
            if let Some(p) = file.parent_folder.as_ref().and_then(|k| by_name.get(k)).copied()
                && p != i
            {
                children_of[p].push(i);
            }
        }
        for (p, children) in children_of.iter_mut().enumerate() {
            let parent = &files[p];
            let cited: Vec<&String> = parent
                .text_refs
                .iter()
                .chain(parent.sections.iter().flat_map(|s| &s.refs))
                .filter_map(|t| match t {
                    Target::File { key, .. } => Some(key),
                    Target::Title(_) => None,
                })
                .collect();
            children.sort_by_key(|&c| {
                let position = cited.iter().position(|key| **key == files[c].key).unwrap_or(usize::MAX);
                (position, files[c].title.to_lowercase())
            });
        }
        // I riferimenti di una pagina madre alle sue sottopagine non diventano collegamenti: le collega già la gerarchia.
        let child_pages: Vec<BTreeSet<Id>> =
            children_of.iter().map(|children| children.iter().map(|&c| pages[c].clone()).collect()).collect();

        // In ogni pagina compaiono, in quest'ordine: i blocchi del suo file, le sue sottopagine e infine i
        // blocchi di altri file che la citano. Per questo i collegamenti si creano in tre passaggi.
        // 1. Testo, tag e blocchi di ogni file; i riferimenti si mettono da parte. I tag dell'intestazione
        //    diventano collegamenti a pagine con lo stesso nome (dall'11 dicembre 2026 l'app non ha più i tag).
        let mut references: Vec<(Id, Vec<Target>, usize)> = Vec::new();
        for (i, (file, page)) in files.into_iter().zip(&pages).enumerate() {
            if !file.text.is_empty() && doc_to_text(&self.block(page)?.content).trim().is_empty() {
                self.set_content(page, &doc(file.text))?;
            }
            for tag in &file.tags {
                let topic = match self.find_page_named(tag)? {
                    Some(id) => id,
                    None => {
                        report.pages_created += 1;
                        self.create_block(tag, None, false)?
                    }
                };
                if topic != *page && self.link(page, &topic, "")?.is_some() {
                    report.links_created += 1;
                }
            }
            references.push((page.clone(), file.text_refs, i));
            let children: Vec<Block> =
                self.links_of_topic(page)?.iter().filter_map(|l| self.block(&l.block_id).ok()).collect();
            for section in file.sections {
                let content = doc(section.nodes);
                let text = doc_to_text(&content);
                let same = children.iter().find(|b| b.title.trim() == section.title && doc_to_text(&b.content) == text);
                let block = match same {
                    Some(b) => {
                        report.blocks_existing += 1;
                        b.id.clone()
                    }
                    None => {
                        let id = self.create_block(&section.title, Some(content), false)?;
                        self.link(&id, page, "")?;
                        report.blocks_created += 1;
                        id
                    }
                };
                references.push((block, section.refs, i));
            }
        }

        // 2. Ogni sottopagina compare nella pagina madre con il tipo «part of».
        for (p, children) in children_of.iter().enumerate() {
            for &c in children {
                if pages[c] != pages[p]
                    && let Some(link) = self.link(&pages[c], &pages[p], "")?
                {
                    self.set_link_kind(&link, PART_OF)?;
                    report.links_created += 1;
                }
            }
        }

        // 3. Riferimenti.
        let mut unresolved = BTreeSet::new();
        for (block, refs, i) in references {
            self.link_targets(&block, &refs, &by_title, &by_file, &child_pages[i], report, &mut unresolved)?;
        }
        report.unresolved = unresolved.into_iter().collect();
        Ok(())
    }

    /// Collega il blocco alle pagine citate nei suoi riferimenti.
    fn link_targets(
        &mut self,
        block: &str,
        refs: &[Target],
        by_title: &HashMap<String, Id>,
        by_file: &HashMap<String, Id>,
        skip: &BTreeSet<Id>,
        report: &mut ImportReport,
        unresolved: &mut BTreeSet<String>,
    ) -> Result<()> {
        for target in refs {
            let (found, name) = match target {
                Target::Title(title) => (by_title.get(&title.to_lowercase()), title),
                Target::File { key, name } => (by_file.get(key), name),
            };
            match found {
                Some(topic) if topic != block && !skip.contains(topic) => {
                    if self.link(block, topic, "")?.is_some() {
                        report.links_created += 1;
                    }
                }
                Some(_) => {}
                None => {
                    if !name.is_empty() {
                        unresolved.insert(name.clone());
                    }
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Store, doc_to_text};

    fn write(dir: &Path, rel: &str, text: &str) {
        let path = dir.join(rel);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }

    fn page(s: &Store, title: &str) -> Block {
        s.resolve(title).unwrap()
    }

    fn children(s: &Store, page_id: &str) -> Vec<Block> {
        s.links_of_topic(page_id).unwrap().iter().map(|l| s.block(&l.block_id).unwrap()).collect()
    }

    fn topics(s: &Store, block_id: &str) -> Vec<String> {
        s.links_of_block(block_id).unwrap().iter().map(|l| s.block(&l.topic_id).unwrap().title).collect()
    }

    /// Cartella in stile Obsidian. I dati di esempio hanno già le pagine Python e Mathematics.
    fn obsidian_folder() -> tempfile::TempDir {
        let dir = tempfile::tempdir().unwrap();
        let d = dir.path();
        write(
            d,
            "Python.md",
            "Testo della pagina, vedi [[Mathematics]].\n\n## Liste\n\nLe liste sono **ordinate**.\n\n### Dettagli\n\n- uno\n- due\n\n## Dizionari\n\nVedi [[Algebra|l'algebra]] e [[Inesistente]].\n",
        );
        write(
            d,
            "Algebra.md",
            "---\ntags: [esame, \"Da Studiare\"]\n---\nVettori e matrici.\n\n## Prodotto scalare\n\nSi usa in [Python](Python.md).\n",
        );
        write(d, "sotto/Nota.md", "# Titolo vero\n\nUn link [esterno](https://example.com).\n");
        write(d, ".obsidian/nascosta.md", "## Non va importata\n");
        write(d, "Esportata.md", "---\nmdnotes-id: abc\npinned: true\n---\n\n# Esportata\n");
        write(d, "immagine.png", "non è Markdown");
        dir
    }

    #[test]
    fn importa_pagine_sezioni_e_riferimenti() {
        let dir = obsidian_folder();
        let mut s = Store::open_in_memory().unwrap();
        let report = s.import_markdown(dir.path(), None).unwrap();
        assert_eq!(report.files, 3);
        assert_eq!(report.pages_created, 4, "{report:?}");
        assert_eq!(report.pages_existing, 1);
        assert_eq!(report.blocks_created, 3);
        assert_eq!(report.links_created, 5);
        assert_eq!(report.unresolved, ["Inesistente"]);
        assert_eq!(report.skipped.len(), 1);
        assert_eq!(report.skipped[0].path, "Esportata.md");

        // La pagina Python esisteva già: riceve il testo, che era vuoto, e i blocchi dopo il Transformer.
        let python = page(&s, "Python");
        assert_eq!(doc_to_text(&python.content), "Testo della pagina, vedi Mathematics.");
        assert_eq!(topics(&s, &python.id), ["Mathematics"]);
        // «Prodotto scalare» (dal file Algebra.md) compare qui perché il suo testo cita Python.md: viene dopo i
        // blocchi del file Python.md.
        let blocks = children(&s, &python.id);
        let titles: Vec<&str> = blocks.iter().map(|b| b.title.as_str()).collect();
        assert_eq!(titles, ["Transformer", "Liste", "Dizionari", "Prodotto scalare"]);
        let blocks = &blocks[..3];
        let liste = &blocks[1].content["content"];
        assert_eq!(liste[0]["content"][1]["marks"][0]["type"], "bold");
        assert_eq!(liste[1], json!({ "type": "heading", "attrs": { "level": 1 }, "content": [{ "type": "text", "text": "Dettagli" }] }));
        assert_eq!(liste[2]["type"], "bulletList");
        assert_eq!(liste[2]["content"][1]["content"][0]["content"][0]["text"], "due");
        assert_eq!(doc_to_text(&blocks[2].content), "Vedi l'algebra e Inesistente.");
        assert_eq!(topics(&s, &blocks[2].id), ["Algebra", "Python"]);

        // Pagina nuova, fissata perché sta nella cartella scelta, collegata alle pagine dei tag dell'intestazione.
        let algebra = page(&s, "Algebra");
        assert!(algebra.pinned);
        assert_eq!(topics(&s, &algebra.id), ["Da Studiare", "esame"]);
        let scalar = &children(&s, &algebra.id)[0];
        assert_eq!(scalar.title, "Prodotto scalare");
        assert_eq!(topics(&s, &scalar.id), ["Algebra", "Python"]);

        // Il titolo viene dalla prima riga «#»; la pagina di una sottocartella non è fissata.
        let nota = page(&s, "Titolo vero");
        assert!(!nota.pinned);
        let link = &nota.content["content"][0]["content"][1];
        assert_eq!(link["marks"][0], json!({ "type": "link", "attrs": { "href": "https://example.com" } }));
        assert!(s.resolve("Non va importata").is_err());
    }

    #[test]
    fn importare_due_volte_non_duplica_niente() {
        let dir = obsidian_folder();
        let mut s = Store::open_in_memory().unwrap();
        s.import_markdown(dir.path(), None).unwrap();
        let before = s.load().unwrap();
        let again = s.import_markdown(dir.path(), None).unwrap();
        assert_eq!((again.pages_created, again.blocks_created, again.links_created), (0, 0, 0));
        assert_eq!(again.pages_existing, 3);
        assert_eq!(again.blocks_existing, 3);
        let after = s.load().unwrap();
        assert_eq!(after.blocks.len(), before.blocks.len());
        assert_eq!(after.links.len(), before.links.len());
    }

    #[test]
    fn nei_file_di_notion_i_toggle_diventano_blocchi() {
        let dir = tempfile::tempdir().unwrap();
        let id = "3c8d0f295ae88045b682f64e2e7ca9e8";
        let sub = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
        write(
            dir.path(),
            &format!("Strumenti {id}.md"),
            &format!(
                "# Strumenti\n\n- `python3 -c` = esegue un comando\n- **Interprete**\n    \n    - Il codice è testo\n    - PATH è una variabile\n- **Moduli**\n    \n    Vedi [Sotto](Strumenti%20{id}/Sotto%20{sub}.md) e [Assente](Assente%20{sub}.md).\n\nTesto finale.\n"
            ),
        );
        // La sottopagina sta nella cartella «Strumenti» (qui con l'identificativo, come nelle esportazioni più vecchie).
        write(dir.path(), &format!("Strumenti {id}/Sotto {sub}.md"), "# Sotto\n\nSottopagina.\n");
        let mut s = Store::open_in_memory().unwrap();
        let report = s.import_markdown(dir.path(), None).unwrap();
        assert_eq!((report.pages_created, report.blocks_created, report.links_created), (2, 3, 1));
        assert_eq!(report.unresolved, ["Assente"]);

        let page_ = page(&s, "Strumenti");
        assert!(page_.pinned);
        assert_eq!(doc_to_text(&page_.content), "python3 -c = esegue un comando");
        assert_eq!(page_.content["content"][0]["type"], "bulletList");
        // Toggle, testo che segue l'ultimo toggle (blocco senza titolo) e, in fondo, la sottopagina.
        let blocks = children(&s, &page_.id);
        let titles: Vec<&str> = blocks.iter().map(|b| b.title.as_str()).collect();
        assert_eq!(titles, ["Interprete", "Moduli", "", "Sotto"]);
        assert_eq!(doc_to_text(&blocks[2].content), "Testo finale.");
        let items = &blocks[0].content["content"][0];
        assert_eq!(items["type"], "bulletList");
        assert_eq!(plain_text(&items["content"][0]), "Il codice è testo");
        assert_eq!(plain_text(&items["content"][1]), "PATH è una variabile");
        // Il riferimento dalla pagina madre alla sottopagina non crea un collegamento: c'è già quello della gerarchia.
        assert_eq!(topics(&s, &blocks[1].id), ["Strumenti"]);
        let sotto = page(&s, "Sotto");
        assert!(!sotto.pinned);
        assert_eq!(s.link_between(&sotto.id, &page_.id).unwrap().kind, "part of");
    }

    #[test]
    fn una_pagina_di_notion_con_toggle_titoli_e_separatori_resta_in_ordine() {
        let dir = tempfile::tempdir().unwrap();
        // Struttura della pagina Python esportata da Notion; la sottopagina sta in una cartella senza identificativo.
        write(
            dir.path(),
            "Esportazione/Informatica 3c8d0f295ae88057952dc5e106e61ee1.md",
            "# Informatica\n\n## Studio\n\nIntroduzione.\n\n---\n\nPrioritarie\n\n[Python](Informatica/Python%203c8d0f295ae88045b682f64e2e7ca9e8.md)\n",
        );
        write(
            dir.path(),
            "Esportazione/Informatica/Python 3c8d0f295ae88045b682f64e2e7ca9e8.md",
            "# Python\n\n- **Interprete**\n    - Il codice è <u>**testo**</u>\n    \n    <aside>\n    💡\n    \n    Gli eseguibili si chiamano `.exe`.\n    \n    </aside>\n    \n- **Moduli**\n    - **Modulo**: file `.py`\n- **RAM** = tavolo di lavoro\n    - dettaglio\n\n#### Note di Claude:\n\n<aside>\n💡\n\n**Per capire**: bytecode.\n\n</aside>\n\n---\n\nLIST: sequenza di valori\nSET: valori unici\n",
        );
        let mut s = Store::open_in_memory().unwrap();
        s.import_markdown(dir.path(), None).unwrap();

        // La pagina madre: blocco della sezione, testo dopo «---» in un blocco senza titolo, poi la sottopagina.
        let informatica = page(&s, "Informatica");
        assert!(informatica.pinned, "i file meno annidati sono fissati anche dentro una cartella dell'esportazione");
        let titles: Vec<String> = children(&s, &informatica.id).into_iter().map(|b| b.title).collect();
        assert_eq!(titles, ["Studio", "", "Python"]);

        // Python esiste già nei dati di esempio: riceve i blocchi dopo il Transformer.
        let blocks: Vec<Block> = children(&s, "python").into_iter().filter(|b| b.id != "transformer").collect();
        let titles: Vec<&str> = blocks.iter().map(|b| b.title.as_str()).collect();
        assert_eq!(titles, ["Interprete", "Moduli", "", "Note di Claude:", ""]);
        // Una definizione non diventa titolo: resta la prima riga del blocco.
        assert_eq!(doc_to_text(&blocks[2].content), "RAM = tavolo di lavoro\ndettaglio");
        let blocks: Vec<Block> = blocks.into_iter().filter(|b| !doc_to_text(&b.content).starts_with("RAM")).collect();
        // Sottolineato e riquadro di avviso come callout, con l'icona come attributo.
        let interprete = &blocks[0].content["content"];
        let testo = &interprete[0]["content"][0]["content"][0]["content"][1];
        assert_eq!(testo["text"], "testo");
        let marks: Vec<&str> = testo["marks"].as_array().unwrap().iter().map(|m| m["type"].as_str().unwrap()).collect();
        assert_eq!(marks, ["bold", "underline"]);
        assert_eq!(interprete[1]["type"], "callout");
        assert_eq!(interprete[1]["attrs"], json!({ "icon": "💡", "color": "gray" }));
        assert_eq!(plain_text(&interprete[1]), "Gli eseguibili si chiamano .exe.");
        assert_eq!(blocks[2].content["content"][0]["type"], "callout");
        assert_eq!(doc_to_text(&blocks[3].content), "LIST: sequenza di valoriSET: valori unici");
        assert_eq!(blocks[3].content["content"][0]["content"][1], json!({ "type": "hardBreak" }));
    }

    #[test]
    fn converte_gli_elementi_del_markdown_nello_schema_dell_editor() {
        let source = "Prima riga\nseconda con `codice` e ~~barrato~~.\n\n```python\nprint(1)\n```\n\n3. tre\n4. quattro\n\n> citazione\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n- [x] fatto\n- [ ] da fare\n\n![schema](img.png)\n\n---\n\n<aside>\n💡 Nota con `codice`\n</aside>\n";
        let file = parse_file(Path::new("Prova.md"), source).unwrap();
        assert_eq!(file.title, "Prova");
        let n = &file.text;
        assert_eq!(n[0]["content"][1], json!({ "type": "hardBreak" }));
        assert_eq!(n[0]["content"][3], json!({ "type": "text", "text": "codice", "marks": [{ "type": "code" }] }));
        assert_eq!(n[0]["content"][5]["marks"][0]["type"], "strike");
        assert_eq!(n[1], json!({ "type": "codeBlock", "attrs": { "language": "python" }, "content": [{ "type": "text", "text": "print(1)" }] }));
        assert_eq!(n[2]["type"], "orderedList");
        assert_eq!(n[2]["attrs"]["start"], 3);
        assert_eq!(n[3]["type"], "blockquote");
        let cell = |kind: &str, text: &str| json!({ "type": kind, "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": text }] }] });
        assert_eq!(
            n[4],
            json!({ "type": "table", "content": [
                { "type": "tableRow", "content": [cell("tableHeader", "a"), cell("tableHeader", "b")] },
                { "type": "tableRow", "content": [cell("tableCell", "1"), cell("tableCell", "2")] },
            ] })
        );
        assert_eq!(doc_to_text(&n[5]), "☑ fatto☐ da fare");
        assert_eq!(n[6], json!({ "type": "image", "attrs": { "src": "import:img.png", "alt": "schema" } }));
        assert_eq!(n[7]["type"], "horizontalRule");
        // L'icona sulla stessa riga del testo diventa l'icona del callout.
        assert_eq!(n[8]["type"], "callout");
        assert_eq!(plain_text(&n[8]), "Nota con codice");
        assert_eq!(n[8]["content"][0]["content"][1]["marks"][0]["type"], "code");
    }

    #[test]
    fn il_codice_prende_anche_i_segni_intorno() {
        let file = parse_file(Path::new("Prova.md"), "Il **`codice`** in grassetto.\n").unwrap();
        let marks: Vec<&str> = file.text[0]["content"][1]["marks"].as_array().unwrap().iter().map(|m| m["type"].as_str().unwrap()).collect();
        assert_eq!(marks, ["bold", "code"]);
    }

    #[test]
    fn i_titoli_piu_piccoli_diventano_titoli_di_livello_4() {
        let file = parse_file(Path::new("Prova.md"), "Testo\n\n> ##### Cinque\n>\n> ###### Sei\n").unwrap();
        let quote = &file.text[1]["content"];
        assert_eq!(quote[0]["attrs"]["level"], 4);
        assert_eq!(quote[1]["attrs"]["level"], 4);
    }

    #[test]
    fn le_immagini_si_copiano_nella_cartella_dei_file() {
        let dir = tempfile::tempdir().unwrap();
        write(dir.path(), "Note/Rete.md", "# Rete\n\nPrima ![Schema](Rete/schema%20(1).png) dopo\n\n![Persa](manca.png)\n\n![Web](https://example.com/a.png)\n");
        write(dir.path(), "Note/Rete/schema (1).png", "png");
        let files_dir = dir.path().join("files");
        let mut s = Store::open_in_memory().unwrap();
        let report = s.import_markdown(&dir.path().join("Note"), Some(&files_dir)).unwrap();
        assert_eq!((report.images_copied, report.images_missing), (1, 1));
        assert!(report.summary().contains("1 image copied"), "{}", report.summary());
        let n = page(&s, "Rete").content["content"].as_array().unwrap().clone();
        let kinds: Vec<&str> = n.iter().map(|c| c["type"].as_str().unwrap()).collect();
        assert_eq!(kinds, ["paragraph", "image", "paragraph", "paragraph", "image"]);
        let src = n[1]["attrs"]["src"].as_str().unwrap();
        let name = src.strip_prefix("files/").unwrap();
        assert!(name.starts_with("schema-1-") && name.ends_with(".png"), "{name}");
        assert_eq!(std::fs::read(files_dir.join(name)).unwrap(), b"png");
        assert_eq!(plain_text(&n[3]), "[immagine: Persa]");
        assert_eq!(n[4]["attrs"]["src"], "https://example.com/a.png");
    }

    #[test]
    fn le_celle_delle_tabelle_tengono_la_formattazione() {
        let source = "| Comando | Effetto |\n| --- | --- |\n| `ls` | **elenca** i file |\n|  | vuota a sinistra |\n";
        let file = parse_file(Path::new("Prova.md"), source).unwrap();
        let rows = file.text[0]["content"].as_array().unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[1]["content"][0]["content"][0]["content"][0], json!({ "type": "text", "text": "ls", "marks": [{ "type": "code" }] }));
        assert_eq!(rows[1]["content"][1]["content"][0]["content"][0]["marks"][0]["type"], "bold");
        // Una cella vuota contiene comunque un paragrafo, come vuole l'editor.
        assert_eq!(rows[2]["content"][0], json!({ "type": "tableCell", "content": [{ "type": "paragraph" }] }));
    }

    #[test]
    fn le_formule_diventano_nodi_dell_editor() {
        let source = "Sia $x^2$ e $*y*$.\n\n$$\n\\hat{y} = w_1x_1\n$$\n\nCosto $3 >= 1000 e $5.\n\n- voce\n\n    $$\nx=a\n    $$\n\n    dopo\n";
        let file = parse_file(Path::new("Prova.md"), source).unwrap();
        let n = &file.text;
        assert_eq!(n[0]["content"][1], json!({ "type": "inlineMath", "attrs": { "latex": "x^2" } }));
        assert_eq!(n[0]["content"][3], json!({ "type": "inlineMath", "attrs": { "latex": "y" } }));
        assert_eq!(n[1], json!({ "type": "blockMath", "attrs": { "latex": "\\hat{y} = w_1x_1" } }));
        // Due «$» con uno spazio prima del secondo non sono una formula.
        assert_eq!(plain_text(&n[2]), "Costo $3 >= 1000 e $5.");
        let item = &n[3]["content"][0]["content"];
        let kinds: Vec<&str> = item.as_array().unwrap().iter().map(|c| c["type"].as_str().unwrap()).collect();
        assert_eq!(kinds, ["paragraph", "blockMath", "paragraph"]);
        assert_eq!(item[1]["attrs"]["latex"], "x=a");
    }

    #[test]
    fn piccole_funzioni_di_supporto() {
        assert_eq!(percent_decode("Pagina%20%C3%A8%2F%zz%"), "Pagina è/%zz%");
        assert_eq!(wiki_title("cartella/Pagina.md#Sezione"), "Pagina");
        assert_eq!(file_key(Path::new("a/b/../C D.md")), "a/c d.md");
        assert_eq!(strip_notion_id("Python 3c8d0f295ae88045b682f64e2e7ca9e8"), ("Python".to_string(), true));
        assert_eq!([code_language("Plain"), code_language("C++"), code_language("shell"), code_language("SQL")], ["plaintext", "cpp", "bash", "sql"]);
        assert_eq!(strip_notion_id("Python 3"), ("Python 3".to_string(), false));
        assert_eq!(front_matter_tags("title: x\ntags:\n  - Uno\n  - \"#due tre\"\n  - uno\naltro: y"), ["due tre", "Uno"]);
        assert_eq!(split_front_matter("---\na: 1\n---\ntesto"), ("a: 1", "testo"));
        assert_eq!(split_front_matter("niente"), ("", "niente"));
    }

    #[test]
    fn una_cartella_che_non_esiste_da_un_errore() {
        let mut s = Store::open_in_memory().unwrap();
        let missing = std::env::temp_dir().join("mdnotes-cartella-che-non-esiste");
        assert!(matches!(s.import_markdown(&missing, None), Err(Error::ImportDir { .. })));
    }
}