//! `mdnotes_for_AI`: strumento a riga di comando di Multidimensional Notes.
//!
//! Lavora sullo stesso database dell'app desktop e usa la stessa libreria,
//! quindi applica gli stessi controlli. Se l'app è aperta, mostra subito le
//! modifiche fatte con questo strumento.

use std::collections::HashSet;
use std::io::Read;
use std::path::PathBuf;
use std::process::ExitCode;

use clap::{Parser, Subcommand, ValueEnum};
use mdnotes_core::export::{default_export_dir, export};
use mdnotes_core::{
    Block, Condition, Error, Layout, MARK_END, MARK_START, Mode, Rule, Store, Test, default_db_path, doc_to_plain_text,
    doc_to_text, text_to_doc, visible_links,
};
use serde_json::{Value, json};

/// Reads and changes the notes of Multidimensional Notes.
///
/// BLOCK and TOPIC are the id of a block or its title (case does not
/// matter). Where a TEXT is required, "-" reads it from standard input; each
/// line becomes a paragraph.
#[derive(Parser)]
#[command(name = "mdnotes_for_AI", version)]
struct Cli {
    /// Database file (default: the one of the desktop app, or MDNOTES_DB).
    #[arg(long, global = true)]
    db: Option<PathBuf>,
    /// Prints the result as JSON.
    #[arg(long, global = true)]
    json: bool,
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Shows the path of the database.
    Path,
    /// Lists the pages (blocks with a title); * marks pinned blocks.
    Pages,
    /// Lists all blocks.
    List,
    /// Shows a block: text, perspectives, the blocks it contains and the blocks
    /// whose text refers to it.
    Show { block: String },
    /// Searches words in titles, main texts and perspectives. Each word can be
    /// the start of a word; case and accents do not matter; the most relevant
    /// results come first.
    Search { text: String },
    /// Lists the available link types.
    Kinds,
    /// Highlights, in the perspective of a topic, a passage of the main text of
    /// the block: TEXT must appear in the text ("" removes the highlight).
    Highlight { block: String, topic: String, text: String },
    /// Sets the type of the link between a block and a topic ("" removes it).
    /// A new type is added to the list.
    SetKind { block: String, topic: String, kind: String },
    /// Renames a link type, in the list, in the links and in the rules of
    /// dynamic pages. If NEW is already a type, the two types become one.
    RenameKind { old: String, new: String },
    /// Removes a link type from the list; the links that had it are left
    /// without a type.
    DeleteKind {
        name: String,
        /// Confirms the deletion.
        #[arg(long)]
        yes: bool,
    },
    /// Makes PAGE a dynamic page, which shows the blocks that match all the
    /// given rules (with --any, at least one). Replaces the previous
    /// condition. Each option can be repeated.
    Condition {
        page: String,
        /// The block only needs to match one rule.
        #[arg(long)]
        any: bool,
        /// The block is linked to TOPIC; with TOPIC=KIND, also with the type KIND.
        #[arg(long, value_name = "TOPIC[=KIND]")]
        linked: Vec<String>,
        /// The block is linked to any page with the type KIND.
        #[arg(long)]
        kind: Vec<String>,
        /// Title, main text or perspectives of the block contain all the words
        /// of TEXT (as in the search command).
        #[arg(long)]
        text: Vec<String>,
        /// Like --linked, but the block must NOT match the rule.
        #[arg(long, value_name = "TOPIC[=KIND]")]
        not_linked: Vec<String>,
        /// Like --kind, but the block must NOT match the rule.
        #[arg(long)]
        not_kind: Vec<String>,
        /// Like --text, but the block must NOT match the rule.
        #[arg(long)]
        not_text: Vec<String>,
        /// Removes the condition: PAGE becomes a normal page again.
        #[arg(long, conflicts_with_all = ["any", "linked", "kind", "text", "not_linked", "not_kind", "not_text"])]
        clear: bool,
    },
    /// Creates a page pinned in the sidebar.
    NewPage {
        title: String,
        /// Do not pin the page in the sidebar.
        #[arg(long)]
        unpinned: bool,
    },
    /// Creates a block at the end of the page of a topic.
    NewBlock {
        /// Topic in which to create the block.
        #[arg(long = "in")]
        topic: String,
        #[arg(long)]
        title: Option<String>,
        /// Main text.
        #[arg(long)]
        text: Option<String>,
        /// Additional text for the perspective of the topic.
        #[arg(long)]
        perspective: Option<String>,
        /// Type of the link to the topic.
        #[arg(long)]
        kind: Option<String>,
    },
    /// Replaces the main text of a block.
    SetText { block: String, text: String },
    /// Changes the title of a block (its heading level stays, bold and colors are removed).
    SetTitle { block: String, title: String },
    /// Links a block to a topic (at the end of its page). If the block is
    /// already linked and the page shows it only inside another block, it is
    /// shown directly on the page too.
    Link {
        block: String,
        topic: String,
        #[arg(long)]
        perspective: Option<String>,
        /// Link type.
        #[arg(long)]
        kind: Option<String>,
    },
    /// Removes a block from the page of a topic. The blocks that, after this,
    /// are no longer shown inside another block of a page leave that page too:
    /// for example the blocks that BLOCK showed inside itself in that page.
    /// A block shown directly on the page and also inside another block there
    /// stays only inside the other block.
    Unlink { block: String, topic: String },
    /// Replaces the additional text of the perspective of a topic.
    Perspective { block: String, topic: String, text: String },
    /// Pins a block in the sidebar.
    Pin { block: String },
    /// Unpins a block from the sidebar.
    Unpin { block: String },
    /// Moves a block by one place in the page of a topic.
    Move { block: String, topic: String, direction: Direction },
    /// In the page of TOPIC, BLOCK shows inside itself, indented, the blocks
    /// linked to it (the switch "Show its blocks here", which holds only for
    /// that page). Those blocks are also linked to the page.
    /// BLOCK must be linked to TOPIC and show its title.
    ShowBlocks { block: String, topic: String },
    /// In the page of TOPIC, BLOCK shows only its title and text. The blocks
    /// it showed inside itself there leave that page; they stay linked to BLOCK.
    HideBlocks { block: String, topic: String },
    /// Hides the title of a block in the pages where it appears: there it
    /// shows only its main text, always open, like the text of the page. The
    /// title stays saved and is still the name of the block. A block that
    /// shows its blocks in a page always shows its title.
    HideTitle { block: String },
    /// Shows again the title of a block in the pages where it appears.
    ShowTitle { block: String },
    /// Moves a block from the page of FROM to the page of TO (for example from
    /// a page into a block that shows its blocks there, or out of it), keeping its
    /// perspective, link type and highlighted passage. A block moved into
    /// another block stays linked to the pages where that block shows its
    /// blocks; it leaves the pages where it was shown only inside the block it
    /// left.
    MoveInto {
        block: String,
        from: String,
        to: String,
        /// Position in the page of TO, counting from 1 (default: at the end).
        #[arg(long)]
        position: Option<usize>,
    },
    /// Updates the export folder: one Markdown file per page and notes.json
    /// with all the data. The commands that change the notes already update
    /// it.
    Export {
        /// Folder to export to (default: the one of the app).
        #[arg(long)]
        dir: Option<PathBuf>,
    },
    /// Imports the Markdown files of a folder and its subfolders (for example
    /// exported from Notion or taken from Obsidian). Each file becomes a page
    /// and each section a block of the page; [[Page]] references and links to
    /// other .md files become links. A page with the same title as a file
    /// receives the new blocks; importing the same folder again creates no
    /// duplicates.
    Import { dir: PathBuf },
    /// Deletes a block from every page. A block that contains other blocks
    /// (blocks linked to it) cannot be deleted: remove them from it first.
    Delete {
        block: String,
        /// Confirms the deletion.
        #[arg(long)]
        yes: bool,
    },
}

#[derive(Clone, Copy, ValueEnum)]
enum Direction {
    Up,
    Down,
}

fn main() -> ExitCode {
    let cli = Cli::parse();
    match run(cli) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("error: {e}");
            ExitCode::FAILURE
        }
    }
}

type AnyResult<T> = Result<T, Box<dyn std::error::Error>>;

fn read_text(arg: &str) -> AnyResult<String> {
    if arg == "-" {
        let mut text = String::new();
        std::io::stdin().read_to_string(&mut text)?;
        Ok(text.trim_end_matches(['\r', '\n']).to_string())
    } else {
        Ok(arg.to_string())
    }
}

fn label(block: &Block) -> String {
    if !block.title.trim().is_empty() {
        return block.title.trim().to_string();
    }
    let text = doc_to_text(&block.content);
    let text = text.trim();
    if text.is_empty() {
        return "(empty block)".to_string();
    }
    let short: String = text.chars().take(50).collect();
    if short.len() < text.len() { format!("{short}…") } else { short }
}

/// Collegamento tra un blocco e un argomento, con un errore che usa i titoli.
fn linked(store: &Store, block: &Block, topic: &Block) -> AnyResult<mdnotes_core::Link> {
    store
        .link_between(&block.id, &topic.id)
        .map_err(|_| format!("“{}” is not linked to “{}”", label(block), label(topic)).into())
}

fn summary(block: &Block) -> Value {
    json!({
        "id": block.id, "title": block.title, "label": label(block), "pinned": block.pinned,
        "dynamic": block.condition.is_some(),
    })
}

/// Regola «collegato a» da TOPIC oppure TOPIC=KIND. Un titolo che contiene
/// «=» si trova comunque, perché si prova prima il testo intero.
fn linked_rule(store: &Store, spec: &str, not: bool) -> AnyResult<Rule> {
    let (topic, kind) = match store.resolve(spec) {
        Ok(b) => (b, String::new()),
        Err(Error::BlockNotFound(_)) if spec.contains('=') => {
            let (topic, kind) = spec.rsplit_once('=').unwrap_or((spec, ""));
            (store.resolve(topic)?, kind.trim().to_string())
        }
        Err(e) => return Err(e.into()),
    };
    Ok(Rule { not, test: Test::Linked { topic: topic.id, kind } })
}

/// Descrizione della condizione con i titoli delle pagine.
fn describe(store: &Store, condition: &Condition) -> String {
    condition.describe(|id| match store.block(id) {
        Ok(b) => format!("“{}”", label(&b)),
        Err(_) => format!("a deleted page [{id}]"),
    })
}

struct Out {
    json: bool,
}

impl Out {
    /// Stampa il JSON oppure il testo, secondo l'opzione --json.
    fn print(&self, value: Value, text: impl FnOnce() -> String) {
        if self.json {
            println!("{}", serde_json::to_string_pretty(&value).unwrap_or_default());
        } else {
            println!("{}", text());
        }
    }

    fn done(&self, message: &str, value: Value) {
        self.print(json!({ "ok": true, "message": message, "result": value }), || message.to_string());
    }
}

fn run(cli: Cli) -> AnyResult<()> {
    // Con --db l'esportazione va accanto a quel database, come con MDNOTES_DB.
    let export_dir = match (std::env::var_os("MDNOTES_EXPORT"), &cli.db) {
        (Some(dir), _) => PathBuf::from(dir),
        (None, Some(db)) => db.parent().map(|p| p.join("export")).unwrap_or_else(|| PathBuf::from("export")),
        (None, None) => default_export_dir()?,
    };
    let path = match cli.db {
        Some(p) => p,
        None => default_db_path()?,
    };
    // Immagini e copertine: l'esportazione le copia accanto ai file Markdown.
    let files_dir = mdnotes_core::files::files_dir(&path);
    let out = Out { json: cli.json };
    if let Command::Path = cli.command {
        out.print(
            json!({ "path": path.display().to_string(), "export": export_dir.display().to_string() }),
            || format!("{}\nexport: {}", path.display(), export_dir.display()),
        );
        return Ok(());
    }
    let mut store = Store::open(&path)?;
    let modifies = !matches!(
        cli.command,
        Command::Pages
            | Command::List
            | Command::Show { .. }
            | Command::Search { .. }
            | Command::Kinds
            | Command::Export { .. }
    );

    match cli.command {
        Command::Path => unreachable!(),
        Command::Pages | Command::List => {
            let only_pages = matches!(cli.command, Command::Pages);
            let mut blocks: Vec<Block> = store
                .load()?
                .blocks
                .into_values()
                .filter(|b| !only_pages || !b.title.trim().is_empty())
                .collect();
            blocks.sort_by_key(|b| label(b).to_lowercase());
            out.print(Value::Array(blocks.iter().map(summary).collect()), || {
                blocks
                    .iter()
                    .map(|b| {
                        let dynamic = if b.condition.is_some() { "  (dynamic page)" } else { "" };
                        format!("{} {}  [{}]{dynamic}", if b.pinned { "*" } else { " " }, label(b), b.id)
                    })
                    .collect::<Vec<_>>()
                    .join("\n")
            });
        }
        Command::Show { block } => {
            let b = store.resolve(&block)?;
            let data = store.load()?;
            let title_of = |id: &str| data.blocks.get(id).map(label).unwrap_or_default();
            let perspectives: Vec<Value> = store
                .links_of_block(&b.id)?
                .iter()
                .map(|l| {
                    json!({
                        "topicId": l.topic_id, "topic": title_of(&l.topic_id), "kind": l.kind,
                        "perspective": l.perspective, "highlight": l.highlight,
                        "highlightNeedsReview": l.highlight_needs_review(&b),
                    })
                })
                .collect();
            // I blocchi che la pagina mostra dentro un altro blocco sono collegati anche alla pagina.
            let data = store.load()?;
            let visible: HashSet<&str> = visible_links(&data, &b.id).iter().map(|l| l.block_id.as_str()).collect();
            let inside = Layout::new(&data).inside(&b.id);
            let children: Vec<Value> = store
                .links_of_topic(&b.id)?
                .iter()
                .map(|l| {
                    json!({
                        "blockId": l.block_id, "block": title_of(&l.block_id), "perspective": l.perspective,
                        "shownInside": !visible.contains(l.block_id.as_str()), "showsBlocks": l.show_blocks,
                        "alsoInside": visible.contains(l.block_id.as_str()) && inside.set.contains(&l.block_id),
                    })
                })
                .collect();
            let text = doc_to_plain_text(&b.content);
            let found: Vec<Value> = store
                .dynamic_blocks(&b.id)?
                .iter()
                .map(|id| json!({ "blockId": id, "block": title_of(id) }))
                .collect();
            let mentions: Vec<Value> = store
                .mentions_of(&b.id)?
                .iter()
                .map(|m| json!({ "blockId": m.id, "block": label(m) }))
                .collect();
            let condition_text = b.condition.as_ref().map(|c| describe(&store, c));
            let value = json!({
                "id": b.id, "title": b.title, "pinned": b.pinned, "showTitle": b.show_title,
                "text": text,
                "perspectives": perspectives, "blocks": children,
                "condition": b.condition, "conditionText": condition_text, "found": found, "mentionedIn": mentions,
            });
            out.print(value, || {
                let mut s = format!(
                    "{}  [{}]{}{}\n",
                    label(&b),
                    b.id,
                    if b.pinned { "  (pinned)" } else { "" },
                    if b.show_title { "" } else { "  (title hidden in pages)" }
                );
                if let Some(condition) = &condition_text {
                    s += &format!("Dynamic page. Condition: {condition}.\n");
                }
                s += "\nMain text:\n";
                for line in text.lines() {
                    s += &format!("  {line}\n");
                }
                s += "\nPerspectives (topics it is linked to):\n";
                if perspectives.is_empty() {
                    s += "  none\n";
                }
                for p in &perspectives {
                    let kind = p["kind"].as_str().unwrap_or("");
                    let kind = if kind.is_empty() { String::new() } else { format!(" ({kind})") };
                    s += &format!(
                        "  - {}{kind} [{}]: {}\n",
                        p["topic"].as_str().unwrap_or(""),
                        p["topicId"].as_str().unwrap_or(""),
                        p["perspective"].as_str().unwrap_or("")
                    );
                    let highlight = p["highlight"].as_str().unwrap_or("");
                    if !highlight.is_empty() {
                        let review = if p["highlightNeedsReview"].as_bool() == Some(true) {
                            " (to review: no longer in the main text)"
                        } else {
                            ""
                        };
                        s += &format!("      highlighted: “{highlight}”{review}\n");
                    }
                }
                if b.condition.is_some() {
                    s += "\nBlocks found by the condition:\n";
                    if found.is_empty() {
                        s += "  none\n";
                    }
                    for (i, f) in found.iter().enumerate() {
                        s += &format!("  {}. {} [{}]\n", i + 1, f["block"].as_str().unwrap_or(""), f["blockId"].as_str().unwrap_or(""));
                    }
                }
                s += if b.condition.is_some() { "\nBlocks linked by hand:\n" } else { "\nBlocks on this page:\n" };
                if children.is_empty() {
                    s += "  none\n";
                }
                for (i, c) in children.iter().enumerate() {
                    let inside = if c["shownInside"].as_bool() == Some(true) {
                        "  (shown inside another block)"
                    } else if c["alsoInside"].as_bool() == Some(true) {
                        "  (shown here and also inside another block)"
                    } else {
                        ""
                    };
                    let shows = if c["showsBlocks"].as_bool() == Some(true) { "  (shows its blocks here)" } else { "" };
                    s += &format!(
                        "  {}. {} [{}]{inside}{shows}\n",
                        i + 1,
                        c["block"].as_str().unwrap_or(""),
                        c["blockId"].as_str().unwrap_or("")
                    );
                }
                if !mentions.is_empty() {
                    s += "\nMentioned in (blocks whose title or text refers to this one):\n";
                    for m in &mentions {
                        s += &format!("  - {} [{}]\n", m["block"].as_str().unwrap_or(""), m["blockId"].as_str().unwrap_or(""));
                    }
                }
                s.trim_end().to_string()
            });
        }
        Command::Search { text } => {
            let hits = store.search(&text)?;
            let plain = |snippet: &str| snippet.replace(MARK_START, "[").replace(MARK_END, "]");
            let value = hits
                .iter()
                .map(|h| {
                    let mut v = summary(&h.block);
                    v["snippet"] = json!(plain(&h.snippet));
                    v
                })
                .collect();
            out.print(Value::Array(value), || {
                if hits.is_empty() {
                    return format!("No block contains “{text}”.");
                }
                hits.iter()
                    .map(|h| format!("{}  [{}]\n    {}", label(&h.block), h.block.id, plain(&h.snippet).replace('\n', " ")))
                    .collect::<Vec<_>>()
                    .join("\n")
            });
        }
        Command::Highlight { block, topic, text } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            let link = linked(&store, &b, &t)?;
            let text = read_text(&text)?;
            store.set_highlight(&link.id, &text)?;
            let message = if text.is_empty() {
                format!("Removed the highlight of the “{}” perspective of “{}”.", label(&t), label(&b))
            } else {
                format!("In the “{}” perspective of “{}”, “{text}” is highlighted.", label(&t), label(&b))
            };
            out.done(&message, Value::Null);
        }
        Command::Kinds => {
            let kinds = store.kinds()?;
            out.print(json!(kinds), || kinds.join("\n"));
        }
        Command::SetKind { block, topic, kind } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            let link = linked(&store, &b, &t)?;
            store.set_link_kind(&link.id, &kind)?;
            let message = if kind.trim().is_empty() {
                format!("Removed the type of the link between “{}” and “{}”.", label(&b), label(&t))
            } else {
                format!("The link between “{}” and “{}” has the type “{}”.", label(&b), label(&t), kind.trim())
            };
            out.done(&message, Value::Null);
        }
        Command::RenameKind { old, new } => {
            store.rename_kind(&old, &new)?;
            out.done(&format!("Link type “{}” renamed to “{}”.", old.trim(), new.trim()), Value::Null);
        }
        Command::DeleteKind { name, yes } => {
            if !yes {
                return Err(format!("to delete the link type “{}”, add --yes", name.trim()).into());
            }
            let deleted = store.delete_kind(&name)?;
            out.done(
                &format!("Link type “{}” deleted; {} links are now without a type.", deleted.name, deleted.links.len()),
                serde_json::to_value(&deleted)?,
            );
        }
        Command::Condition { page, any, linked, kind, text, not_linked, not_kind, not_text, clear } => {
            let p = store.resolve(&page)?;
            if clear {
                store.set_condition(&p.id, None)?;
                out.done(&format!("“{}” is a normal page again.", label(&p)), Value::Null);
            } else {
                let mut rules = Vec::new();
                for (specs, not) in [(&linked, false), (&not_linked, true)] {
                    for spec in specs {
                        rules.push(linked_rule(&store, spec, not)?);
                    }
                }
                for (values, not, make) in [
                    (&kind, false, (|k| Test::Linked { topic: String::new(), kind: k }) as fn(String) -> Test),
                    (&not_kind, true, |k| Test::Linked { topic: String::new(), kind: k }),
                    (&text, false, |w| Test::Text { words: w }),
                    (&not_text, true, |w| Test::Text { words: w }),
                ] {
                    for v in values {
                        let test = make(v.trim().to_string());
                        if !test.is_complete() {
                            return Err(format!("the rule “{v}” is empty").into());
                        }
                        rules.push(Rule { not, test });
                    }
                }
                if rules.is_empty() {
                    return Err("give at least one rule (--linked, --kind, --text or the --not-… forms) or --clear".into());
                }
                let condition = Condition { mode: if any { Mode::Any } else { Mode::All }, rules };
                store.set_condition(&p.id, Some(&condition))?;
                let found = store.dynamic_blocks(&p.id)?;
                out.done(
                    &format!(
                        "“{}” is a dynamic page. Condition: {}. Blocks found: {}.",
                        label(&p),
                        describe(&store, &condition),
                        found.len()
                    ),
                    json!({ "id": p.id, "found": found }),
                );
            }
        }
        Command::NewPage { title, unpinned } => {
            let id = store.create_block(&title, None, !unpinned)?;
            out.done(&format!("Page “{title}” created [{id}]."), json!({ "id": id }));
        }
        Command::NewBlock { topic, title, text, perspective, kind } => {
            let topic = store.resolve(&topic)?;
            let content = text.as_deref().map(read_text).transpose()?.map(|t| text_to_doc(&t));
            let id = store.create_block(title.as_deref().unwrap_or(""), content, false)?;
            let perspective = perspective.as_deref().map(read_text).transpose()?.unwrap_or_default();
            if let Some(link_id) = store.link(&id, &topic.id, &perspective)?
                && let Some(kind) = &kind
            {
                store.set_link_kind(&link_id, kind)?;
            }
            out.done(&format!("Block created [{id}] in the page “{}”.", label(&topic)), json!({ "id": id }));
        }
        Command::SetText { block, text } => {
            let b = store.resolve(&block)?;
            store.set_content(&b.id, &text_to_doc(&read_text(&text)?))?;
            out.done(&format!("Text of “{}” updated.", label(&b)), json!({ "id": b.id }));
        }
        Command::SetTitle { block, title } => {
            let b = store.resolve(&block)?;
            store.set_title(&b.id, &title)?;
            out.done(&format!("Title updated: “{title}”."), json!({ "id": b.id }));
        }
        Command::Link { block, topic, perspective, kind } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            let perspective = perspective.as_deref().map(read_text).transpose()?.unwrap_or_default();
            match store.link(&b.id, &t.id, &perspective)? {
                Some(id) => {
                    if let Some(kind) = &kind {
                        store.set_link_kind(&id, kind)?;
                    }
                    out.done(&format!("“{}” linked to “{}”.", label(&b), label(&t)), json!({ "linkId": id }))
                }
                // Un blocco che la pagina mostrava solo dentro un altro blocco ora si vede anche direttamente.
                None if store.link_between(&b.id, &t.id)?.direct => out.done(
                    &format!("“{}” was already linked to “{}”: it is shown directly on that page too.", label(&b), label(&t)),
                    Value::Null,
                ),
                None => out.done(&format!("“{}” was already linked to “{}”.", label(&b), label(&t)), Value::Null),
            }
        }
        Command::Unlink { block, topic } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            let link = linked(&store, &b, &t)?;
            let removed = store.unlink(&link.id)?;
            if removed.is_empty() {
                out.done(
                    &format!("“{}” is no longer shown directly on the page “{}”: it stays inside another block there.", label(&b), label(&t)),
                    json!({ "removedLinks": 0 }),
                );
                return Ok(());
            }
            let others = removed.len().saturating_sub(1);
            let also = match others {
                0 => String::new(),
                1 => " One more link was removed: a block no longer shown inside another block.".to_string(),
                n => format!(" {n} more links were removed: blocks no longer shown inside another block."),
            };
            out.done(&format!("“{}” removed from the page “{}”.{also}", label(&b), label(&t)), json!({ "removedLinks": removed.len() }));
        }
        Command::Perspective { block, topic, text } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            let link = linked(&store, &b, &t)?;
            store.set_perspective(&link.id, &read_text(&text)?)?;
            out.done(&format!("“{}” perspective of “{}” updated.", label(&t), label(&b)), Value::Null);
        }
        Command::Pin { block } => {
            let b = store.resolve(&block)?;
            store.set_pinned(&b.id, true)?;
            out.done(&format!("“{}” pinned in the sidebar.", label(&b)), Value::Null);
        }
        Command::Unpin { block } => {
            let b = store.resolve(&block)?;
            store.set_pinned(&b.id, false)?;
            out.done(&format!("“{}” unpinned from the sidebar.", label(&b)), Value::Null);
        }
        Command::ShowBlocks { block, topic } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            linked(&store, &b, &t)?;
            store.set_show_blocks_in(&b.id, &t.id, true)?;
            out.done(&format!("“{}” now shows its blocks in the page “{}”.", label(&b), label(&t)), Value::Null);
        }
        Command::HideBlocks { block, topic } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            linked(&store, &b, &t)?;
            let removed = store.set_show_blocks_in(&b.id, &t.id, false)?;
            out.done(
                &format!(
                    "“{}” now shows only its title and text in the page “{}”; {} links to the page removed.",
                    label(&b),
                    label(&t),
                    removed.len()
                ),
                json!({ "removedLinks": removed.len() }),
            );
        }
        Command::HideTitle { block } => {
            let b = store.resolve(&block)?;
            store.set_show_title(&b.id, false)?;
            out.done(&format!("“{}” now shows only its text in pages.", label(&b)), Value::Null);
        }
        Command::ShowTitle { block } => {
            let b = store.resolve(&block)?;
            store.set_show_title(&b.id, true)?;
            out.done(&format!("“{}” shows its title again in pages.", label(&b)), Value::Null);
        }
        Command::MoveInto { block, from, to, position } => {
            let b = store.resolve(&block)?;
            let f = store.resolve(&from)?;
            let t = store.resolve(&to)?;
            let link = linked(&store, &b, &f)?;
            store.move_link_into(&link.id, &t.id, position.map_or(usize::MAX, |p| p.saturating_sub(1)))?;
            out.done(&format!("“{}” moved from “{}” to “{}”.", label(&b), label(&f), label(&t)), Value::Null);
        }
        Command::Move { block, topic, direction } => {
            let b = store.resolve(&block)?;
            let t = store.resolve(&topic)?;
            let link = linked(&store, &b, &t)?;
            store.move_link(&link.id, if matches!(direction, Direction::Up) { -1 } else { 1 })?;
            out.done(&format!("“{}” moved in the page “{}”.", label(&b), label(&t)), Value::Null);
        }
        Command::Delete { block, yes } => {
            let b = store.resolve(&block)?;
            if !yes {
                return Err(format!("to delete “{}” from every page, add --yes", label(&b)).into());
            }
            store.delete_block(&b.id)?;
            out.done(&format!("“{}” deleted.", label(&b)), Value::Null);
        }
        Command::Import { dir } => {
            let report = store.import_markdown(&dir, Some(&files_dir))?;
            out.done(&report.summary(), serde_json::to_value(&report)?);
        }
        Command::Export { dir } => {
            let dir = dir.unwrap_or(export_dir.clone());
            let pages = export(&store.load()?, &dir, Some(&files_dir))?;
            out.done(
                &format!("Exported {pages} pages to {}.", dir.display()),
                json!({ "dir": dir.display().to_string(), "pages": pages }),
            );
        }
    }
    // Dopo una modifica la cartella di esportazione resta aggiornata anche se l'app è chiusa.
    if modifies && let Err(e) = store.load().map_err(|e| e.to_string()).and_then(|d| export(&d, &export_dir, Some(&files_dir)).map_err(|e| e.to_string())) {
        eprintln!("warning: export to {} failed: {e}", export_dir.display());
    }
    Ok(())
}
