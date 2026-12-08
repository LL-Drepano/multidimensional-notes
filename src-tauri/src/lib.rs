//! App desktop: espone all'interfaccia le operazioni di `mdnotes-core`.
//!
//! I comandi sono funzioni sincrone, quindi Tauri li esegue uno alla volta
//! nell'ordine in cui arrivano dall'interfaccia.

use std::path::PathBuf;
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use mdnotes_core::export::{default_export_dir, export};
use mdnotes_core::import::ImportReport;
use mdnotes_core::{Condition, Data, SearchHit, Store, default_db_path};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};

struct AppState {
    store: Mutex<Store>,
    db_path: String,
    export_dir: PathBuf,
    /// Vero quando i dati sono cambiati dopo l'ultima esportazione.
    dirty: AtomicBool,
}

type CmdResult<T> = Result<T, String>;

fn with<T>(state: &State<AppState>, f: impl FnOnce(&mut Store) -> mdnotes_core::Result<T>) -> CmdResult<T> {
    let mut store = state.store.lock().map_err(|e| e.to_string())?;
    f(&mut store).map_err(|e| e.to_string())
}

/// Come `with`, per le operazioni che modificano i dati: segna che va rifatta l'esportazione.
fn modify<T>(state: &State<AppState>, f: impl FnOnce(&mut Store) -> mdnotes_core::Result<T>) -> CmdResult<T> {
    let result = with(state, f);
    state.dirty.store(true, Ordering::SeqCst);
    result
}

/// Esegue un'operazione che modifica i dati e restituisce tutti i dati aggiornati.
fn change(state: &State<AppState>, f: impl FnOnce(&mut Store) -> mdnotes_core::Result<()>) -> CmdResult<Data> {
    modify(state, |s| {
        f(s)?;
        s.load()
    })
}

#[derive(Serialize)]
struct Created {
    data: Data,
    id: String,
}

#[tauri::command]
fn load(state: State<AppState>) -> CmdResult<Data> {
    with(&state, |s| s.load())
}

#[tauri::command]
fn db_path(state: State<AppState>) -> String {
    state.db_path.clone()
}

#[tauri::command]
fn export_dir(state: State<AppState>) -> String {
    state.export_dir.display().to_string()
}

#[tauri::command]
fn create_page(state: State<AppState>, title: String) -> CmdResult<Created> {
    modify(&state, |s| {
        let id = s.create_block(&title, None, true)?;
        Ok(Created { data: s.load()?, id })
    })
}

#[tauri::command]
fn create_block_in(state: State<AppState>, topic_id: String) -> CmdResult<Data> {
    change(&state, |s| s.create_block_in(&topic_id).map(|_| ()))
}

#[tauri::command]
fn set_content(state: State<AppState>, id: String, content: Value) -> CmdResult<()> {
    modify(&state, |s| s.set_content(&id, &content))
}

#[tauri::command]
fn set_title(state: State<AppState>, id: String, title: String) -> CmdResult<()> {
    modify(&state, |s| s.set_title(&id, &title))
}

#[tauri::command]
fn set_font(state: State<AppState>, id: String, font: String) -> CmdResult<Data> {
    change(&state, |s| s.set_font(&id, &font))
}

#[tauri::command]
fn set_pinned(state: State<AppState>, id: String, pinned: bool) -> CmdResult<Data> {
    change(&state, |s| s.set_pinned(&id, pinned))
}

#[tauri::command]
fn link(state: State<AppState>, block_id: String, topic_id: String) -> CmdResult<Data> {
    change(&state, |s| s.link(&block_id, &topic_id, "").map(|_| ()))
}

#[tauri::command]
fn unlink(state: State<AppState>, link_id: String) -> CmdResult<Data> {
    change(&state, |s| s.unlink(&link_id))
}

#[tauri::command]
fn set_perspective(state: State<AppState>, link_id: String, perspective: String) -> CmdResult<()> {
    modify(&state, |s| s.set_perspective(&link_id, &perspective))
}

#[tauri::command]
fn set_link_kind(state: State<AppState>, link_id: String, kind: String) -> CmdResult<Data> {
    change(&state, |s| s.set_link_kind(&link_id, &kind))
}

#[tauri::command]
fn set_highlight(state: State<AppState>, link_id: String, highlight: String) -> CmdResult<Data> {
    change(&state, |s| s.set_highlight(&link_id, &highlight))
}

#[tauri::command]
fn add_tag(state: State<AppState>, block_id: String, tag: String) -> CmdResult<Data> {
    change(&state, |s| s.add_tag(&block_id, &tag).map(|_| ()))
}

#[tauri::command]
fn remove_tag(state: State<AppState>, block_id: String, tag: String) -> CmdResult<Data> {
    change(&state, |s| s.remove_tag(&block_id, &tag))
}

/// Come le modifiche di testo, non restituisce i dati: l'interfaccia applica
/// la condizione da sola, così si può scrivere nelle caselle senza interruzioni.
#[tauri::command]
fn set_condition(state: State<AppState>, id: String, condition: Option<Condition>) -> CmdResult<()> {
    modify(&state, |s| s.set_condition(&id, condition.as_ref()))
}

#[tauri::command]
fn dynamic_blocks(state: State<AppState>, page_id: String) -> CmdResult<Vec<String>> {
    with(&state, |s| s.dynamic_blocks(&page_id))
}

#[derive(Serialize)]
struct Imported {
    data: Data,
    report: ImportReport,
    /// Riassunto dell'importazione da mostrare all'utente.
    message: String,
}

#[tauri::command]
fn import_markdown(state: State<AppState>, dir: String) -> CmdResult<Imported> {
    modify(&state, |s| {
        let report = s.import_markdown(std::path::Path::new(&dir))?;
        Ok(Imported { data: s.load()?, message: report.summary(), report })
    })
}

#[tauri::command]
fn search(state: State<AppState>, query: String) -> CmdResult<Vec<SearchHit>> {
    with(&state, |s| s.search(&query))
}

#[tauri::command]
fn move_link(state: State<AppState>, link_id: String, direction: i64) -> CmdResult<Data> {
    change(&state, |s| s.move_link(&link_id, direction))
}

#[tauri::command]
fn delete_block(state: State<AppState>, id: String) -> CmdResult<Data> {
    change(&state, |s| s.delete_block(&id))
}

#[tauri::command]
fn reset_demo(state: State<AppState>) -> CmdResult<Data> {
    change(&state, |s| s.reset_demo())
}

/// Lavoro in sottofondo, una volta al secondo:
/// - se un altro programma (per esempio lo strumento `mdnotes` usato da
///   un'AI) ha modificato il database, avvisa l'interfaccia con l'evento
///   `data-changed`;
/// - se i dati sono cambiati, aggiorna la cartella di esportazione e
///   comunica l'esito con l'evento `export-done` (il messaggio di errore,
///   oppure `null`).
fn background_work(app: AppHandle) {
    std::thread::spawn(move || {
        let state = app.state::<AppState>();
        let version = || state.store.lock().ok().and_then(|s| s.data_version().ok());
        let mut last = version();
        let mut last_error: Option<String> = None;
        loop {
            let current = version();
            if current.is_some() && current != last {
                last = current;
                state.dirty.store(true, Ordering::SeqCst);
                let _ = app.emit("data-changed", ());
            }
            if state.dirty.swap(false, Ordering::SeqCst) {
                let data = state.store.lock().map_err(|e| e.to_string()).and_then(|s| s.load().map_err(|e| e.to_string()));
                let error = data.and_then(|d| export(&d, &state.export_dir).map_err(|e| e.to_string())).err();
                if let Some(e) = &error {
                    log::warn!("esportazione non riuscita: {e}");
                }
                if error != last_error {
                    let _ = app.emit("export-done", error.clone());
                    last_error = error;
                }
            }
            std::thread::sleep(Duration::from_secs(1));
        }
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Finestra di scelta della cartella da importare.
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            let path = default_db_path()?;
            let store = Store::open(&path)?;
            let export_dir = default_export_dir()?;
            log::info!("database: {}; esportazione: {}", path.display(), export_dir.display());
            app.manage(AppState {
                store: Mutex::new(store),
                db_path: path.display().to_string(),
                export_dir,
                // La prima esportazione avviene all'avvio.
                dirty: AtomicBool::new(true),
            });
            background_work(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load,
            db_path,
            export_dir,
            create_page,
            create_block_in,
            set_content,
            set_title,
            set_pinned,
            set_font,
            link,
            unlink,
            set_perspective,
            set_link_kind,
            set_highlight,
            add_tag,
            remove_tag,
            set_condition,
            dynamic_blocks,
            import_markdown,
            search,
            move_link,
            delete_block,
            reset_demo,
        ])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio dell'app");
}
