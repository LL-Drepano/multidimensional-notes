//! Modello dati e operazioni di Multidimensional Notes.
//!
//! I dati stanno in un database SQLite. Tutte le modifiche passano da
//! [`Store`], che applica gli stessi controlli per l'app desktop e per gli
//! strumenti a riga di comando.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub mod export;
pub mod files;
pub mod import;

pub type Id = String;

/// Un blocco è l'unica unità di contenuto. Anche le pagine degli argomenti
/// sono blocchi: hanno un titolo e contengono i blocchi collegati a loro.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Block {
    pub id: Id,
    /// Vuoto per i blocchi che non sono usati come pagina.
    pub title: String,
    /// Testo principale, uguale in tutte le pagine (documento Tiptap in JSON).
    pub content: Value,
    /// I blocchi fissati compaiono nella barra laterale.
    pub pinned: bool,
    pub created_at: i64,
    pub updated_at: i64,
    /// Condizione di una pagina dinamica: la pagina mostra i blocchi che la
    /// soddisfano. `None` per le pagine normali e per gli altri blocchi.
    #[serde(default)]
    pub condition: Option<Condition>,
    /// Carattere della pagina: vuoto (predefinito), `serif` o `mono` (vedi [`FONTS`]).
    #[serde(default)]
    pub font: String,
    /// Icona della pagina: un'emoji, oppure vuoto.
    #[serde(default)]
    pub icon: String,
    /// Copertina della pagina: vuoto, un'immagine (`files/<nome>`) o una
    /// sfumatura (`gradient:1` … `gradient:8`, vedi [`set_cover`](Store::set_cover)).
    #[serde(default)]
    pub cover: String,
    /// Titolo con la sua formattazione: documento Tiptap con un solo elemento,
    /// un paragrafo o un titolo di livello da 1 a 3, con grassetto, colori e
    /// gli altri segni del testo. `title` ne è il testo semplice. `None` per i
    /// titoli mai formattati, che si mostrano come titoli di livello 3 (vedi
    /// [`title_doc_of`]).
    #[serde(default)]
    pub title_doc: Option<Value>,
    /// Un gruppo mostra dentro di sé, nelle pagine in cui compare, i blocchi
    /// collegati a lui; compresso, mostra solo il titolo.
    #[serde(default)]
    pub is_group: bool,
    /// Falso se la pagina non mostra il suo testo principale (impostazione
    /// «Has page text» del menu «⋯» della pagina, 10 dicembre 2026).
    #[serde(default = "default_true")]
    pub show_text: bool,
    /// Vero se la pagina mostra il suo grafo (impostazione «Show page graph»
    /// del menu «⋯» della pagina, 10 dicembre 2026).
    #[serde(default)]
    pub show_graph: bool,
    /// Falso se il blocco, nelle pagine in cui compare, mostra solo il suo
    /// testo, senza titolo, triangolo ed etichette (interruttore «Has title»
    /// del menu del blocco, 12 dicembre 2026). Il titolo resta salvato e resta
    /// il nome del blocco. I gruppi mostrano sempre il titolo.
    #[serde(default = "default_true")]
    pub show_title: bool,
}

fn default_true() -> bool {
    true
}

/// Livello dei titoli mai formattati: è quello con cui si mostravano prima che
/// i titoli si potessero formattare.
pub const DEFAULT_TITLE_LEVEL: u64 = 3;

/// Documento del titolo di un blocco: quello salvato oppure, per un titolo mai
/// formattato, un titolo di livello [`DEFAULT_TITLE_LEVEL`] con il testo del
/// titolo (un paragrafo vuoto se il titolo è vuoto).
pub fn title_doc_of(block: &Block) -> Value {
    if let Some(doc) = &block.title_doc {
        return doc.clone();
    }
    title_doc_with_text(None, &block.title)
}

/// Documento del titolo con il testo indicato, senza formattazione. Mantiene
/// il tipo di elemento di `old` (paragrafo o titolo, con il livello); senza
/// `old` un testo diventa un titolo di livello [`DEFAULT_TITLE_LEVEL`] e il
/// testo vuoto un paragrafo.
fn title_doc_with_text(old: Option<&Value>, text: &str) -> Value {
    let mut node = match old.and_then(|d| d.pointer("/content/0")) {
        Some(first) => {
            let mut node = json!({ "type": first.get("type").cloned().unwrap_or(json!("paragraph")) });
            if let Some(attrs) = first.get("attrs") {
                node["attrs"] = attrs.clone();
            }
            node
        }
        None if text.is_empty() => json!({ "type": "paragraph" }),
        None => json!({ "type": "heading", "attrs": { "level": DEFAULT_TITLE_LEVEL } }),
    };
    if !text.is_empty() {
        node["content"] = json!([{ "type": "text", "text": text }]);
    }
    json!({ "type": "doc", "content": [node] })
}

/// Testo semplice del documento di un titolo, su una sola riga, senza spazi
/// all'inizio e alla fine: lo spazio che «[[» aggiunge dopo un riferimento
/// non deve restare nel nome del blocco (che `resolve` confronta per intero).
pub fn title_text(doc: &Value) -> String {
    doc_to_plain_text(doc).replace(['\r', '\n'], " ").trim().to_string()
}

/// Caratteri che si possono scegliere per una pagina, oltre a quello predefinito (vuoto).
pub const FONTS: [&str; 2] = ["serif", "mono"];

/// Numero di sfumature che si possono scegliere come copertina di una pagina.
pub const GRADIENTS: u32 = 8;

/// Lunghezza massima, in caratteri, dell'icona di una pagina (un'emoji può
/// essere fatta di più caratteri, per esempio con il colore della pelle).
const MAX_ICON_CHARS: usize = 16;

/// Condizione di una pagina dinamica: un elenco di regole, combinate secondo `mode`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Condition {
    pub mode: Mode,
    pub rules: Vec<Rule>,
}

/// Come si combinano le regole di una condizione.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Mode {
    /// Il blocco deve soddisfare tutte le regole.
    #[default]
    All,
    /// Basta che il blocco soddisfi almeno una regola.
    Any,
}

/// Una regola della condizione, eventualmente negata.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Rule {
    /// Vero per le regole negate, per esempio «non è collegato a Python».
    #[serde(default)]
    pub not: bool,
    #[serde(flatten)]
    pub test: Test,
}

/// Che cosa controlla una regola.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Test {
    /// Il blocco è collegato all'argomento `topic` (vuoto: a un argomento
    /// qualunque) con il tipo `kind` (vuoto: con un tipo qualunque o senza tipo).
    Linked {
        #[serde(default)]
        topic: Id,
        #[serde(default)]
        kind: String,
    },
    /// Il titolo, il testo principale o le prospettive del blocco contengono
    /// tutte le parole indicate, come nella ricerca ([`Store::search`]).
    Text {
        #[serde(default)]
        words: String,
    },
}

impl Test {
    /// Falso per le regole ancora da completare (parole vuote): queste regole
    /// non contano nella condizione.
    pub fn is_complete(&self) -> bool {
        match self {
            Test::Linked { .. } => true,
            Test::Text { words } => fts_query(words).is_some(),
        }
    }
}

impl Condition {
    /// Descrizione, per esempio «all of these rules: is linked to Python;
    /// contains the words “vettori”». `topic_name` dà il nome con cui mostrare
    /// un argomento a partire dal suo identificativo.
    pub fn describe(&self, topic_name: impl Fn(&str) -> String) -> String {
        let rules: Vec<String> = self
            .rules
            .iter()
            .filter(|r| r.test.is_complete())
            .map(|r| {
                let (yes, no) = match &r.test {
                    Test::Linked { topic, kind } => {
                        let topic = if topic.is_empty() { "any page".to_string() } else { topic_name(topic) };
                        let kind = if kind.trim().is_empty() { String::new() } else { format!(" with type “{}”", kind.trim()) };
                        (format!("is linked to {topic}{kind}"), format!("is not linked to {topic}{kind}"))
                    }
                    Test::Text { words } => {
                        let words = words.trim();
                        (format!("contains the words “{words}”"), format!("does not contain the words “{words}”"))
                    }
                };
                if r.not { no } else { yes }
            })
            .collect();
        match (rules.len(), self.mode) {
            (0, _) => "no complete rule".to_string(),
            (1, _) => rules[0].clone(),
            (_, Mode::All) => format!("all of these rules: {}", rules.join("; ")),
            (_, Mode::Any) => format!("at least one of these rules: {}", rules.join("; ")),
        }
    }
}

/// Espressione FTS5 che trova i blocchi contenenti tutte le parole del testo,
/// anche come inizio di parole più lunghe; `None` se il testo non ha parole.
fn fts_query(text: &str) -> Option<String> {
    let terms: Vec<String> = text
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(|w| format!("\"{w}\"*"))
        .collect();
    if terms.is_empty() { None } else { Some(terms.join(" ")) }
}

/// Forma in cui erano salvati i tag fino alla versione 11 dello schema: senza
/// «#» iniziale e spazi ai lati, in minuscolo, con i trattini al posto degli
/// spazi interni. Restituisce `None` se non resta niente. Serve solo alla
/// migrazione che trasforma i tag in collegamenti.
fn normalize_tag(tag: &str) -> Option<String> {
    let tag = tag.trim().trim_start_matches('#').trim().to_lowercase();
    let tag = tag.split_whitespace().collect::<Vec<_>>().join("-");
    if tag.is_empty() { None } else { Some(tag) }
}

/// Collegamento da un blocco a un argomento (un altro blocco). Contiene la
/// prospettiva del blocco per quell'argomento.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Link {
    pub id: Id,
    pub block_id: Id,
    pub topic_id: Id,
    /// Testo aggiuntivo che il blocco mostra nella prospettiva dell'argomento.
    pub perspective: String,
    /// Posizione del blocco nella pagina dell'argomento.
    pub order: i64,
    /// Tipo del collegamento, per esempio «implementazione»; vuoto se non indicato.
    pub kind: String,
    /// Passaggio del testo principale evidenziato in questa prospettiva,
    /// copiato com'era quando è stato scelto; vuoto se non c'è. Se il testo
    /// principale non lo contiene più, l'evidenziazione è «da rivedere».
    pub highlight: String,
}

impl Link {
    /// Vero se il passaggio evidenziato non si trova più nel testo principale del blocco.
    pub fn highlight_needs_review(&self, block: &Block) -> bool {
        !self.highlight.is_empty() && !doc_to_text(&block.content).contains(&self.highlight)
    }
}

/// Tipo di collegamento tolto con [`delete_kind`](Store::delete_kind): il
/// nome, la posizione nell'elenco e i collegamenti che lo avevano.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedKind {
    pub name: String,
    pub position: i64,
    pub links: Vec<Id>,
}

/// Rinomina i tipi di collegamento (coppie vecchio-nuovo) nei collegamenti,
/// nell'elenco dei tipi e nelle regole delle pagine dinamiche. Se il nome
/// nuovo è già nell'elenco, il vecchio si toglie.
fn rename_kinds(conn: &Connection, pairs: &[(&str, &str)]) -> Result<()> {
    for (old, new) in pairs {
        conn.execute("UPDATE links SET kind = ?2 WHERE kind = ?1", params![old, new])?;
        let has_new: bool = conn.query_row("SELECT EXISTS (SELECT 1 FROM link_kinds WHERE name = ?1)", [new], |r| r.get(0))?;
        if has_new {
            conn.execute("DELETE FROM link_kinds WHERE name = ?1", [old])?;
        } else {
            conn.execute("UPDATE link_kinds SET name = ?2 WHERE name = ?1", params![old, new])?;
        }
    }
    let conditions: Vec<(String, String)> = {
        let mut stmt = conn.prepare("SELECT id, condition FROM blocks WHERE condition <> ''")?;
        stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?
    };
    for (id, text) in conditions {
        let mut condition: Condition = serde_json::from_str(&text)?;
        let mut changed = false;
        for rule in &mut condition.rules {
            if let Test::Linked { kind, .. } = &mut rule.test
                && let Some((_, new)) = pairs.iter().find(|(old, _)| old == kind)
            {
                *kind = new.to_string();
                changed = true;
            }
        }
        if changed {
            conn.execute("UPDATE blocks SET condition = ?1 WHERE id = ?2", params![serde_json::to_string(&condition)?, id])?;
        }
    }
    Ok(())
}

/// Blocco eliminato con [`delete_block`](Store::delete_block), con quello che
/// serve per ripristinarlo: il blocco e i collegamenti in cui
/// compariva, sia come blocco sia come argomento.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedBlock {
    pub block: Block,
    pub links: Vec<Link>,
}

/// Tutti i dati, nella stessa forma usata dall'interfaccia.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct Data {
    pub blocks: BTreeMap<Id, Block>,
    pub links: BTreeMap<Id, Link>,
    /// Tipi di collegamento disponibili, nell'ordine in cui mostrarli.
    pub kinds: Vec<String>,
    /// Per ogni pagina dinamica, i blocchi che soddisfano la sua condizione,
    /// nell'ordine di [`Store::matching_blocks`]. Serve all'esportazione e non
    /// viene inviato all'interfaccia, che chiede i blocchi quando le servono.
    #[serde(skip)]
    pub dynamic: BTreeMap<Id, Vec<Id>>,
}

/// Collegamenti di un argomento (una pagina o un gruppo), nel loro ordine.
pub fn links_of_topic<'a>(data: &'a Data, topic_id: &str) -> Vec<&'a Link> {
    let mut links: Vec<&Link> =
        data.links.values().filter(|l| l.topic_id == topic_id && data.blocks.contains_key(&l.block_id)).collect();
    links.sort_by(|a, b| a.order.cmp(&b.order).then(a.id.cmp(&b.id)));
    links
}

/// Collegamenti dei blocchi che si vedono nella pagina di un argomento, in
/// ordine: tutti tranne quelli dei blocchi che si vedono già dentro un gruppo
/// della stessa pagina. Un blocco entrato in un gruppo resta infatti
/// collegato anche alla pagina del gruppo (vedi `Store::link_group_contents`),
/// ma lì si vede solo dentro il gruppo. Come `visibleLinksOfTopic` in TypeScript.
pub fn visible_links<'a>(data: &'a Data, topic_id: &str) -> Vec<&'a Link> {
    let links = links_of_topic(data, topic_id);
    let is_group = |id: &str| data.blocks.get(id).is_some_and(|b| b.is_group);
    let mut inside: HashSet<&str> = HashSet::new();
    for link in &links {
        let root = link.block_id.as_str();
        if inside.contains(root) || !is_group(root) {
            continue;
        }
        let mut seen: HashSet<&str> = HashSet::from([root]);
        let mut queue = vec![root];
        while let Some(group) = queue.pop() {
            for child in links_of_topic(data, group) {
                let id = child.block_id.as_str();
                // Un gruppo che si contiene (con collegamenti fatti a mano) non nasconde sé stesso.
                if id == root || id == topic_id {
                    continue;
                }
                inside.insert(id);
                if is_group(id) && seen.insert(id) {
                    queue.push(id);
                }
            }
        }
    }
    links.into_iter().filter(|l| !inside.contains(l.block_id.as_str())).collect()
}

/// Risultato di una ricerca: il blocco e un estratto del testo trovato, con
/// le parole cercate tra [`MARK_START`] e [`MARK_END`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SearchHit {
    pub block: Block,
    pub snippet: String,
}

pub const MARK_START: char = '\u{E000}';
pub const MARK_END: char = '\u{E001}';

/// Tipi di collegamento proposti in un database nuovo. L'utente può aggiungerne altri.
pub const DEFAULT_KINDS: [&str; 4] = ["implementation", "foundation", "example", "part of"];

/// Tipi iniziali dei database creati prima del 9 dicembre 2026, con il nome
/// che hanno dalla versione 9 dello schema: in inglese e generali, uguali per
/// tutti («fondamento matematico» diventa «foundation»).
const RENAMED_KINDS: [(&str, &str); 5] = [
    ("implementazione", "implementation"),
    ("fondamento matematico", "foundation"),
    ("mathematical foundation", "foundation"),
    ("esempio", "example"),
    ("parte di", "part of"),
];

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("file system error: {0}")]
    Io(#[from] std::io::Error),
    #[error("block not found: {0}")]
    BlockNotFound(Id),
    #[error("the block already exists: {0}")]
    BlockExists(Id),
    #[error("link not found: {0}")]
    LinkNotFound(Id),
    #[error("a block cannot be linked to itself")]
    SelfLink,
    #[error("the title is empty")]
    EmptyTitle,
    #[error("“{block}” is not linked to “{topic}”")]
    NotLinked { block: String, topic: String },
    #[error("“{block}” is already linked to “{topic}”")]
    AlreadyLinked { block: String, topic: String },
    #[error("a group cannot be put inside itself or inside one of the groups it contains")]
    GroupCycle,
    #[error("a group always shows its title")]
    GroupWithoutTitle,
    #[error("a block must show its title or its text")]
    NothingToShow,
    #[error("the main text of the block does not contain “{0}”")]
    HighlightNotInText(String),
    #[error("the link type is empty")]
    EmptyKind,
    #[error("link type not found: “{0}”")]
    KindNotFound(String),
    #[error("unknown font: “{0}” (the choices are “serif”, “mono” and the default one)")]
    UnknownFont(String),
    #[error("invalid icon: “{0}” (it must be an emoji or a file of the “files” folder)")]
    InvalidIcon(String),
    #[error("invalid cover: “{0}” (it must be a file of the “files” folder or a gradient from “gradient:1” to “gradient:8”)")]
    InvalidCover(String),
    #[error("there are {count} blocks with the title “{reference}”: use the id")]
    Ambiguous { reference: String, count: usize },
    #[error("user data folder not found")]
    NoDataDir,
    #[error("cannot read the folder “{dir}”: {reason}")]
    ImportDir { dir: String, reason: String },
}

pub type Result<T> = std::result::Result<T, Error>;

/// Percorso del database. La variabile d'ambiente `MDNOTES_DB` lo sostituisce
/// (serve ai test e a chi vuole tenere le note altrove).
pub fn default_db_path() -> Result<PathBuf> {
    if let Some(path) = std::env::var_os("MDNOTES_DB") {
        return Ok(PathBuf::from(path));
    }
    Ok(dirs::data_dir()
        .ok_or(Error::NoDataDir)?
        .join("multidimensional-notes")
        .join("notes.db"))
}

/// Documento Tiptap con un paragrafo per ogni riga del testo.
pub fn text_to_doc(text: &str) -> Value {
    let paragraphs: Vec<Value> = text
        .replace("\r\n", "\n")
        .split('\n')
        .map(|line| {
            if line.is_empty() {
                json!({ "type": "paragraph" })
            } else {
                json!({ "type": "paragraph", "content": [{ "type": "text", "text": line }] })
            }
        })
        .collect();
    json!({ "type": "doc", "content": paragraphs })
}

/// Testo di un documento Tiptap con un a capo fra un elemento e l'altro (paragrafi, voci di
/// elenco, celle…) e al posto degli a capo dentro un paragrafo. A differenza di
/// [`doc_to_text`], le parole di due voci di elenco vicine restano separate: serve alla
/// ricerca e a mostrare il testo fuori dall'editor.
pub fn doc_to_plain_text(doc: &Value) -> String {
    if let Some(text) = doc.get("text").and_then(Value::as_str) {
        return text.to_string();
    }
    if let Some(text) = attribute_text(doc) {
        return text.to_string();
    }
    let kind = doc.get("type").and_then(Value::as_str).unwrap_or("");
    if kind == "hardBreak" {
        return "\n".to_string();
    }
    let children = doc.get("content").and_then(Value::as_array);
    let parts: Vec<String> = children.into_iter().flatten().map(doc_to_plain_text).collect();
    // Dentro un paragrafo, un titolo o un blocco di codice i pezzi di testo sono attaccati.
    let separator = if matches!(kind, "paragraph" | "heading" | "codeBlock") { "" } else { "\n" };
    parts.join(separator)
}

/// Identificativi dei blocchi a cui rimandano i riferimenti del documento,
/// cioè i pezzi di testo con il segno `reference` (passo dei riferimenti, 9
/// dicembre 2026), senza ripetizioni e in ordine.
pub fn references_in(doc: &Value) -> BTreeSet<Id> {
    let mut found = BTreeSet::new();
    collect_references(doc, &mut found);
    found
}

fn collect_references(node: &Value, found: &mut BTreeSet<Id>) {
    for mark in node.get("marks").and_then(Value::as_array).into_iter().flatten() {
        if mark.get("type").and_then(Value::as_str) == Some("reference")
            && let Some(id) = mark.pointer("/attrs/id").and_then(Value::as_str)
            && !id.is_empty()
        {
            found.insert(id.to_string());
        }
    }
    for child in node.get("content").and_then(Value::as_array).into_iter().flatten() {
        collect_references(child, found);
    }
}

/// Testo semplice di un documento Tiptap: un paragrafo per riga.
pub fn doc_to_text(doc: &Value) -> String {
    if let Some(text) = doc.get("text").and_then(Value::as_str) {
        return text.to_string();
    }
    if let Some(text) = attribute_text(doc) {
        return text.to_string();
    }
    let children = doc.get("content").and_then(Value::as_array);
    let parts: Vec<String> = children.into_iter().flatten().map(doc_to_text).collect();
    let separator = if doc.get("type").and_then(Value::as_str) == Some("doc") { "\n" } else { "" };
    parts.join(separator)
}

/// Testo che un nodo tiene in un attributo: il LaTeX di una formula (passo
/// 4.5) o la didascalia di un'immagine (13 dicembre 2026). Così la ricerca
/// trova anche le formule e le didascalie.
fn attribute_text(node: &Value) -> Option<&str> {
    let attribute = match node.get("type").and_then(Value::as_str) {
        Some("inlineMath" | "blockMath") => "/attrs/latex",
        Some("image") => "/attrs/caption",
        _ => return None,
    };
    node.pointer(attribute).and_then(Value::as_str)
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn new_id() -> Id {
    uuid::Uuid::new_v4().to_string()
}

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS blocks (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL DEFAULT '',
    content     TEXT NOT NULL,
    pinned      INTEGER NOT NULL DEFAULT 0,
    created_at  INTEGER NOT NULL,
    updated_at  INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS links (
    id          TEXT PRIMARY KEY,
    block_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    topic_id    TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
    perspective TEXT NOT NULL DEFAULT '',
    ord         INTEGER NOT NULL,
    UNIQUE (block_id, topic_id),
    CHECK (block_id <> topic_id)
);
CREATE INDEX IF NOT EXISTS links_by_topic ON links(topic_id, ord);
";

/// Versione 2: tipi di collegamento e indice per la ricerca.
const MIGRATION_V2: &str = "
ALTER TABLE links ADD COLUMN kind TEXT NOT NULL DEFAULT '';
CREATE TABLE link_kinds (
    name TEXT PRIMARY KEY,
    ord  INTEGER NOT NULL
);
CREATE VIRTUAL TABLE search_index USING fts5(
    block_id UNINDEXED, title, body, perspectives,
    tokenize = 'unicode61 remove_diacritics 2'
);
";

const LINK_COLUMNS: &str = "id, block_id, topic_id, perspective, ord, kind, highlight";
const BLOCK_COLUMNS: &str = "id, title, content, pinned, created_at, updated_at, condition, font, icon, cover, \
                             title_doc, is_group, show_text, show_graph, show_title";

/// Accesso ai dati salvati in un database SQLite.
pub struct Store {
    conn: Connection,
}

impl Store {
    /// Apre il database, lo crea se non esiste e, se è vuoto, inserisce i
    /// dati di esempio.
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }
        Self::init(Connection::open(path)?)
    }

    /// Database in memoria, per i test.
    pub fn open_in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(conn: Connection) -> Result<Self> {
        // WAL permette all'app e agli strumenti a riga di comando di usare il
        // database nello stesso momento.
        conn.query_row("PRAGMA journal_mode = WAL", [], |_| Ok(()))?;
        conn.busy_timeout(std::time::Duration::from_secs(5))?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        conn.execute_batch(SCHEMA)?;
        let mut store = Store { conn };
        store.migrate()?;
        let count: i64 = store.conn.query_row("SELECT COUNT(*) FROM blocks", [], |r| r.get(0))?;
        if count == 0 {
            store.insert_demo()?;
        }
        Ok(store)
    }

    /// Porta lo schema del database all'ultima versione.
    fn migrate(&mut self) -> Result<()> {
        let version: i64 = self.conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
        if version < 2 {
            let tx = self.conn.transaction()?;
            tx.execute_batch(MIGRATION_V2)?;
            for (i, kind) in DEFAULT_KINDS.iter().enumerate() {
                tx.execute("INSERT INTO link_kinds (name, ord) VALUES (?1, ?2)", params![kind, i as i64])?;
            }
            tx.execute_batch("PRAGMA user_version = 2;")?;
            tx.commit()?;
        }
        if version < 3 {
            self.conn.execute_batch(
                "ALTER TABLE links ADD COLUMN highlight TEXT NOT NULL DEFAULT '';
                 PRAGMA user_version = 3;",
            )?;
        }
        if version < 4 {
            self.conn.execute_batch(
                "CREATE TABLE block_tags (
                     block_id TEXT NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
                     tag      TEXT NOT NULL,
                     PRIMARY KEY (block_id, tag)
                 );
                 CREATE INDEX block_tags_by_tag ON block_tags(tag);
                 PRAGMA user_version = 4;",
            )?;
        }
        if version < 5 {
            // Condizione delle pagine dinamiche, in JSON; vuota per gli altri blocchi.
            self.conn.execute_batch(
                "ALTER TABLE blocks ADD COLUMN condition TEXT NOT NULL DEFAULT '';
                 PRAGMA user_version = 5;",
            )?;
        }
        if version < 6 {
            // Carattere della pagina; vuoto per quello predefinito.
            self.conn.execute_batch(
                "ALTER TABLE blocks ADD COLUMN font TEXT NOT NULL DEFAULT '';
                 PRAGMA user_version = 6;",
            )?;
        }
        if version < 7 {
            // Icona e copertina della pagina (passo 4.7).
            self.conn.execute_batch(
                "ALTER TABLE blocks ADD COLUMN icon TEXT NOT NULL DEFAULT '';
                 ALTER TABLE blocks ADD COLUMN cover TEXT NOT NULL DEFAULT '';
                 PRAGMA user_version = 7;",
            )?;
        }
        if version < 8 {
            // Titoli formattati e gruppi di blocchi (9 dicembre 2026).
            self.conn.execute_batch(
                "ALTER TABLE blocks ADD COLUMN title_doc TEXT NOT NULL DEFAULT '';
                 ALTER TABLE blocks ADD COLUMN is_group INTEGER NOT NULL DEFAULT 0;
                 PRAGMA user_version = 8;",
            )?;
        }
        if version < 9 {
            // Tipi di collegamento iniziali in inglese e generali (9 dicembre 2026).
            let tx = self.conn.transaction()?;
            rename_kinds(&tx, &RENAMED_KINDS)?;
            tx.execute_batch("PRAGMA user_version = 9;")?;
            tx.commit()?;
        }
        if version < 10 {
            // Impostazioni della pagina «Has page text» e «Show page graph» (10 dicembre 2026).
            self.conn.execute_batch(
                "ALTER TABLE blocks ADD COLUMN show_text INTEGER NOT NULL DEFAULT 1;
                 ALTER TABLE blocks ADD COLUMN show_graph INTEGER NOT NULL DEFAULT 0;
                 PRAGMA user_version = 10;",
            )?;
        }
        // Versione 13: blocchi che mostrano solo il testo, senza titolo (12
        // dicembre 2026). La colonna si aggiunge prima delle versioni 11 e 12,
        // che leggono i blocchi con tutte le colonne.
        if version < 13 && !self.has_column("blocks", "show_title")? {
            self.conn.execute_batch("ALTER TABLE blocks ADD COLUMN show_title INTEGER NOT NULL DEFAULT 1;")?;
        }
        if version < 11 {
            // I blocchi dei gruppi si collegano anche alle pagine dei gruppi (11 dicembre 2026).
            let groups: Vec<String> = {
                let mut stmt = self.conn.prepare("SELECT id FROM blocks WHERE is_group = 1")?;
                stmt.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?
            };
            self.atomically(|s| {
                for group in &groups {
                    s.link_group_contents(group)?;
                }
                s.conn.execute_batch("PRAGMA user_version = 11;")?;
                Ok(())
            })?;
        }
        if version < 12 {
            // I tag diventano collegamenti a pagine con lo stesso nome (11 dicembre 2026).
            self.atomically(|s| {
                s.tags_to_links()?;
                s.conn.execute_batch("DROP TABLE IF EXISTS block_tags; PRAGMA user_version = 12;")?;
                Ok(())
            })?;
        }
        if version < 13 {
            self.conn.execute_batch("PRAGMA user_version = 13;")?;
        }
        // L'indice si costruisce quando lo schema è completo. Dalla versione 6 il
        // testo indicizzato separa gli elementi con un a capo: l'indice va rifatto.
        if version < 6 {
            self.rebuild_index()?;
        }
        Ok(())
    }

    /// Vero se la tabella ha la colonna.
    fn has_column(&self, table: &str, column: &str) -> Result<bool> {
        let mut stmt = self.conn.prepare(&format!("PRAGMA table_info({table})"))?;
        let names = stmt.query_map([], |r| r.get::<_, String>(1))?.collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(names.iter().any(|n| n == column))
    }

    // ---- Lettura -------------------------------------------------------

    pub fn load(&self) -> Result<Data> {
        let mut data = Data::default();
        for block in self.query_blocks(&format!("SELECT {BLOCK_COLUMNS} FROM blocks"), [])? {
            data.blocks.insert(block.id.clone(), block);
        }
        for link in self.query_links(&format!("SELECT {LINK_COLUMNS} FROM links"), [])? {
            data.links.insert(link.id.clone(), link);
        }
        data.kinds = self.kinds()?;
        for block in data.blocks.values() {
            if let Some(condition) = &block.condition {
                data.dynamic.insert(block.id.clone(), self.matching_blocks(condition, &block.id)?);
            }
        }
        Ok(data)
    }

    pub fn block(&self, id: &str) -> Result<Block> {
        self.query_blocks(&format!("SELECT {BLOCK_COLUMNS} FROM blocks WHERE id = ?1"), [id])?
            .pop()
            .ok_or_else(|| Error::BlockNotFound(id.to_string()))
    }

    pub fn link_by_id(&self, id: &str) -> Result<Link> {
        self.query_links(&format!("SELECT {LINK_COLUMNS} FROM links WHERE id = ?1"), [id])?
            .pop()
            .ok_or_else(|| Error::LinkNotFound(id.to_string()))
    }

    /// Collegamenti dei blocchi contenuti nella pagina di un argomento, in ordine.
    pub fn links_of_topic(&self, topic_id: &str) -> Result<Vec<Link>> {
        self.query_links(
            &format!("SELECT {LINK_COLUMNS} FROM links WHERE topic_id = ?1 ORDER BY ord, id"),
            [topic_id],
        )
    }

    /// Collegamenti di un blocco verso gli argomenti, in ordine di titolo dell'argomento.
    pub fn links_of_block(&self, block_id: &str) -> Result<Vec<Link>> {
        self.query_links(
            "SELECT l.id, l.block_id, l.topic_id, l.perspective, l.ord, l.kind, l.highlight
             FROM links l JOIN blocks t ON t.id = l.topic_id
             WHERE l.block_id = ?1 ORDER BY t.title, l.id",
            [block_id],
        )
    }

    /// Trova un blocco dal suo identificativo o dal suo titolo (senza
    /// distinguere maiuscole e minuscole).
    pub fn resolve(&self, reference: &str) -> Result<Block> {
        if let Ok(block) = self.block(reference) {
            return Ok(block);
        }
        let mut found = self.query_blocks(
            &format!("SELECT {BLOCK_COLUMNS} FROM blocks WHERE title <> '' AND lower(title) = lower(?1)"),
            [reference.trim()],
        )?;
        match found.len() {
            0 => Err(Error::BlockNotFound(reference.to_string())),
            1 => Ok(found.remove(0)),
            count => Err(Error::Ambiguous { reference: reference.to_string(), count }),
        }
    }

    /// Collegamento tra un blocco e un argomento.
    pub fn link_between(&self, block_id: &str, topic_id: &str) -> Result<Link> {
        self.query_links(
            &format!("SELECT {LINK_COLUMNS} FROM links WHERE block_id = ?1 AND topic_id = ?2"),
            [block_id, topic_id],
        )?
        .pop()
        .ok_or_else(|| Error::NotLinked { block: block_id.to_string(), topic: topic_id.to_string() })
    }

    /// Cerca le parole indicate nei titoli, nei testi principali e nelle
    /// prospettive, usando l'indice del database. Ogni parola può essere
    /// l'inizio di una parola del testo; maiuscole e accenti sono
    /// indifferenti. I risultati più pertinenti vengono prima.
    pub fn search(&self, query: &str) -> Result<Vec<SearchHit>> {
        let Some(terms) = fts_query(query) else {
            return Ok(Vec::new());
        };
        let sql = format!(
            "SELECT block_id, snippet(search_index, -1, '{MARK_START}', '{MARK_END}', '…', 16)
             FROM search_index WHERE search_index MATCH ?1 ORDER BY rank LIMIT 50"
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows: Vec<(String, String)> =
            stmt.query_map([terms], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?;
        let mut hits = Vec::new();
        for (id, snippet) in rows {
            if let Ok(block) = self.block(&id) {
                hits.push(SearchHit { block, snippet });
            }
        }
        Ok(hits)
    }

    /// Tipi di collegamento disponibili, in ordine.
    pub fn kinds(&self) -> Result<Vec<String>> {
        let mut stmt = self.conn.prepare("SELECT name FROM link_kinds ORDER BY ord, name")?;
        let kinds = stmt.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(kinds)
    }

    /// Blocchi che citano il blocco indicato con un riferimento nel titolo o
    /// nel testo principale (vedi [`references_in`]), in ordine di titolo. I
    /// riferimenti nei titoli ci sono dal 14 dicembre 2026.
    pub fn mentions_of(&self, id: &str) -> Result<Vec<Block>> {
        let mut found: Vec<Block> = self
            .query_blocks(
                &format!("SELECT {BLOCK_COLUMNS} FROM blocks WHERE content LIKE ?1 OR title_doc LIKE ?1"),
                [format!("%{id}%")],
            )?
            .into_iter()
            .filter(|b| {
                b.id != id
                    && (references_in(&b.content).contains(id)
                        || b.title_doc.as_ref().is_some_and(|doc| references_in(doc).contains(id)))
            })
            .collect();
        found.sort_by(|a, b| a.title.to_lowercase().cmp(&b.title.to_lowercase()).then(a.id.cmp(&b.id)));
        Ok(found)
    }

    /// Blocchi che soddisfano la condizione, tranne il blocco `exclude` (di
    /// solito la pagina dinamica stessa), in ordine di titolo o, per i
    /// blocchi senza titolo, di testo. Le regole incomplete non contano; se
    /// non resta nessuna regola, il risultato è vuoto.
    pub fn matching_blocks(&self, condition: &Condition, exclude: &str) -> Result<Vec<Id>> {
        let everything = self.ids("SELECT id FROM blocks WHERE id <> ?1", [exclude])?;
        let mut result: Option<BTreeSet<Id>> = None;
        for rule in condition.rules.iter().filter(|r| r.test.is_complete()) {
            let found = self.rule_matches(&rule.test)?;
            // Una regola negata trova tutti i blocchi che la regola senza «non» non trova.
            let found: BTreeSet<Id> = if rule.not {
                everything.difference(&found).cloned().collect()
            } else {
                everything.intersection(&found).cloned().collect()
            };
            result = Some(match (result, condition.mode) {
                (None, _) => found,
                (Some(r), Mode::All) => r.intersection(&found).cloned().collect(),
                (Some(r), Mode::Any) => r.union(&found).cloned().collect(),
            });
        }
        let mut blocks = Vec::new();
        for id in result.unwrap_or_default() {
            let block = self.block(&id)?;
            let title = block.title.trim();
            let key = if title.is_empty() { doc_to_text(&block.content).trim().to_lowercase() } else { title.to_lowercase() };
            blocks.push((key, id));
        }
        blocks.sort();
        Ok(blocks.into_iter().map(|(_, id)| id).collect())
    }

    /// Blocchi mostrati dalla pagina dinamica `page_id` (vuoto per una pagina normale).
    pub fn dynamic_blocks(&self, page_id: &str) -> Result<Vec<Id>> {
        match self.block(page_id)?.condition {
            Some(condition) => self.matching_blocks(&condition, page_id),
            None => Ok(Vec::new()),
        }
    }

    /// Blocchi che soddisfano una regola completa, senza tener conto di `not`.
    fn rule_matches(&self, test: &Test) -> Result<BTreeSet<Id>> {
        match test {
            Test::Linked { topic, kind } => self.ids(
                "SELECT block_id FROM links WHERE (?1 = '' OR topic_id = ?1) AND (?2 = '' OR kind = ?2)",
                params![topic, kind.trim()],
            ),
            Test::Text { words } => {
                self.ids("SELECT block_id FROM search_index WHERE search_index MATCH ?1", [fts_query(words).unwrap_or_default()])
            }
        }
    }

    /// Identificativi restituiti da una query con una sola colonna.
    fn ids<P: rusqlite::Params>(&self, sql: &str, params: P) -> Result<BTreeSet<Id>> {
        let mut stmt = self.conn.prepare(sql)?;
        let ids = stmt.query_map(params, |r| r.get(0))?.collect::<rusqlite::Result<_>>()?;
        Ok(ids)
    }

    /// Numero che cambia quando un altro programma modifica il database.
    /// Le modifiche fatte da questo stesso `Store` non lo cambiano.
    pub fn data_version(&self) -> Result<i64> {
        Ok(self.conn.query_row("PRAGMA data_version", [], |r| r.get(0))?)
    }

    fn query_blocks<P: rusqlite::Params>(&self, sql: &str, params: P) -> Result<Vec<Block>> {
        let mut stmt = self.conn.prepare(sql)?;
        let rows = stmt.query_map(params, |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, bool>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
                r.get::<_, String>(8)?,
                r.get::<_, String>(9)?,
                r.get::<_, String>(10)?,
                r.get::<_, bool>(11)?,
                r.get::<_, bool>(12)?,
                r.get::<_, bool>(13)?,
                r.get::<_, bool>(14)?,
            ))
        })?;
        let mut blocks = Vec::new();
        for row in rows {
            let (
                id,
                title,
                content,
                pinned,
                created_at,
                updated_at,
                condition,
                font,
                icon,
                cover,
                title_doc,
                is_group,
                show_text,
                show_graph,
                show_title,
            ) = row?;
            blocks.push(Block {
                id,
                title,
                content: serde_json::from_str(&content)?,
                pinned,
                created_at,
                updated_at,
                condition: if condition.is_empty() { None } else { Some(serde_json::from_str(&condition)?) },
                font,
                icon,
                cover,
                title_doc: if title_doc.is_empty() { None } else { Some(serde_json::from_str(&title_doc)?) },
                is_group,
                show_text,
                show_graph,
                show_title,
            });
        }
        Ok(blocks)
    }

    fn query_links<P: rusqlite::Params>(&self, sql: &str, params: P) -> Result<Vec<Link>> {
        let mut stmt = self.conn.prepare(sql)?;
        let rows = stmt.query_map(params, |r| {
            Ok(Link {
                id: r.get(0)?,
                block_id: r.get(1)?,
                topic_id: r.get(2)?,
                perspective: r.get(3)?,
                order: r.get(4)?,
                kind: r.get(5)?,
                highlight: r.get(6)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    fn require_block(&self, id: &str) -> Result<()> {
        let found: Option<i64> =
            self.conn.query_row("SELECT 1 FROM blocks WHERE id = ?1", [id], |r| r.get(0)).optional()?;
        found.map(|_| ()).ok_or_else(|| Error::BlockNotFound(id.to_string()))
    }

    // ---- Blocchi -------------------------------------------------------

    pub fn create_block(&self, title: &str, content: Option<Value>, pinned: bool) -> Result<Id> {
        let id = new_id();
        let content = content.unwrap_or_else(|| text_to_doc(""));
        let t = now();
        self.conn.execute(
            "INSERT INTO blocks (id, title, content, pinned, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
            params![id, title, serde_json::to_string(&content)?, pinned, t],
        )?;
        self.reindex_block(&id)?;
        Ok(id)
    }

    /// Crea un blocco vuoto collegato in fondo alla pagina dell'argomento.
    pub fn create_block_in(&mut self, topic_id: &str) -> Result<Id> {
        self.require_block(topic_id)?;
        let id = self.create_block("", None, false)?;
        self.link(&id, topic_id, "")?;
        Ok(id)
    }

    fn update_block(&self, id: &str, column: &str, value: &dyn rusqlite::ToSql) -> Result<()> {
        let sql = format!("UPDATE blocks SET {column} = ?1, updated_at = ?2 WHERE id = ?3");
        let changed = self.conn.execute(&sql, params![value, now(), id])?;
        if changed == 0 {
            return Err(Error::BlockNotFound(id.to_string()));
        }
        Ok(())
    }

    pub fn set_content(&self, id: &str, content: &Value) -> Result<()> {
        self.update_block(id, "content", &serde_json::to_string(content)?)?;
        self.reindex_block(id)
    }

    /// Cambia il testo del titolo. Un titolo formattato mantiene il tipo di
    /// elemento (paragrafo o titolo con il suo livello) ma perde i segni come
    /// grassetto e colori.
    pub fn set_title(&self, id: &str, title: &str) -> Result<()> {
        let block = self.block(id)?;
        if let Some(old) = &block.title_doc {
            let doc = title_doc_with_text(Some(old), title);
            self.update_block(id, "title_doc", &serde_json::to_string(&doc)?)?;
        }
        self.update_block(id, "title", &title)?;
        self.reindex_block(id)
    }

    /// Cambia il titolo con la sua formattazione (vedi [`Block::title_doc`]);
    /// il testo semplice del titolo si ricava dal documento.
    pub fn set_title_doc(&self, id: &str, doc: &Value) -> Result<()> {
        self.update_block(id, "title_doc", &serde_json::to_string(doc)?)?;
        self.update_block(id, "title", &title_text(doc))?;
        self.reindex_block(id)
    }

    /// Rende il blocco un gruppo (vedi [`Block::is_group`]) o lo fa tornare un
    /// blocco normale. I blocchi collegati a lui restano collegati; quando
    /// diventa un gruppo, si collegano anche agli argomenti in cui il gruppo
    /// si vede (vedi [`link_group_contents`](Store::link_group_contents)).
    pub fn set_group(&self, id: &str, is_group: bool) -> Result<()> {
        self.atomically(|s| {
            s.update_block(id, "is_group", &is_group)?;
            if !is_group {
                return Ok(());
            }
            // Un gruppo mostra sempre il titolo, con cui si comprime.
            s.update_block(id, "show_title", &true)?;
            s.link_group_contents(id)
        })
    }

    pub fn set_pinned(&self, id: &str, pinned: bool) -> Result<()> {
        self.update_block(id, "pinned", &pinned)
    }

    /// Mostra o nasconde il testo principale della pagina; il testo resta
    /// salvato. Un blocco che non mostra il titolo deve mostrare il testo.
    pub fn set_show_text(&self, id: &str, show: bool) -> Result<()> {
        if !show && !self.block(id)?.show_title {
            return Err(Error::NothingToShow);
        }
        self.update_block(id, "show_text", &show)
    }

    /// Mostra o nasconde il titolo del blocco nelle pagine in cui compare
    /// (vedi [`Block::show_title`]); il titolo resta salvato. Un gruppo mostra
    /// sempre il titolo, e un blocco che non mostra il testo deve mostrare il
    /// titolo.
    pub fn set_show_title(&self, id: &str, show: bool) -> Result<()> {
        let block = self.block(id)?;
        if !show && block.is_group {
            return Err(Error::GroupWithoutTitle);
        }
        if !show && !block.show_text {
            return Err(Error::NothingToShow);
        }
        self.update_block(id, "show_title", &show)
    }

    /// Mostra o nasconde il grafo della pagina.
    pub fn set_show_graph(&self, id: &str, show: bool) -> Result<()> {
        self.update_block(id, "show_graph", &show)
    }

    /// Sceglie il carattere della pagina: uno di [`FONTS`], oppure vuoto per quello predefinito.
    pub fn set_font(&self, id: &str, font: &str) -> Result<()> {
        let font = font.trim();
        if !font.is_empty() && !FONTS.contains(&font) {
            return Err(Error::UnknownFont(font.to_string()));
        }
        self.update_block(id, "font", &font)
    }

    /// Sceglie l'icona della pagina: un'emoji, un'immagine della cartella dei
    /// file (`files/<nome>`, dal 14 dicembre 2026, come in Notion), oppure
    /// vuoto per toglierla.
    pub fn set_icon(&self, id: &str, icon: &str) -> Result<()> {
        let icon = icon.trim();
        let emoji = icon.chars().count() <= MAX_ICON_CHARS && !icon.chars().any(|c| c.is_ascii_alphanumeric() || c.is_control());
        if !emoji && files::name_of(icon).is_none() {
            return Err(Error::InvalidIcon(icon.to_string()));
        }
        self.update_block(id, "icon", &icon)
    }

    /// Sceglie la copertina della pagina: un file della cartella dei file
    /// (`files/<nome>`), una sfumatura (`gradient:1` … `gradient:8`), oppure
    /// vuoto per toglierla.
    pub fn set_cover(&self, id: &str, cover: &str) -> Result<()> {
        let cover = cover.trim();
        let gradient = cover.strip_prefix("gradient:").and_then(|n| n.parse::<u32>().ok()).is_some_and(|n| (1..=GRADIENTS).contains(&n));
        if !cover.is_empty() && !gradient && files::name_of(cover).is_none() {
            return Err(Error::InvalidCover(cover.to_string()));
        }
        self.update_block(id, "cover", &cover)
    }

    /// Rende il blocco una pagina dinamica con la condizione indicata;
    /// `None` lo fa tornare una pagina normale. I blocchi collegati a mano
    /// alla pagina restano collegati.
    pub fn set_condition(&self, id: &str, condition: Option<&Condition>) -> Result<()> {
        let text = match condition {
            Some(c) => serde_json::to_string(c)?,
            None => String::new(),
        };
        self.update_block(id, "condition", &text)
    }

    /// Elimina un blocco e tutti i collegamenti in cui compare. Restituisce
    /// quello che serve per ripristinarlo con [`restore_block`](Store::restore_block).
    pub fn delete_block(&self, id: &str) -> Result<DeletedBlock> {
        let block = self.block(id)?;
        let links =
            self.query_links(&format!("SELECT {LINK_COLUMNS} FROM links WHERE block_id = ?1 OR topic_id = ?1"), [id])?;
        self.conn.execute("DELETE FROM blocks WHERE id = ?1", [id])?;
        self.conn.execute("DELETE FROM search_index WHERE block_id = ?1", [id])?;
        // I blocchi collegati a questo perdono la prospettiva: il loro indice va aggiornato.
        for link in links.iter().filter(|l| l.topic_id == id) {
            self.reindex_block(&link.block_id)?;
        }
        Ok(DeletedBlock { block, links })
    }

    /// Ripristina un blocco eliminato con [`delete_block`](Store::delete_block):
    /// il blocco con gli stessi dati e i collegamenti di cui
    /// esistono ancora entrambi i blocchi, nella stessa posizione.
    pub fn restore_block(&mut self, deleted: &DeletedBlock) -> Result<()> {
        // Un punto di salvataggio: se qualcosa non riesce, non resta un ripristino a metà.
        self.conn.execute_batch("SAVEPOINT restore_block")?;
        let result = self.insert_deleted(deleted);
        self.conn.execute_batch(if result.is_ok() {
            "RELEASE restore_block"
        } else {
            "ROLLBACK TO restore_block; RELEASE restore_block"
        })?;
        result
    }

    fn insert_deleted(&self, deleted: &DeletedBlock) -> Result<()> {
        let b = &deleted.block;
        if self.require_block(&b.id).is_ok() {
            return Err(Error::BlockExists(b.id.clone()));
        }
        let condition = match &b.condition {
            Some(c) => serde_json::to_string(c)?,
            None => String::new(),
        };
        let title_doc = match &b.title_doc {
            Some(doc) => serde_json::to_string(doc)?,
            None => String::new(),
        };
        self.conn.execute(
            &format!(
                "INSERT INTO blocks ({BLOCK_COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)"
            ),
            params![
                b.id,
                b.title,
                serde_json::to_string(&b.content)?,
                b.pinned,
                b.created_at,
                b.updated_at,
                condition,
                b.font,
                b.icon,
                b.cover,
                title_doc,
                b.is_group,
                b.show_text,
                b.show_graph,
                b.show_title
            ],
        )?;
        for link in &deleted.links {
            self.restore_link(link)?;
        }
        self.reindex_block(&b.id)
    }

    // ---- Collegamenti --------------------------------------------------

    /// Collega un blocco a un argomento, in fondo alla pagina dell'argomento.
    /// Restituisce `None` se il collegamento esiste già. Un blocco che entra
    /// in un gruppo si collega anche agli argomenti in cui il gruppo si vede,
    /// e i blocchi di un gruppo collegato a un argomento si collegano anche
    /// a quell'argomento (vedi [`link_group_contents`](Store::link_group_contents)).
    pub fn link(&mut self, block_id: &str, topic_id: &str, perspective: &str) -> Result<Option<Id>> {
        self.atomically(|s| {
            let id = s.insert_link(block_id, topic_id, perspective)?;
            if s.block(topic_id)?.is_group {
                s.link_group_contents(topic_id)?;
            } else if s.block(block_id)?.is_group {
                s.link_group_contents(block_id)?;
            }
            Ok(id)
        })
    }

    /// Crea una pagina non fissata con il titolo indicato e vi collega il
    /// blocco, in fondo e con la prospettiva vuota; restituisce la pagina.
    /// È «Create block» della ricerca di «Add link», che funziona come
    /// l'aggiunta di un'etichetta (richiesta dell'utente del 14 dicembre 2026).
    pub fn link_to_new_page(&mut self, block_id: &str, title: &str) -> Result<Id> {
        let title = title.trim();
        if title.is_empty() {
            return Err(Error::EmptyTitle);
        }
        self.require_block(block_id)?;
        self.atomically(|s| {
            let page = s.create_block(title, None, false)?;
            s.insert_link(block_id, &page, "")?;
            if s.block(block_id)?.is_group {
                s.link_group_contents(block_id)?;
            }
            Ok(page)
        })
    }

    /// Collegamento semplice, in fondo alla pagina dell'argomento: `None` se esiste già.
    fn insert_link(&self, block_id: &str, topic_id: &str, perspective: &str) -> Result<Option<Id>> {
        if block_id == topic_id {
            return Err(Error::SelfLink);
        }
        self.require_block(block_id)?;
        self.require_block(topic_id)?;
        let exists: Option<String> = self
            .conn
            .query_row("SELECT id FROM links WHERE block_id = ?1 AND topic_id = ?2", [block_id, topic_id], |r| {
                r.get(0)
            })
            .optional()?;
        if exists.is_some() {
            return Ok(None);
        }
        let order: i64 =
            self.conn.query_row("SELECT COALESCE(MAX(ord) + 1, 0) FROM links WHERE topic_id = ?1", [topic_id], |r| {
                r.get(0)
            })?;
        let id = new_id();
        self.conn.execute(
            "INSERT INTO links (id, block_id, topic_id, perspective, ord) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, block_id, topic_id, perspective, order],
        )?;
        self.reindex_block(block_id)?;
        Ok(Some(id))
    }

    pub fn unlink(&self, link_id: &str) -> Result<()> {
        let link = self.link_by_id(link_id)?;
        self.conn.execute("DELETE FROM links WHERE id = ?1", [link_id])?;
        self.reindex_block(&link.block_id)
    }

    /// Ripristina un collegamento tolto con [`unlink`](Store::unlink), con lo
    /// stesso identificativo, la stessa posizione e la stessa prospettiva.
    /// Restituisce `false`, senza cambiare nulla, se uno dei due blocchi non
    /// esiste più o se i due blocchi sono già collegati.
    pub fn restore_link(&self, link: &Link) -> Result<bool> {
        if self.require_block(&link.block_id).is_err() || self.require_block(&link.topic_id).is_err() {
            return Ok(false);
        }
        let inserted = self.conn.execute(
            "INSERT OR IGNORE INTO links (id, block_id, topic_id, perspective, ord, kind, highlight)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![link.id, link.block_id, link.topic_id, link.perspective, link.order, link.kind, link.highlight],
        )?;
        if inserted == 0 {
            return Ok(false);
        }
        self.add_kind(&link.kind)?;
        self.reindex_block(&link.block_id)?;
        Ok(true)
    }

    pub fn set_perspective(&self, link_id: &str, perspective: &str) -> Result<()> {
        let link = self.link_by_id(link_id)?;
        self.conn.execute("UPDATE links SET perspective = ?1 WHERE id = ?2", params![perspective, link_id])?;
        self.reindex_block(&link.block_id)
    }

    /// Assegna un tipo al collegamento; un tipo nuovo viene aggiunto
    /// all'elenco dei tipi. Il tipo vuoto toglie il tipo.
    pub fn set_link_kind(&self, link_id: &str, kind: &str) -> Result<()> {
        let kind = kind.trim();
        if self.conn.execute("UPDATE links SET kind = ?1 WHERE id = ?2", params![kind, link_id])? == 0 {
            return Err(Error::LinkNotFound(link_id.to_string()));
        }
        if !kind.is_empty() {
            self.add_kind(kind)?;
        }
        Ok(())
    }

    /// Evidenzia, nella prospettiva del collegamento, un passaggio del testo
    /// principale del blocco. Il passaggio deve comparire nel testo; il
    /// testo vuoto toglie l'evidenziazione.
    pub fn set_highlight(&self, link_id: &str, highlight: &str) -> Result<()> {
        let link = self.link_by_id(link_id)?;
        if !highlight.is_empty() {
            let block = self.block(&link.block_id)?;
            if !doc_to_text(&block.content).contains(highlight) {
                return Err(Error::HighlightNotInText(highlight.to_string()));
            }
        }
        self.conn.execute("UPDATE links SET highlight = ?1 WHERE id = ?2", params![highlight, link_id])?;
        Ok(())
    }

    /// Rinomina un tipo di collegamento, nell'elenco, nei collegamenti e nelle
    /// regole delle pagine dinamiche. Se il nome nuovo è già un tipo, i due
    /// tipi diventano uno solo, nella posizione di quello che c'era già.
    pub fn rename_kind(&mut self, old: &str, new: &str) -> Result<()> {
        let (old, new) = (old.trim(), new.trim());
        if new.is_empty() {
            return Err(Error::EmptyKind);
        }
        if !self.kinds()?.iter().any(|k| k == old) {
            return Err(Error::KindNotFound(old.to_string()));
        }
        if old == new {
            return Ok(());
        }
        let tx = self.conn.transaction()?;
        rename_kinds(&tx, &[(old, new)])?;
        tx.commit()?;
        Ok(())
    }

    /// Toglie un tipo dall'elenco: i collegamenti che lo avevano restano senza
    /// tipo. Le regole delle pagine dinamiche che lo nominano restano com'erano
    /// (e non trovano più blocchi). Restituisce quello che serve per
    /// ripristinarlo con [`restore_kind`](Store::restore_kind).
    pub fn delete_kind(&mut self, name: &str) -> Result<DeletedKind> {
        let name = name.trim();
        let position: Option<i64> =
            self.conn.query_row("SELECT ord FROM link_kinds WHERE name = ?1", [name], |r| r.get(0)).optional()?;
        let position = position.ok_or_else(|| Error::KindNotFound(name.to_string()))?;
        let links: Vec<Id> = {
            let mut stmt = self.conn.prepare("SELECT id FROM links WHERE kind = ?1 ORDER BY id")?;
            stmt.query_map([name], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?
        };
        let tx = self.conn.transaction()?;
        tx.execute("UPDATE links SET kind = '' WHERE kind = ?1", [name])?;
        tx.execute("DELETE FROM link_kinds WHERE name = ?1", [name])?;
        tx.commit()?;
        Ok(DeletedKind { name: name.to_string(), position, links })
    }

    /// Ripristina un tipo tolto con [`delete_kind`](Store::delete_kind), nella
    /// stessa posizione dell'elenco, e lo rimette nei collegamenti che lo
    /// avevano e che nel frattempo sono rimasti senza tipo.
    pub fn restore_kind(&mut self, deleted: &DeletedKind) -> Result<()> {
        let tx = self.conn.transaction()?;
        let exists: bool =
            tx.query_row("SELECT EXISTS (SELECT 1 FROM link_kinds WHERE name = ?1)", [&deleted.name], |r| r.get(0))?;
        if !exists {
            tx.execute("UPDATE link_kinds SET ord = ord + 1 WHERE ord >= ?1", [deleted.position])?;
            tx.execute("INSERT INTO link_kinds (name, ord) VALUES (?1, ?2)", params![deleted.name, deleted.position])?;
        }
        for id in &deleted.links {
            tx.execute("UPDATE links SET kind = ?1 WHERE id = ?2 AND kind = ''", params![deleted.name, id])?;
        }
        tx.commit()?;
        Ok(())
    }

    /// Aggiunge un tipo in fondo all'elenco, se non c'è già.
    pub fn add_kind(&self, kind: &str) -> Result<()> {
        let kind = kind.trim();
        if kind.is_empty() {
            return Ok(());
        }
        self.conn.execute(
            "INSERT OR IGNORE INTO link_kinds (name, ord) SELECT ?1, COALESCE(MAX(ord) + 1, 0) FROM link_kinds",
            [kind],
        )?;
        Ok(())
    }

    /// Sposta un blocco di una posizione nella pagina dell'argomento
    /// (`-1` verso l'alto, `1` verso il basso). Ai bordi non cambia nulla.
    pub fn move_link(&mut self, link_id: &str, direction: i64) -> Result<()> {
        let link = self.link_by_id(link_id)?;
        let mut siblings = self.links_of_topic(&link.topic_id)?;
        let Some(i) = siblings.iter().position(|l| l.id == link_id) else {
            return Err(Error::LinkNotFound(link_id.to_string()));
        };
        let j = i as i64 + direction.signum();
        if j < 0 || j >= siblings.len() as i64 {
            return Ok(());
        }
        siblings.swap(i, j as usize);
        self.renumber(&siblings)
    }

    /// Sposta un blocco nella posizione indicata (contando da 0) della pagina
    /// dell'argomento; una posizione oltre la fine lo mette in fondo.
    pub fn move_link_to(&mut self, link_id: &str, position: usize) -> Result<()> {
        let link = self.link_by_id(link_id)?;
        let mut siblings = self.links_of_topic(&link.topic_id)?;
        let Some(i) = siblings.iter().position(|l| l.id == link_id) else {
            return Err(Error::LinkNotFound(link_id.to_string()));
        };
        let moved = siblings.remove(i);
        siblings.insert(position.min(siblings.len()), moved);
        self.renumber(&siblings)
    }

    /// Sposta un blocco dalla pagina del suo argomento a quella di un altro
    /// argomento, nella posizione indicata (contando da 0): per esempio da
    /// una pagina a un gruppo della pagina, o viceversa. Il collegamento
    /// mantiene prospettiva, tipo e passaggio evidenziato. Se l'argomento è
    /// lo stesso, è come [`move_link_to`](Store::move_link_to).
    ///
    /// Un blocco che entra in un gruppo resta collegato anche alla pagina (e
    /// ai gruppi) in cui il gruppo si vede: là il collegamento c'è ma il
    /// blocco si vede solo dentro il gruppo (vedi
    /// [`link_group_contents`](Store::link_group_contents)). Quando il blocco
    /// esce dal gruppo verso uno di questi argomenti, il collegamento al gruppo
    /// si toglie e quello all'argomento si sposta nella posizione indicata,
    /// prendendo dal collegamento tolto la prospettiva, il tipo e il passaggio
    /// evidenziato che non ha.
    pub fn move_link_into(&mut self, link_id: &str, topic_id: &str, position: usize) -> Result<()> {
        let link = self.link_by_id(link_id)?;
        if link.topic_id == topic_id {
            return self.move_link_to(link_id, position);
        }
        if link.block_id == topic_id {
            return Err(Error::SelfLink);
        }
        let topic = self.block(topic_id)?;
        let existing = self.link_between(&link.block_id, topic_id).ok();
        let leaves_group = self.block(&link.topic_id)?.is_group
            && self.places_of_group(&link.topic_id)?.iter().any(|p| p == topic_id);
        if existing.is_some() && !leaves_group {
            let block = self.block(&link.block_id)?;
            return Err(Error::AlreadyLinked { block: block.title, topic: topic.title });
        }
        if self.shows_inside(&link.block_id, topic_id)? {
            return Err(Error::GroupCycle);
        }
        self.atomically(|s| {
            let moved = match existing {
                Some(kept) => {
                    let pick = |own: &str, other: &str| if own.trim().is_empty() { other.to_string() } else { own.to_string() };
                    s.conn.execute(
                        "UPDATE links SET perspective = ?1, kind = ?2, highlight = ?3 WHERE id = ?4",
                        params![
                            pick(&kept.perspective, &link.perspective),
                            pick(&kept.kind, &link.kind),
                            pick(&kept.highlight, &link.highlight),
                            kept.id
                        ],
                    )?;
                    s.conn.execute("DELETE FROM links WHERE id = ?1", [link_id])?;
                    kept
                }
                None => {
                    s.conn.execute("UPDATE links SET topic_id = ?1 WHERE id = ?2", params![topic_id, link_id])?;
                    link.clone()
                }
            };
            let old = s.links_of_topic(&link.topic_id)?;
            s.write_order(&old)?;
            let mut new: Vec<Link> = s.links_of_topic(topic_id)?.into_iter().filter(|l| l.id != moved.id).collect();
            new.insert(position.min(new.len()), moved);
            s.write_order(&new)?;
            if topic.is_group {
                s.link_group_contents(topic_id)?;
            } else if s.block(&link.block_id)?.is_group {
                s.link_group_contents(&link.block_id)?;
            }
            s.reindex_block(&link.block_id)
        })
    }

    /// Argomenti in cui si vede un gruppo: quelli a cui è collegato e, per
    /// quelli che sono a loro volta gruppi, gli argomenti in cui si vedono
    /// loro, e così via fino alle pagine. Non ci sono i gruppi che il gruppo
    /// mostra dentro di sé (in un gruppo che contiene sé stesso, fatto con
    /// collegamenti a mano).
    pub fn places_of_group(&self, group: &str) -> Result<Vec<Id>> {
        let mut places = Vec::new();
        let mut seen = HashSet::from([group.to_string()]);
        let mut queue = vec![group.to_string()];
        while let Some(id) = queue.pop() {
            for link in self.query_links(&format!("SELECT {LINK_COLUMNS} FROM links WHERE block_id = ?1"), [&id])? {
                if !seen.insert(link.topic_id.clone()) || self.shows_inside(group, &link.topic_id)? {
                    continue;
                }
                if self.block(&link.topic_id)?.is_group {
                    queue.push(link.topic_id.clone());
                }
                places.push(link.topic_id);
            }
        }
        Ok(places)
    }

    /// Collega i blocchi che un gruppo mostra dentro di sé, anche quelli dei
    /// gruppi che contiene, agli argomenti in cui il gruppo si vede (richiesta
    /// dell'utente dell'11 dicembre 2026: i blocchi del gruppo «Drive» della
    /// pagina Hardware fanno parte sia di Drive sia di Hardware). I nuovi
    /// collegamenti vanno in fondo alla pagina dell'argomento, con la
    /// prospettiva vuota; là i blocchi si vedono solo dentro il gruppo (vedi
    /// [`visible_links_of_topic`](Store::visible_links_of_topic)). Non fa
    /// nulla se `group` non è un gruppo.
    fn link_group_contents(&self, group: &str) -> Result<()> {
        let mut seen = HashSet::new();
        let mut queue = vec![group.to_string()];
        while let Some(id) = queue.pop() {
            if !seen.insert(id.clone()) || !self.block(&id)?.is_group {
                continue;
            }
            let places = self.places_of_group(&id)?;
            for child in self.links_of_topic(&id)? {
                for place in &places {
                    // Un gruppo non si collega a un argomento che mostra dentro di sé.
                    if *place != child.block_id && !self.shows_inside(&child.block_id, place)? {
                        self.insert_link(&child.block_id, place, "")?;
                    }
                }
                queue.push(child.block_id);
            }
        }
        Ok(())
    }

    /// Pagina con il titolo indicato, senza distinguere maiuscole e minuscole
    /// (la più vecchia, se sono più di una); se non c'è, la crea. `None` se il
    /// titolo è vuoto.
    pub fn page_named(&self, title: &str) -> Result<Option<Id>> {
        let title = title.trim();
        if title.is_empty() {
            return Ok(None);
        }
        match self.find_page_named(title)? {
            Some(id) => Ok(Some(id)),
            None => Ok(Some(self.create_block(title, None, false)?)),
        }
    }

    /// Pagina con il titolo indicato, senza distinguere maiuscole e minuscole
    /// (la più vecchia, se sono più di una), se c'è.
    pub fn find_page_named(&self, title: &str) -> Result<Option<Id>> {
        Ok(self
            .conn
            .query_row(
                "SELECT id FROM blocks WHERE title <> '' AND lower(title) = lower(?1) ORDER BY created_at, id LIMIT 1",
                [title.trim()],
                |r| r.get(0),
            )
            .optional()?)
    }

    /// Migrazione alla versione 12 (11 dicembre 2026, richiesta dell'utente:
    /// i tag non servono, bastano i collegamenti). Ogni tag diventa una pagina
    /// con lo stesso nome (quella che esiste già con quel titolo, oppure una
    /// nuova), a cui si collegano i blocchi che avevano il tag; nelle pagine
    /// dinamiche le regole sui tag diventano regole sui collegamenti a quella
    /// pagina, e quelle con il tag vuoto si tolgono.
    fn tags_to_links(&self) -> Result<()> {
        let table: Option<String> = self
            .conn
            .query_row("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'block_tags'", [], |r| r.get(0))
            .optional()?;
        if table.is_none() {
            return Ok(());
        }
        let pairs: Vec<(String, String)> = {
            let mut stmt = self.conn.prepare("SELECT block_id, tag FROM block_tags ORDER BY tag, block_id")?;
            stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?
        };
        let mut pages: BTreeMap<String, Option<Id>> = BTreeMap::new();
        let mut page_of = |tag: &str| -> Result<Option<Id>> {
            if let Some(page) = pages.get(tag) {
                return Ok(page.clone());
            }
            let page = self.page_named(tag)?;
            pages.insert(tag.to_string(), page.clone());
            Ok(page)
        };
        for (block, tag) in &pairs {
            if let Some(page) = page_of(tag)?
                && page != *block
            {
                self.insert_link(block, &page, "")?;
            }
        }
        let conditions: Vec<(String, String)> = {
            let mut stmt = self.conn.prepare("SELECT id, condition FROM blocks WHERE condition <> ''")?;
            stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))?.collect::<rusqlite::Result<_>>()?
        };
        for (id, text) in conditions {
            let mut condition: Value = serde_json::from_str(&text)?;
            let Some(rules) = condition.get_mut("rules").and_then(Value::as_array_mut) else { continue };
            if !rules.iter().any(|r| r["type"] == "tag") {
                continue;
            }
            let mut converted = Vec::new();
            for rule in rules.drain(..) {
                if rule["type"] != "tag" {
                    converted.push(rule);
                    continue;
                }
                let Some(tag) = normalize_tag(rule["tag"].as_str().unwrap_or("")) else { continue };
                let topic = page_of(&tag)?.unwrap_or_default();
                let not = rule["not"].as_bool().unwrap_or(false);
                converted.push(json!({ "not": not, "type": "linked", "topic": topic, "kind": "" }));
            }
            *rules = converted;
            self.conn.execute("UPDATE blocks SET condition = ?1 WHERE id = ?2", params![condition.to_string(), id])?;
        }
        Ok(())
    }

    /// Esegue `f` in un punto di salvataggio: se non riesce, il database torna com'era.
    fn atomically<T>(&self, f: impl FnOnce(&Self) -> Result<T>) -> Result<T> {
        self.conn.execute_batch("SAVEPOINT atomically")?;
        let result = f(self);
        self.conn.execute_batch(if result.is_ok() {
            "RELEASE atomically"
        } else {
            "ROLLBACK TO atomically; RELEASE atomically"
        })?;
        result
    }

    /// Vero se `group` è un gruppo che mostra dentro di sé `target`, fra i
    /// suoi blocchi o dentro uno dei suoi gruppi: mettere `group` dentro
    /// `target` lo farebbe comparire dentro sé stesso.
    fn shows_inside(&self, group: &str, target: &str) -> Result<bool> {
        let mut seen = HashSet::new();
        let mut queue = vec![group.to_string()];
        while let Some(id) = queue.pop() {
            if !seen.insert(id.clone()) || !self.block(&id)?.is_group {
                continue;
            }
            for link in self.links_of_topic(&id)? {
                if link.block_id == target {
                    return Ok(true);
                }
                queue.push(link.block_id);
            }
        }
        Ok(false)
    }

    /// Salva l'ordine dei collegamenti di una pagina: 0, 1, 2… nell'ordine dato.
    fn renumber(&mut self, links: &[Link]) -> Result<()> {
        self.atomically(|s| s.write_order(links))
    }

    /// Scrive le posizioni 0, 1, 2… dei collegamenti, nell'ordine dato.
    fn write_order(&self, links: &[Link]) -> Result<()> {
        for (order, l) in links.iter().enumerate() {
            self.conn.execute("UPDATE links SET ord = ?1 WHERE id = ?2", params![order as i64, l.id])?;
        }
        Ok(())
    }

    // ---- Indice per la ricerca -----------------------------------------

    /// Aggiorna la riga dell'indice di un blocco: titolo, testo principale e
    /// testi delle sue prospettive.
    fn reindex_block(&self, id: &str) -> Result<()> {
        self.conn.execute("DELETE FROM search_index WHERE block_id = ?1", [id])?;
        let Ok(block) = self.block(id) else {
            return Ok(());
        };
        let perspectives: Vec<String> = self
            .query_links(&format!("SELECT {LINK_COLUMNS} FROM links WHERE block_id = ?1"), [id])?
            .into_iter()
            .map(|l| l.perspective)
            .filter(|p| !p.is_empty())
            .collect();
        self.conn.execute(
            "INSERT INTO search_index (block_id, title, body, perspectives) VALUES (?1, ?2, ?3, ?4)",
            params![id, block.title, doc_to_plain_text(&block.content), perspectives.join("\n")],
        )?;
        Ok(())
    }

    /// Ricostruisce l'indice di tutti i blocchi.
    fn rebuild_index(&self) -> Result<()> {
        self.conn.execute("DELETE FROM search_index", [])?;
        let ids: Vec<String> = {
            let mut stmt = self.conn.prepare("SELECT id FROM blocks")?;
            stmt.query_map([], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?
        };
        for id in ids {
            self.reindex_block(&id)?;
        }
        Ok(())
    }

    // ---- Dati di esempio -----------------------------------------------

    /// Cancella tutti i dati e inserisce i dati di esempio.
    pub fn reset_demo(&mut self) -> Result<()> {
        self.conn.execute_batch("DELETE FROM links; DELETE FROM blocks;")?;
        self.insert_demo()
    }

    /// L'esempio del Transformer della pagina Notion del progetto.
    fn insert_demo(&mut self) -> Result<()> {
        let t = now();
        let tx = self.conn.transaction()?;
        let pages = [
            ("python", "Python"),
            ("matematica", "Mathematics"),
            ("machine-learning", "Machine Learning"),
            ("reti-neurali", "Neural networks"),
        ];
        for (id, title) in pages {
            tx.execute(
                "INSERT INTO blocks (id, title, content, pinned, created_at, updated_at) VALUES (?1, ?2, ?3, 1, ?4, ?4)",
                params![id, title, text_to_doc("").to_string(), t],
            )?;
        }
        let transformer = text_to_doc(
            "A Transformer is a deep learning architecture based on attention, formalized through mathematical operations and implementable in Python.",
        );
        tx.execute(
            "INSERT INTO blocks (id, title, content, pinned, created_at, updated_at) VALUES ('transformer', 'Transformer', ?1, 0, ?2, ?2)",
            params![transformer.to_string(), t],
        )?;
        let perspectives = [
            ("machine-learning", "Learning representations from data.", "example", "deep learning architecture"),
            ("python", "Implemented with PyTorch and tensors.", "implementation", "implementable in Python"),
            ("reti-neurali", "Attention, feed-forward layers, residual connections.", "example", "based on attention"),
            (
                "matematica",
                "Dot products, linear algebra, softmax.",
                "foundation",
                "formalized through mathematical operations",
            ),
        ];
        for (topic, perspective, kind, highlight) in perspectives {
            tx.execute(
                "INSERT INTO links (id, block_id, topic_id, perspective, ord, kind, highlight)
                 VALUES (?1, 'transformer', ?2, ?3, 0, ?4, ?5)",
                params![format!("transformer-{topic}"), topic, perspective, kind, highlight],
            )?;
        }
        tx.commit()?;
        for kind in DEFAULT_KINDS {
            self.add_kind(kind)?;
        }
        self.rebuild_index()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> Store {
        Store::open_in_memory().unwrap()
    }

    fn blocks_in(store: &Store, topic: &str) -> Vec<Id> {
        store.links_of_topic(topic).unwrap().into_iter().map(|l| l.block_id).collect()
    }

    #[test]
    fn i_dati_di_esempio_collegano_il_transformer_alle_quattro_pagine() {
        let s = store();
        let mut topics: Vec<Id> = s.links_of_block("transformer").unwrap().into_iter().map(|l| l.topic_id).collect();
        topics.sort();
        assert_eq!(topics, ["machine-learning", "matematica", "python", "reti-neurali"]);
    }

    #[test]
    fn una_modifica_del_testo_si_vede_in_tutte_le_pagine_senza_copie() {
        let s = store();
        s.set_content("transformer", &text_to_doc("Testo nuovo")).unwrap();
        for page in ["python", "matematica", "machine-learning", "reti-neurali"] {
            let link = &s.links_of_topic(page).unwrap()[0];
            assert_eq!(doc_to_text(&s.block(&link.block_id).unwrap().content), "Testo nuovo");
        }
        let data = s.load().unwrap();
        assert_eq!(data.blocks.values().filter(|b| b.title == "Transformer").count(), 1);
    }

    #[test]
    fn ogni_argomento_ha_il_suo_testo_aggiuntivo() {
        let s = store();
        s.set_perspective("transformer-python", "Usa torch.nn.MultiheadAttention.").unwrap();
        assert_eq!(s.link_by_id("transformer-python").unwrap().perspective, "Usa torch.nn.MultiheadAttention.");
        assert_eq!(
            s.link_by_id("transformer-matematica").unwrap().perspective,
            "Dot products, linear algebra, softmax."
        );
    }

    #[test]
    fn i_collegamenti_non_si_duplicano_e_non_collegano_un_blocco_a_se_stesso() {
        let mut s = store();
        assert_eq!(s.link("transformer", "python", "").unwrap(), None);
        assert!(matches!(s.link("python", "python", ""), Err(Error::SelfLink)));
        assert!(matches!(s.link("transformer", "inesistente", ""), Err(Error::BlockNotFound(_))));
    }

    #[test]
    fn un_blocco_si_collega_a_una_pagina_nuova_creata_con_il_suo_titolo() {
        let mut s = store();
        let before = s.load().unwrap().blocks.len();
        let page = s.link_to_new_page("transformer", "  Deep learning ").unwrap();
        let created = s.block(&page).unwrap();
        assert_eq!(created.title, "Deep learning");
        assert!(!created.pinned);
        let links = s.links_of_topic(&page).unwrap();
        assert_eq!(links.len(), 1);
        assert_eq!((links[0].block_id.as_str(), links[0].perspective.as_str()), ("transformer", ""));
        // Con il titolo vuoto o un blocco che non c'è non si crea nulla.
        assert!(matches!(s.link_to_new_page("transformer", "  "), Err(Error::EmptyTitle)));
        assert!(matches!(s.link_to_new_page("inesistente", "Altro"), Err(Error::BlockNotFound(_))));
        assert_eq!(s.load().unwrap().blocks.len(), before + 1);
    }

    #[test]
    fn un_gruppo_collegato_a_una_pagina_nuova_porta_con_se_i_suoi_blocchi() {
        let mut s = store();
        let group = s.create_block_in("python").unwrap();
        s.set_title(&group, "Architetture").unwrap();
        s.set_group(&group, true).unwrap();
        s.link("transformer", &group, "").unwrap();
        let page = s.link_to_new_page(&group, "Modelli").unwrap();
        let mut linked: Vec<Id> = s.links_of_topic(&page).unwrap().into_iter().map(|l| l.block_id).collect();
        linked.sort();
        let mut expected = vec![group.clone(), "transformer".to_string()];
        expected.sort();
        assert_eq!(linked, expected);
    }

    #[test]
    fn un_nuovo_blocco_va_in_fondo_alla_pagina_e_si_puo_spostare() {
        let mut s = store();
        let id = s.create_block_in("python").unwrap();
        assert_eq!(blocks_in(&s, "python"), ["transformer".to_string(), id.clone()]);
        let link = s.links_of_topic("python").unwrap()[1].clone();
        s.move_link(&link.id, -1).unwrap();
        assert_eq!(blocks_in(&s, "python"), [id.clone(), "transformer".to_string()]);
        s.move_link(&link.id, -1).unwrap();
        assert_eq!(blocks_in(&s, "python"), [id, "transformer".to_string()]);
    }

    #[test]
    fn un_blocco_si_sposta_in_una_posizione_qualunque_della_pagina() {
        let mut s = store();
        let a = s.create_block_in("python").unwrap();
        let b = s.create_block_in("python").unwrap();
        let t = "transformer".to_string();
        assert_eq!(blocks_in(&s, "python"), [t.clone(), a.clone(), b.clone()]);
        let link = s.link_between(&b, "python").unwrap();
        s.move_link_to(&link.id, 0).unwrap();
        assert_eq!(blocks_in(&s, "python"), [b.clone(), t.clone(), a.clone()]);
        s.move_link_to(&link.id, 1).unwrap();
        assert_eq!(blocks_in(&s, "python"), [t.clone(), b.clone(), a.clone()]);
        // Una posizione oltre la fine mette il blocco in fondo.
        s.move_link_to(&link.id, 99).unwrap();
        assert_eq!(blocks_in(&s, "python"), [t, a, b]);
        assert!(matches!(s.move_link_to("nessuno", 0), Err(Error::LinkNotFound(_))));
    }

    #[test]
    fn il_titolo_si_formatta_e_il_testo_semplice_lo_segue() {
        let s = store();
        // Un titolo mai formattato si mostra come titolo di livello 3; un titolo vuoto come paragrafo.
        let python = s.block("python").unwrap();
        assert_eq!(title_doc_of(&python)["content"][0]["attrs"]["level"], 3);
        assert_eq!(title_doc_of(&python)["content"][0]["content"][0]["text"], "Python");
        let id = s.create_block("", None, false).unwrap();
        assert_eq!(title_doc_of(&s.block(&id).unwrap())["content"][0], json!({ "type": "paragraph" }));

        let doc = json!({ "type": "doc", "content": [{ "type": "heading", "attrs": { "level": 1 }, "content": [
            { "type": "text", "text": "Argomenti " },
            { "type": "text", "text": "prioritari", "marks": [{ "type": "bold" }] }
        ] }] });
        s.set_title_doc(&id, &doc).unwrap();
        let block = s.block(&id).unwrap();
        assert_eq!(block.title, "Argomenti prioritari");
        assert_eq!(block.title_doc, Some(doc));
        assert_eq!(found(&s, "prioritari"), [id.clone()]);

        // Il titolo cambiato come testo semplice (per esempio da mdnotes_for_AI) resta di livello 1, senza grassetto.
        s.set_title(&id, "Priorità").unwrap();
        let block = s.block(&id).unwrap();
        assert_eq!(block.title, "Priorità");
        assert_eq!(
            block.title_doc.unwrap(),
            json!({ "type": "doc", "content": [{ "type": "heading", "attrs": { "level": 1 },
                "content": [{ "type": "text", "text": "Priorità" }] }] })
        );
        // Un titolo mai formattato resta senza documento.
        s.set_title("python", "Python 3").unwrap();
        assert_eq!(s.block("python").unwrap().title_doc, None);
    }

    /// Blocchi che si vedono nella pagina di un argomento (vedi [`visible_links`]).
    fn visible_in(store: &Store, topic: &str) -> Vec<Id> {
        visible_links(&store.load().unwrap(), topic).into_iter().map(|l| l.block_id.clone()).collect()
    }

    #[test]
    fn un_blocco_si_sposta_in_un_gruppo_e_ne_esce() {
        let mut s = store();
        let group = s.create_block_in("python").unwrap();
        s.set_group(&group, true).unwrap();
        assert!(s.block(&group).unwrap().is_group);
        let a = s.create_block_in("python").unwrap();
        let b = s.create_block_in("python").unwrap();
        let link = s.link_between("transformer", "python").unwrap();
        s.set_perspective(&link.id, "Con PyTorch.").unwrap();

        // Dentro il gruppo il collegamento mantiene la prospettiva; il blocco
        // resta collegato anche alla pagina, dove si vede solo dentro il gruppo.
        s.move_link_into(&link.id, &group, 0).unwrap();
        assert_eq!(visible_in(&s, "python"), [group.clone(), a.clone(), b.clone()]);
        assert_eq!(blocks_in(&s, "python"), [group.clone(), a.clone(), b.clone(), "transformer".to_string()]);
        assert_eq!(blocks_in(&s, &group), ["transformer".to_string()]);
        let moved = s.link_by_id(&link.id).unwrap();
        assert_eq!((moved.topic_id.as_str(), moved.perspective.as_str(), moved.order), (group.as_str(), "Con PyTorch.", 0));
        assert_eq!(s.link_between("transformer", "python").unwrap().perspective, "");
        let orders: Vec<i64> = s.links_of_topic("python").unwrap().iter().map(|l| l.order).collect();
        assert_eq!(orders, [0, 1, 2, 3]);
        let b_link = s.link_between(&b, "python").unwrap();
        s.move_link_into(&b_link.id, &group, 0).unwrap();
        assert_eq!(blocks_in(&s, &group), [b.clone(), "transformer".to_string()]);
        assert_eq!(visible_in(&s, "python"), [group.clone(), a.clone()]);

        // Fuori dal gruppo, nella posizione indicata della pagina: il collegamento
        // al gruppo si toglie e quello alla pagina riprende la prospettiva.
        let in_group = s.link_between("transformer", &group).unwrap();
        s.move_link_into(&in_group.id, "python", 1).unwrap();
        assert_eq!(visible_in(&s, "python"), [group.clone(), "transformer".to_string(), a.clone()]);
        assert!(s.link_between("transformer", &group).is_err());
        assert_eq!(s.link_between("transformer", "python").unwrap().perspective, "Con PyTorch.");

        // Un gruppo non va dentro sé stesso né dentro un gruppo che contiene; un blocco non si collega due volte.
        let inner = s.create_block_in(&group).unwrap();
        s.set_group(&inner, true).unwrap();
        let group_link = s.link_between(&group, "python").unwrap();
        assert!(matches!(s.move_link_into(&group_link.id, &group, 0), Err(Error::SelfLink)));
        assert!(matches!(s.move_link_into(&group_link.id, &inner, 0), Err(Error::GroupCycle)));
        s.link(&a, &group, "").unwrap();
        let a_link = s.link_between(&a, "python").unwrap();
        assert!(matches!(s.move_link_into(&a_link.id, &group, 0), Err(Error::AlreadyLinked { .. })));
        assert_eq!(visible_in(&s, "python"), [group.clone(), "transformer".to_string()]);
        // Un gruppo che torna un blocco normale mantiene i suoi blocchi, che si vedono anche nella pagina.
        s.set_group(&group, false).unwrap();
        assert_eq!(blocks_in(&s, &group).len(), 3);
        assert_eq!(visible_in(&s, "python").len(), 5);
    }

    #[test]
    fn i_blocchi_di_un_gruppo_sono_collegati_anche_alla_pagina() {
        let mut s = store();
        let hardware = s.create_block("Hardware", None, true).unwrap();
        let drive = s.create_block_in(&hardware).unwrap();
        s.set_title(&drive, "Drive").unwrap();
        s.set_group(&drive, true).unwrap();
        // Un blocco creato nel gruppo, uno trascinato dalla pagina, uno aggiunto da un'altra pagina.
        let hdd = s.create_block_in(&drive).unwrap();
        let ssd = s.create_block_in(&hardware).unwrap();
        let ssd_link = s.link_between(&ssd, &hardware).unwrap();
        s.move_link_into(&ssd_link.id, &drive, 1).unwrap();
        s.link("transformer", &drive, "").unwrap();
        for block in [&hdd, &ssd, &"transformer".to_string()] {
            assert!(s.link_between(block, &drive).is_ok());
            assert!(s.link_between(block, &hardware).is_ok());
        }
        assert_eq!(visible_in(&s, &hardware), [drive.clone()]);
        assert_eq!(visible_in(&s, &drive), [hdd.clone(), ssd.clone(), "transformer".to_string()]);

        // Gruppi uno dentro l'altro: i blocchi del gruppo interno sono collegati a tutti e due e alla pagina.
        let nvme = s.create_block_in(&drive).unwrap();
        s.set_group(&nvme, true).unwrap();
        let disk = s.create_block_in(&nvme).unwrap();
        for topic in [&nvme, &drive, &hardware] {
            assert!(s.link_between(&disk, topic).is_ok());
        }
        assert!(!visible_in(&s, &drive).contains(&disk));
        assert_eq!(visible_in(&s, &nvme), [disk.clone()]);

        // Un gruppo che entra in un'altra pagina porta con sé i suoi blocchi.
        s.link(&drive, "python", "").unwrap();
        assert!(s.link_between(&hdd, "python").is_ok());
        assert!(s.link_between(&disk, "python").is_ok());
        assert_eq!(visible_in(&s, "python").iter().filter(|id| **id == hdd).count(), 0);

        // Un blocco normale che diventa un gruppo: i suoi blocchi si collegano alla pagina.
        let storage = s.create_block_in(&hardware).unwrap();
        let tape = s.create_block_in(&storage).unwrap();
        assert!(s.link_between(&tape, &hardware).is_err());
        s.set_group(&storage, true).unwrap();
        assert!(s.link_between(&tape, &hardware).is_ok());

        // Eliminato il gruppo, i suoi blocchi restano nella pagina; con il ripristino tornano dentro il gruppo.
        let before = s.load().unwrap();
        let deleted = s.delete_block(&drive).unwrap();
        assert!(visible_in(&s, &hardware).contains(&hdd));
        s.restore_block(&deleted).unwrap();
        assert_eq!(s.load().unwrap(), before);
        assert!(!visible_in(&s, &hardware).contains(&hdd));
    }

    #[test]
    fn la_versione_11_collega_i_blocchi_dei_gruppi_alle_pagine() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.db");
        let (group, child) = {
            let mut s = Store::open(&path).unwrap();
            let group = s.create_block_in("python").unwrap();
            s.set_group(&group, true).unwrap();
            let child = s.create_block_in(&group).unwrap();
            // Come in un database della versione 10: il blocco è collegato solo al gruppo.
            let page_link = s.link_between(&child, "python").unwrap();
            s.unlink(&page_link.id).unwrap();
            s.conn.execute_batch("ALTER TABLE blocks DROP COLUMN show_title; PRAGMA user_version = 10;").unwrap();
            (group, child)
        };
        let s = Store::open(&path).unwrap();
        let version: i64 = s.conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, 13);
        assert!(s.link_between(&child, &group).is_ok());
        assert!(s.link_between(&child, "python").is_ok());
        assert!(!visible_in(&s, "python").contains(&child));
    }

    #[test]
    fn un_gruppo_eliminato_si_ripristina_con_titolo_formattato() {
        let mut s = store();
        let group = s.create_block_in("python").unwrap();
        s.set_group(&group, true).unwrap();
        s.set_title_doc(&group, &json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Gruppo" }] }] }))
            .unwrap();
        let link = s.link_between("transformer", "python").unwrap();
        s.move_link_into(&link.id, &group, 0).unwrap();
        let before = s.load().unwrap();
        let deleted = s.delete_block(&group).unwrap();
        s.restore_block(&deleted).unwrap();
        assert_eq!(s.load().unwrap(), before);
    }

    /// Testo con la parola «formattato» che rimanda al blocco `id`.
    fn text_with_reference(id: &str) -> Value {
        json!({ "type": "doc", "content": [{ "type": "paragraph", "content": [
            { "type": "text", "text": "X viene " },
            { "type": "text", "text": "formattato", "marks": [{ "type": "reference", "attrs": { "id": id } }] },
            { "type": "text", "text": "." }
        ] }] })
    }

    #[test]
    fn i_riferimenti_nel_testo_si_trovano_senza_creare_collegamenti() {
        let mut s = store();
        let page = s.create_block("Formattazione", None, true).unwrap();
        let block = s.create_block_in("python").unwrap();
        s.set_content(&block, &text_with_reference(&page)).unwrap();
        assert_eq!(references_in(&s.block(&block).unwrap().content), BTreeSet::from([page.clone()]));
        let mentions: Vec<Id> = s.mentions_of(&page).unwrap().into_iter().map(|b| b.id).collect();
        assert_eq!(mentions, [block.clone()]);
        // Il riferimento non mette il blocco nella pagina e non gli dà una prospettiva.
        assert!(blocks_in(&s, &page).is_empty());
        assert!(s.link_between(&block, &page).is_err());
        // Il testo del riferimento si cerca come il resto del testo.
        assert_eq!(found(&s, "formattato"), [block.clone()]);
        assert!(s.mentions_of("python").unwrap().is_empty());
    }

    #[test]
    fn i_riferimenti_nei_titoli_contano_per_mentioned_in() {
        let mut s = store();
        let page = s.create_block("Formattazione", None, true).unwrap();
        let block = s.create_block_in("python").unwrap();
        let title = json!({ "type": "doc", "content": [{ "type": "heading", "attrs": { "level": 2 }, "content": [
            { "type": "text", "text": "Come si " },
            { "type": "text", "text": "formatta", "marks": [{ "type": "reference", "attrs": { "id": page } }] },
            { "type": "text", "text": " " }
        ] }] });
        s.set_title_doc(&block, &title).unwrap();
        assert_eq!(s.block(&block).unwrap().title, "Come si formatta");
        let mentions: Vec<Id> = s.mentions_of(&page).unwrap().into_iter().map(|b| b.id).collect();
        assert_eq!(mentions, [block.clone()]);
        assert!(blocks_in(&s, &page).is_empty());
        // `set-title` di mdnotes_for_AI toglie i segni del titolo, e con loro il riferimento.
        s.set_title(&block, "Come si formatta").unwrap();
        assert!(s.mentions_of(&page).unwrap().is_empty());
    }

    #[test]
    fn una_pagina_si_puo_collegare_a_un_altra_pagina() {
        let mut s = store();
        s.link("reti-neurali", "machine-learning", "").unwrap();
        assert!(blocks_in(&s, "machine-learning").contains(&"reti-neurali".to_string()));
    }

    #[test]
    fn eliminare_un_blocco_elimina_i_suoi_collegamenti() {
        let s = store();
        s.delete_block("transformer").unwrap();
        let data = s.load().unwrap();
        assert!(!data.blocks.contains_key("transformer"));
        assert!(data.links.is_empty());
    }

    #[test]
    fn un_blocco_eliminato_si_ripristina_con_i_collegamenti() {
        let mut s = store();
        let link = s.link_between("transformer", "python").unwrap();
        s.set_perspective(&link.id, "Implementazione con PyTorch.").unwrap();
        s.set_link_kind(&link.id, "implementazione").unwrap();
        let before = s.load().unwrap();

        let deleted = s.delete_block("transformer").unwrap();
        assert_eq!(deleted.links.len(), 4);
        assert!(s.search("pytorch").unwrap().is_empty());
        s.restore_block(&deleted).unwrap();
        assert_eq!(s.load().unwrap(), before);
        assert_eq!(s.search("pytorch").unwrap()[0].block.id, "transformer");

        // Una pagina eliminata ritrova i blocchi che conteneva, nella stessa posizione.
        let id = s.create_block("", None, false).unwrap();
        s.link(&id, "python", "").unwrap();
        let before = s.load().unwrap();
        let deleted = s.delete_block("python").unwrap();
        s.restore_block(&deleted).unwrap();
        assert_eq!(s.load().unwrap(), before);
        assert_eq!(blocks_in(&s, "python"), ["transformer".to_string(), id]);

        // Un blocco che esiste già non si ripristina una seconda volta.
        assert!(matches!(s.restore_block(&deleted), Err(Error::BlockExists(_))));
        assert_eq!(s.load().unwrap(), before);
    }

    #[test]
    fn un_collegamento_tolto_si_ripristina_nella_stessa_posizione() {
        let mut s = store();
        let id = s.create_block("", None, false).unwrap();
        s.link(&id, "python", "").unwrap();
        let link = s.link_between("transformer", "python").unwrap();
        let before = s.load().unwrap();
        s.unlink(&link.id).unwrap();
        assert!(s.restore_link(&link).unwrap());
        assert_eq!(s.load().unwrap(), before);
        assert_eq!(blocks_in(&s, "python"), ["transformer".to_string(), id]);
        // Già collegati: non cambia nulla.
        assert!(!s.restore_link(&link).unwrap());
        // Se uno dei due blocchi non esiste più, il collegamento non si ripristina.
        s.unlink(&link.id).unwrap();
        s.delete_block("transformer").unwrap();
        assert!(!s.restore_link(&link).unwrap());
    }

    #[test]
    fn i_dati_restano_salvati_nel_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sotto").join("notes.db");
        {
            let s = Store::open(&path).unwrap();
            s.set_title("python", "Python 3").unwrap();
            s.create_block("Nuova", None, true).unwrap();
        }
        let s = Store::open(&path).unwrap();
        let data = s.load().unwrap();
        assert_eq!(data.blocks["python"].title, "Python 3");
        assert!(data.blocks.values().any(|b| b.title == "Nuova" && b.pinned));
    }

    #[test]
    fn il_ripristino_rimette_i_dati_di_esempio() {
        let mut s = store();
        s.delete_block("transformer").unwrap();
        s.reset_demo().unwrap();
        assert_eq!(s.load().unwrap().links.len(), 4);
    }

    #[test]
    fn errori_per_elementi_inesistenti() {
        let mut s = store();
        assert!(matches!(s.set_title("nessuno", "x"), Err(Error::BlockNotFound(_))));
        assert!(matches!(s.unlink("nessuno"), Err(Error::LinkNotFound(_))));
        assert!(matches!(s.move_link("nessuno", 1), Err(Error::LinkNotFound(_))));
    }

    #[test]
    fn i_blocchi_si_trovano_per_titolo_o_identificativo() {
        let s = store();
        assert_eq!(s.resolve("transformer").unwrap().id, "transformer");
        assert_eq!(s.resolve("neural NETWORKS").unwrap().id, "reti-neurali");
        assert!(matches!(s.resolve("Nessuno"), Err(Error::BlockNotFound(_))));
        s.create_block("Python", None, false).unwrap();
        assert!(matches!(s.resolve("python "), Err(Error::Ambiguous { count: 2, .. })));
    }

    fn found(s: &Store, q: &str) -> Vec<Id> {
        let mut ids: Vec<Id> = s.search(q).unwrap().into_iter().map(|h| h.block.id).collect();
        ids.sort();
        ids
    }

    #[test]
    fn la_ricerca_guarda_titolo_testo_e_prospettive() {
        let s = store();
        assert_eq!(found(&s, "pytorch"), ["transformer"]);
        assert_eq!(found(&s, "ATTENTION"), ["transformer"]);
        assert_eq!(found(&s, "mathemat"), ["matematica", "transformer"]);
        assert_eq!(found(&s, "deep attention"), ["transformer"]);
        assert!(found(&s, "nessun risultato").is_empty());
        assert!(found(&s, "  \"*()  ").is_empty());
    }

    #[test]
    fn la_ricerca_ignora_gli_accenti_e_segue_le_modifiche() {
        let mut s = store();
        let id = s.create_block("Attività", Some(text_to_doc("Perché funziona")), false).unwrap();
        assert_eq!(found(&s, "attivita"), [id.clone()]);
        assert_eq!(found(&s, "perche"), [id.clone()]);
        s.set_content(&id, &text_to_doc("Testo nuovo")).unwrap();
        assert!(found(&s, "perche").is_empty());
        s.link(&id, "python", "prospettiva speciale").unwrap();
        assert_eq!(found(&s, "speciale"), [id.clone()]);
        s.delete_block("python").unwrap();
        assert!(found(&s, "speciale").is_empty());
        s.delete_block(&id).unwrap();
        assert!(found(&s, "attivita").is_empty());
    }

    #[test]
    fn la_ricerca_trova_le_didascalie_delle_immagini() {
        let mut s = store();
        let doc = json!({ "type": "doc", "content": [
            { "type": "paragraph", "content": [{ "type": "text", "text": "Prima" }] },
            { "type": "image", "attrs": { "src": "files/schema.png", "align": "center", "caption": "Schema del codificatore" } },
            { "type": "image", "attrs": { "src": "files/vuota.png", "caption": null } },
        ] });
        let id = s.create_block("Architettura", Some(doc.clone()), false).unwrap();
        assert_eq!(found(&s, "codificatore"), [id.clone()]);
        assert_eq!(doc_to_plain_text(&doc), "Prima\nSchema del codificatore\n");
    }

    #[test]
    fn la_ricerca_segna_le_parole_trovate() {
        let s = store();
        let hit = &s.search("pytorch").unwrap()[0];
        assert!(hit.snippet.contains(&format!("{MARK_START}PyTorch{MARK_END}")), "{}", hit.snippet);
    }

    #[test]
    fn i_collegamenti_hanno_un_tipo_scelto_da_un_elenco_ampliabile() {
        let s = store();
        assert_eq!(s.kinds().unwrap(), DEFAULT_KINDS);
        assert_eq!(s.link_by_id("transformer-python").unwrap().kind, "implementation");
        s.set_link_kind("transformer-python", "  libreria ").unwrap();
        assert_eq!(s.link_by_id("transformer-python").unwrap().kind, "libreria");
        assert_eq!(s.kinds().unwrap().last().unwrap(), "libreria");
        s.set_link_kind("transformer-python", "").unwrap();
        assert_eq!(s.link_by_id("transformer-python").unwrap().kind, "");
        assert_eq!(s.load().unwrap().kinds.len(), 5);
        assert!(matches!(s.set_link_kind("nessuno", "x"), Err(Error::LinkNotFound(_))));
    }

    #[test]
    fn un_database_della_versione_precedente_viene_aggiornato() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("vecchio.db");
        {
            let conn = Connection::open(&path).unwrap();
            conn.execute_batch(SCHEMA).unwrap();
            conn.execute_batch(
                "PRAGMA user_version = 1;
                 INSERT INTO blocks VALUES ('a', 'Pagina', '{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\"}]}', 1, 0, 0);
                 INSERT INTO blocks VALUES ('b', '', '{\"type\":\"doc\",\"content\":[{\"type\":\"paragraph\",\"content\":[{\"type\":\"text\",\"text\":\"Vecchio testo\"}]}]}', 0, 0, 0);
                 INSERT INTO links VALUES ('l', 'b', 'a', 'vecchia prospettiva', 0);",
            )
            .unwrap();
        }
        let s = Store::open(&path).unwrap();
        assert_eq!(s.link_by_id("l").unwrap().kind, "");
        assert_eq!(found(&s, "vecchio"), ["b"]);
        assert_eq!(found(&s, "prospettiva"), ["b"]);
        assert_eq!(s.kinds().unwrap(), DEFAULT_KINDS);
        let version: i64 = s.conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, 13);
        // Le pagine dei database vecchi mostrano il testo e non il grafo, come prima.
        assert!(s.block("a").unwrap().show_text);
        assert!(!s.block("a").unwrap().show_graph);
        assert!(s.block("b").unwrap().show_title);
        assert_eq!(s.block("a").unwrap().title_doc, None);
        assert!(!s.block("a").unwrap().is_group);
        assert_eq!(s.block("a").unwrap().font, "");
        assert_eq!(s.block("a").unwrap().icon, "");
        assert_eq!(s.block("a").unwrap().cover, "");
        assert_eq!(s.link_by_id("l").unwrap().highlight, "");
        assert_eq!(s.block("a").unwrap().condition, None);
    }

    #[test]
    fn i_tipi_italiani_di_un_database_vecchio_diventano_inglesi() {
        let mut s = store();
        s.conn
            .execute_batch(
                "DELETE FROM link_kinds;
                 INSERT INTO link_kinds VALUES ('implementazione', 0), ('fondamento matematico', 1), ('esempio', 2),
                     ('parte di', 3), ('libreria', 4), ('part of', 5);
                 UPDATE links SET kind = 'parte di' WHERE id = 'transformer-python';
                 UPDATE links SET kind = 'fondamento matematico' WHERE id = 'transformer-matematica';
                 UPDATE links SET kind = 'libreria' WHERE id = 'transformer-reti-neurali';
                 ALTER TABLE blocks DROP COLUMN show_text;
                 ALTER TABLE blocks DROP COLUMN show_graph;
                 ALTER TABLE blocks DROP COLUMN show_title;
                 PRAGMA user_version = 8;",
            )
            .unwrap();
        let page = s.create_block("Esempi", None, true).unwrap();
        let rule = |kind: &str| Rule { not: false, test: Test::Linked { topic: String::new(), kind: kind.into() } };
        s.set_condition(&page, Some(&Condition { mode: Mode::Any, rules: vec![rule("esempio"), rule("libreria")] })).unwrap();
        s.migrate().unwrap();
        // I tipi iniziali diventano inglesi, nello stesso ordine; «part of» c'era già e non si ripete.
        assert_eq!(s.kinds().unwrap(), ["implementation", "foundation", "example", "libreria", "part of"]);
        assert_eq!(s.link_by_id("transformer-python").unwrap().kind, "part of");
        assert_eq!(s.link_by_id("transformer-matematica").unwrap().kind, "foundation");
        assert_eq!(s.link_by_id("transformer-reti-neurali").unwrap().kind, "libreria");
        let condition = s.block(&page).unwrap().condition.unwrap();
        assert_eq!(condition.rules, [rule("example"), rule("libreria")]);
    }

    #[test]
    fn i_tipi_si_rinominano_e_si_tolgono_con_ripristino() {
        let mut s = store();
        let page = s.create_block("Esempi", None, true).unwrap();
        let rule = |kind: &str| Rule { not: false, test: Test::Linked { topic: String::new(), kind: kind.into() } };
        s.set_condition(&page, Some(&Condition { mode: Mode::All, rules: vec![rule("example")] })).unwrap();

        // Rinomina: elenco, collegamenti e regole.
        s.rename_kind(" example ", "instance").unwrap();
        assert_eq!(s.kinds().unwrap(), ["implementation", "foundation", "instance", "part of"]);
        assert_eq!(s.link_by_id("transformer-machine-learning").unwrap().kind, "instance");
        assert_eq!(s.block(&page).unwrap().condition.unwrap().rules, [rule("instance")]);
        // Con il nome di un tipo che c'è già, i due tipi diventano uno.
        s.rename_kind("instance", "foundation").unwrap();
        assert_eq!(s.kinds().unwrap(), ["implementation", "foundation", "part of"]);
        assert_eq!(s.link_by_id("transformer-reti-neurali").unwrap().kind, "foundation");
        assert!(matches!(s.rename_kind("nessuno", "x"), Err(Error::KindNotFound(_))));
        assert!(matches!(s.rename_kind("foundation", "  "), Err(Error::EmptyKind)));

        // Eliminazione: i collegamenti restano senza tipo; il ripristino rimette tutto.
        let before = s.load().unwrap();
        let deleted = s.delete_kind("foundation").unwrap();
        assert_eq!(deleted.position, 1);
        assert_eq!(deleted.links.len(), 3);
        assert_eq!(s.kinds().unwrap(), ["implementation", "part of"]);
        assert_eq!(s.link_by_id("transformer-matematica").unwrap().kind, "");
        s.restore_kind(&deleted).unwrap();
        assert_eq!(s.load().unwrap(), before);
        assert!(matches!(s.delete_kind("nessuno"), Err(Error::KindNotFound(_))));
    }

    #[test]
    fn icona_e_copertina_della_pagina() {
        let s = Store::open_in_memory().unwrap();
        s.set_icon("python", " 🐍 ").unwrap();
        s.set_cover("python", "gradient:3").unwrap();
        let b = s.block("python").unwrap();
        assert_eq!((b.icon.as_str(), b.cover.as_str()), ("🐍", "gradient:3"));
        s.set_cover("python", "files/schema-1a2b3c4d.png").unwrap();
        assert_eq!(s.block("python").unwrap().cover, "files/schema-1a2b3c4d.png");
        s.set_icon("python", "👍🏽").unwrap();
        s.set_icon("python", "files/logo-1a2b3c4d.png").unwrap();
        assert_eq!(s.block("python").unwrap().icon, "files/logo-1a2b3c4d.png");
        for wrong in ["ciao", "files/../notes.db", "files/", "C:/logo.png"] {
            assert!(matches!(s.set_icon("python", wrong), Err(Error::InvalidIcon(_))), "{wrong}");
        }
        for wrong in ["gradient:0", "gradient:9", "files/../notes.db", "C:/immagine.png"] {
            assert!(matches!(s.set_cover("python", wrong), Err(Error::InvalidCover(_))), "{wrong}");
        }
        s.set_icon("python", "").unwrap();
        s.set_cover("python", "").unwrap();
        let b = s.block("python").unwrap();
        assert_eq!((b.icon.as_str(), b.cover.as_str()), ("", ""));
    }

    fn linked(topic: &str, kind: &str) -> Rule {
        Rule { not: false, test: Test::Linked { topic: topic.into(), kind: kind.into() } }
    }

    fn text(words: &str) -> Rule {
        Rule { not: false, test: Test::Text { words: words.into() } }
    }

    fn not(rule: Rule) -> Rule {
        Rule { not: true, ..rule }
    }

    /// Dati di esempio più due pagine, «Esame» e «Da studiare», e due blocchi:
    /// «Prodotto scalare» (Python, Matematica ed Esame) e «Liste» (Python e Da studiare).
    /// Restituisce l'archivio, i due blocchi e le due pagine.
    fn store_for_conditions() -> (Store, Id, Id, Id, Id) {
        let mut s = store();
        let exam = s.create_block("Esame", None, false).unwrap();
        let study = s.create_block("Da studiare", None, false).unwrap();
        let scalar = s.create_block("Prodotto scalare", None, false).unwrap();
        let l = s.link(&scalar, "matematica", "").unwrap().unwrap();
        s.set_link_kind(&l, "foundation").unwrap();
        let l = s.link(&scalar, "python", "").unwrap().unwrap();
        s.set_link_kind(&l, "implementation").unwrap();
        s.link(&scalar, &exam, "").unwrap();
        let lists = s.create_block("", Some(text_to_doc("Liste e dizionari")), false).unwrap();
        s.link(&lists, "python", "").unwrap();
        s.link(&lists, &study, "").unwrap();
        (s, scalar, lists, exam, study)
    }

    fn matching(s: &Store, mode: Mode, rules: Vec<Rule>) -> Vec<Id> {
        s.matching_blocks(&Condition { mode, rules }, "").unwrap()
    }

    #[test]
    fn le_condizioni_combinano_collegamenti_tipi_e_parole() {
        let (s, scalar, lists, exam, study) = store_for_conditions();
        let t = "transformer".to_string();
        // «Sia a Python sia a Matematica»: in ordine di titolo.
        assert_eq!(matching(&s, Mode::All, vec![linked("python", ""), linked("matematica", "")]), [scalar.clone(), t.clone()]);
        // Almeno una regola.
        assert_eq!(matching(&s, Mode::Any, vec![linked("matematica", ""), linked(&study, "")]), [lists.clone(), scalar.clone(), t.clone()]);
        // Un tipo di collegamento verso una pagina qualunque, o verso una pagina precisa.
        assert_eq!(matching(&s, Mode::All, vec![linked("", "implementation")]), [scalar.clone(), t.clone()]);
        assert_eq!(matching(&s, Mode::All, vec![linked("matematica", "implementation")]), Vec::<Id>::new());
        // Regole negate.
        assert_eq!(matching(&s, Mode::All, vec![linked("python", ""), not(linked(&exam, ""))]), [lists.clone(), t.clone()]);
        // Parole del testo, anche come inizio di parola e senza accenti.
        assert_eq!(matching(&s, Mode::All, vec![text("DIZIONAR")]), [lists.clone()]);
        assert_eq!(matching(&s, Mode::All, vec![text("attività"), linked("python", "")]), Vec::<Id>::new());
        // Le regole incomplete non contano; senza regole complete non si trova niente.
        assert_eq!(matching(&s, Mode::All, vec![linked(&exam, ""), text("  ")]), [scalar]);
        assert!(matching(&s, Mode::Any, vec![text("")]).is_empty());
        assert!(matching(&s, Mode::All, vec![]).is_empty());
    }

    #[test]
    fn una_pagina_dinamica_salva_la_condizione_e_non_trova_se_stessa() {
        let (mut s, scalar, _, exam, _) = store_for_conditions();
        let page = s.create_block("Per l'esame", None, true).unwrap();
        s.link(&page, &exam, "").unwrap();
        assert!(s.dynamic_blocks(&page).unwrap().is_empty());
        let condition = Condition { mode: Mode::All, rules: vec![linked(&exam, "")] };
        s.set_condition(&page, Some(&condition)).unwrap();
        assert_eq!(s.block(&page).unwrap().condition, Some(condition.clone()));
        assert_eq!(s.dynamic_blocks(&page).unwrap(), [scalar.clone()]);
        let data = s.load().unwrap();
        assert_eq!(data.dynamic[&page], [scalar.clone()]);
        assert_eq!(data.dynamic.len(), 1);
        // I risultati seguono le modifiche dei dati.
        s.link("transformer", &exam, "").unwrap();
        assert_eq!(s.dynamic_blocks(&page).unwrap(), [scalar, "transformer".to_string()]);
        // Senza condizione la pagina torna normale.
        s.set_condition(&page, None).unwrap();
        assert_eq!(s.block(&page).unwrap().condition, None);
        assert!(s.load().unwrap().dynamic.is_empty());
    }

    #[test]
    fn la_condizione_ha_un_json_stabile_e_una_descrizione() {
        let condition = Condition {
            mode: Mode::Any,
            rules: vec![linked("python", "implementation"), not(text("esame")), text(""), linked("", "")],
        };
        let json = serde_json::to_value(&condition).unwrap();
        assert_eq!(json["mode"], "any");
        assert_eq!(json["rules"][0], json!({ "not": false, "type": "linked", "topic": "python", "kind": "implementation" }));
        assert_eq!(json["rules"][1], json!({ "not": true, "type": "text", "words": "esame" }));
        let back: Condition = serde_json::from_value(json!({ "mode": "all", "rules": [{ "type": "text", "words": "x" }] })).unwrap();
        assert_eq!(back.rules, [text("x")]);
        assert_eq!(
            condition.describe(|id| format!("«{id}»")),
            "at least one of these rules: is linked to «python» with type “implementation”; \
             does not contain the words “esame”; is linked to any page"
        );
        assert_eq!(Condition { mode: Mode::All, rules: vec![text("  ")] }.describe(|id| id.to_string()), "no complete rule");
    }

    #[test]
    fn la_versione_12_trasforma_i_tag_in_collegamenti() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.db");
        let dynamic = {
            let s = Store::open(&path).unwrap();
            let dynamic = s.create_block("Da ripassare", None, false).unwrap();
            // Come in un database della versione 11: i tag in una tabella a parte e una regola sui tag.
            s.conn
                .execute_batch(
                    "CREATE TABLE block_tags (block_id TEXT NOT NULL, tag TEXT NOT NULL, PRIMARY KEY (block_id, tag));
                     INSERT INTO block_tags VALUES ('transformer', 'esame'), ('python', 'esame'), ('transformer', 'matematica');
                     ALTER TABLE blocks DROP COLUMN show_title;
                     PRAGMA user_version = 11;",
                )
                .unwrap();
            let condition = json!({ "mode": "any", "rules": [
                { "not": true, "type": "tag", "tag": "#Esame" },
                { "type": "tag", "tag": " # " },
                { "not": false, "type": "text", "words": "vettori" },
            ]});
            s.conn.execute("UPDATE blocks SET condition = ?1 WHERE id = ?2", params![condition.to_string(), dynamic]).unwrap();
            dynamic
        };
        let s = Store::open(&path).unwrap();
        let version: i64 = s.conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
        assert_eq!(version, 13);
        let table: Option<String> =
            s.conn.query_row("SELECT name FROM sqlite_master WHERE name = 'block_tags'", [], |r| r.get(0)).optional().unwrap();
        assert_eq!(table, None);
        // Il tag «esame» diventa una pagina nuova; «matematica» è la pagina che esiste già.
        let exam = s.resolve("esame").unwrap().id;
        assert!(s.link_between("transformer", &exam).is_ok());
        assert!(s.link_between("python", &exam).is_ok());
        assert!(s.link_between("transformer", "matematica").is_ok());
        // La regola sul tag diventa una regola sul collegamento; quella con il tag vuoto si toglie.
        let condition = s.block(&dynamic).unwrap().condition.unwrap();
        assert_eq!(condition.rules, [not(linked(&exam, "")), text("vettori")]);
        assert_eq!(normalize_tag("  #Da Studiare "), Some("da-studiare".to_string()));
    }

    #[test]
    fn le_evidenziazioni_restano_finche_il_passaggio_esiste() {
        let s = store();
        let block = s.block("transformer").unwrap();
        let python = s.link_by_id("transformer-python").unwrap();
        assert_eq!(python.highlight, "implementable in Python");
        assert!(!python.highlight_needs_review(&block));
        // Una modifica altrove non tocca l'evidenziazione.
        s.set_content("transformer", &text_to_doc(&format!("{} Aggiunta.", doc_to_text(&block.content)))).unwrap();
        assert!(!python.highlight_needs_review(&s.block("transformer").unwrap()));
        // Una modifica dentro il passaggio la rende «da rivedere», senza perdere il vecchio testo.
        s.set_content("transformer", &text_to_doc("Un Transformer si implementa con PyTorch.")).unwrap();
        let python = s.link_by_id("transformer-python").unwrap();
        assert_eq!(python.highlight, "implementable in Python");
        assert!(python.highlight_needs_review(&s.block("transformer").unwrap()));
        // Il nuovo passaggio deve comparire nel testo; il testo vuoto toglie l'evidenziazione.
        assert!(matches!(s.set_highlight(&python.id, "non c'è"), Err(Error::HighlightNotInText(_))));
        s.set_highlight(&python.id, "si implementa con PyTorch").unwrap();
        assert!(!s.link_by_id(&python.id).unwrap().highlight_needs_review(&s.block("transformer").unwrap()));
        s.set_highlight(&python.id, "").unwrap();
        assert_eq!(s.link_by_id(&python.id).unwrap().highlight, "");
    }

    #[test]
    fn il_testo_su_piu_righe_diventa_piu_paragrafi() {
        let doc = text_to_doc("prima\n\nterza");
        assert_eq!(doc["content"].as_array().unwrap().len(), 3);
        assert_eq!(doc_to_text(&doc), "prima\n\nterza");
    }

    #[test]
    fn il_testo_per_la_ricerca_separa_le_voci_di_un_elenco() {
        let s = store();
        let doc = json!({ "type": "doc", "content": [
            { "type": "bulletList", "content": [
                { "type": "listItem", "content": [{ "type": "paragraph", "content": [{ "type": "text", "text": "Il codice è testo" }] }] },
                { "type": "listItem", "content": [{ "type": "paragraph", "content": [
                    { "type": "text", "text": "PATH" }, { "type": "hardBreak" }, { "type": "text", "text": "variabile" },
                ] }] },
            ] },
        ] });
        assert_eq!(doc_to_text(&doc), "Il codice è testoPATHvariabile");
        assert_eq!(doc_to_plain_text(&doc), "Il codice è testo\nPATH\nvariabile");
        let id = s.create_block("", Some(doc), false).unwrap();
        assert_eq!(found(&s, "path"), [id.clone()]);
        assert_eq!(found(&s, "variabile"), [id]);
    }

    #[test]
    fn il_carattere_della_pagina_si_sceglie_fra_quelli_previsti() {
        let s = store();
        assert_eq!(s.block("python").unwrap().font, "");
        s.set_font("python", "serif").unwrap();
        assert_eq!(s.block("python").unwrap().font, "serif");
        assert_eq!(s.load().unwrap().blocks["python"].font, "serif");
        assert!(matches!(s.set_font("python", "comic"), Err(Error::UnknownFont(_))));
        s.set_font("python", "").unwrap();
        assert_eq!(s.block("python").unwrap().font, "");
    }

    #[test]
    fn la_pagina_puo_nascondere_il_testo_e_mostrare_il_grafo() {
        let mut s = store();
        let page = s.block("python").unwrap();
        assert!(page.show_text);
        assert!(!page.show_graph);
        s.set_show_text("python", false).unwrap();
        s.set_show_graph("python", true).unwrap();
        let page = &s.load().unwrap().blocks["python"];
        assert!(!page.show_text);
        assert!(page.show_graph);
        // Il testo nascosto resta salvato.
        assert_eq!(page.content, s.block("python").unwrap().content);
        assert!(matches!(s.set_show_text("nessuno", true), Err(Error::BlockNotFound(_))));
        // Le impostazioni tornano con il blocco eliminato e ripristinato.
        let deleted = s.delete_block("python").unwrap();
        s.restore_block(&deleted).unwrap();
        let page = s.block("python").unwrap();
        assert!(!page.show_text);
        assert!(page.show_graph);
    }

    #[test]
    fn un_blocco_puo_nascondere_il_titolo() {
        let mut s = store();
        assert!(s.block("transformer").unwrap().show_title);
        s.set_show_title("transformer", false).unwrap();
        let block = &s.load().unwrap().blocks["transformer"];
        assert!(!block.show_title);
        // Il titolo nascosto resta salvato.
        assert_eq!(block.title, "Transformer");
        // Almeno uno fra titolo e testo resta visibile.
        assert!(matches!(s.set_show_text("transformer", false), Err(Error::NothingToShow)));
        s.set_show_title("transformer", true).unwrap();
        s.set_show_text("transformer", false).unwrap();
        assert!(matches!(s.set_show_title("transformer", false), Err(Error::NothingToShow)));
        s.set_show_text("transformer", true).unwrap();
        s.set_show_title("transformer", false).unwrap();
        // L'impostazione torna con il blocco eliminato e ripristinato.
        let deleted = s.delete_block("transformer").unwrap();
        s.restore_block(&deleted).unwrap();
        assert!(!s.block("transformer").unwrap().show_title);
        // Un gruppo mostra sempre il titolo: diventando un gruppo, il blocco lo mostra di nuovo.
        s.set_group("transformer", true).unwrap();
        assert!(s.block("transformer").unwrap().show_title);
        assert!(matches!(s.set_show_title("transformer", false), Err(Error::GroupWithoutTitle)));
        assert!(matches!(s.set_show_title("nessuno", false), Err(Error::BlockNotFound(_))));
    }

    #[test]
    fn data_version_cambia_solo_per_le_modifiche_di_altri() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("notes.db");
        let app = Store::open(&path).unwrap();
        let before = app.data_version().unwrap();
        app.set_title("python", "Da questa connessione").unwrap();
        assert_eq!(app.data_version().unwrap(), before);
        let other = Store::open(&path).unwrap();
        other.set_title("python", "Da un altro programma").unwrap();
        assert_ne!(app.data_version().unwrap(), before);
    }

    #[test]
    fn il_json_ha_la_forma_usata_dall_interfaccia() {
        let s = store();
        let v = serde_json::to_value(s.load().unwrap()).unwrap();
        assert_eq!(v["links"]["transformer-python"]["topicId"], "python");
        assert_eq!(v["blocks"]["python"]["pinned"], true);
    }
}
