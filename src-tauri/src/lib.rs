//! App desktop: espone all'interfaccia le operazioni di `mdnotes-core`.
//!
//! I comandi sono funzioni sincrone, quindi Tauri li esegue uno alla volta
//! nell'ordine in cui arrivano dall'interfaccia.

use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use mdnotes_core::export::{default_export_dir, export};
use mdnotes_core::files;
use mdnotes_core::import::ImportReport;
use mdnotes_core::{Condition, Data, DeletedBlock, DeletedKind, Link, SearchHit, Store, default_db_path};
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};

struct AppState {
    store: Mutex<Store>,
    db_path: String,
    export_dir: PathBuf,
    /// Cartella delle immagini e delle copertine, accanto al database.
    files_dir: PathBuf,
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

/// Crea un blocco vuoto nella pagina dell'argomento: in fondo, oppure nella
/// posizione indicata (contando da 0). Restituisce i dati e il nuovo blocco.
#[tauri::command]
fn create_block_in(state: State<AppState>, topic_id: String, position: Option<usize>) -> CmdResult<Created> {
    modify(&state, |s| {
        let id = s.create_block_in(&topic_id)?;
        if let Some(position) = position {
            let link = s.link_between(&id, &topic_id)?;
            s.move_link_to(&link.id, position)?;
        }
        Ok(Created { data: s.load()?, id })
    })
}

#[tauri::command]
fn set_content(state: State<AppState>, id: String, content: Value) -> CmdResult<()> {
    modify(&state, |s| s.set_content(&id, &content))
}

#[tauri::command]
fn set_title_doc(state: State<AppState>, id: String, doc: Value) -> CmdResult<()> {
    modify(&state, |s| s.set_title_doc(&id, &doc))
}

/// Dati dopo una modifica che ha tolto dei collegamenti, con i collegamenti
/// tolti, che `restore_links` rimette.
#[derive(Serialize)]
struct Removed {
    data: Data,
    removed: Vec<Link>,
}

/// Interruttore «Show its blocks here» del blocco nella pagina dell'argomento del collegamento.
#[tauri::command]
fn set_show_blocks(state: State<AppState>, link_id: String, show: bool) -> CmdResult<Removed> {
    modify(&state, |s| {
        let removed = s.set_show_blocks(&link_id, show)?;
        Ok(Removed { data: s.load()?, removed })
    })
}

#[tauri::command]
fn set_font(state: State<AppState>, id: String, font: String) -> CmdResult<Data> {
    change(&state, |s| s.set_font(&id, &font))
}

#[tauri::command]
fn set_icon(state: State<AppState>, id: String, icon: String) -> CmdResult<Data> {
    change(&state, |s| s.set_icon(&id, &icon))
}

#[tauri::command]
fn set_cover(state: State<AppState>, id: String, cover: String) -> CmdResult<Data> {
    change(&state, |s| s.set_cover(&id, &cover))
}

/// Salva nella cartella dei file un file incollato o trascinato nell'app.
/// I byte arrivano così come sono, senza essere trasformati in JSON; il nome
/// originale arriva nell'intestazione `x-file-name`, codificato come in un URL.
/// Restituisce il nome del file salvato.
#[tauri::command]
fn save_file(state: State<AppState>, request: tauri::ipc::Request) -> CmdResult<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("the file did not arrive".into());
    };
    let name = request.headers().get("x-file-name").and_then(|v| v.to_str().ok()).map(decode).unwrap_or_default();
    files::save(&state.files_dir, &name, bytes).map_err(|e| e.to_string())
}

/// Copia nella cartella dei file un file scelto sul disco; restituisce il nome del file copiato.
#[tauri::command]
fn copy_file(state: State<AppState>, path: String) -> CmdResult<String> {
    files::copy(&state.files_dir, Path::new(&path)).map_err(|e| e.to_string())
}

/// Decodifica le sequenze `%XX` di un URL.
fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = bytes.get(i + 1..i + 3).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
        match (bytes[i], hex) {
            (b'%', Some(byte)) => {
                out.push(byte);
                i += 3;
            }
            (byte, _) => {
                out.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Risposta del protocollo `mdfile`, con cui l'interfaccia mostra i file
/// della cartella dei file: `http://mdfile.localhost/<nome>` in Windows.
fn serve_file(dir: &Path, request: &tauri::http::Request<Vec<u8>>) -> tauri::http::Response<Vec<u8>> {
    let name = decode(request.uri().path().trim_start_matches('/'));
    let found = files::is_safe_name(&name).then(|| std::fs::read(dir.join(&name)).ok()).flatten();
    let builder = tauri::http::Response::builder().header("Access-Control-Allow-Origin", "*");
    let response = match found {
        Some(bytes) => builder.header("Content-Type", files::mime_type(&name)).body(bytes),
        None => builder.status(404).body(Vec::new()),
    };
    response.unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
}

#[tauri::command]
fn set_pinned(state: State<AppState>, id: String, pinned: bool) -> CmdResult<Data> {
    change(&state, |s| s.set_pinned(&id, pinned))
}

#[tauri::command]
fn set_show_text(state: State<AppState>, id: String, show: bool) -> CmdResult<Data> {
    change(&state, |s| s.set_show_text(&id, show))
}

#[tauri::command]
fn set_show_title(state: State<AppState>, id: String, show: bool) -> CmdResult<Data> {
    change(&state, |s| s.set_show_title(&id, show))
}

#[tauri::command]
fn set_show_graph(state: State<AppState>, id: String, show: bool) -> CmdResult<Data> {
    change(&state, |s| s.set_show_graph(&id, show))
}

#[tauri::command]
fn link(state: State<AppState>, block_id: String, topic_id: String) -> CmdResult<Data> {
    change(&state, |s| s.link(&block_id, &topic_id, "").map(|_| ()))
}

/// Crea una pagina con il titolo indicato e vi collega il blocco («Create block» di «Add link»).
#[tauri::command]
fn link_to_new_page(state: State<AppState>, block_id: String, title: String) -> CmdResult<Created> {
    modify(&state, |s| {
        let id = s.link_to_new_page(&block_id, &title)?;
        Ok(Created { data: s.load()?, id })
    })
}

/// Toglie il blocco dagli argomenti indicati (la pagina e i blocchi della
/// pagina che lo contengono) e, dalle pagine, i blocchi che così non si vedono
/// più dentro un altro blocco.
#[tauri::command]
fn remove_from_page(state: State<AppState>, block_id: String, topic_ids: Vec<String>) -> CmdResult<Removed> {
    modify(&state, |s| {
        let links: Vec<Link> = topic_ids.iter().filter_map(|t| s.link_between(&block_id, t).ok()).collect();
        let ids: Vec<&str> = links.iter().map(|l| l.id.as_str()).collect();
        let removed = s.remove_links(&ids)?;
        Ok(Removed { data: s.load()?, removed })
    })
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
        let report = s.import_markdown(std::path::Path::new(&dir), Some(&state.files_dir))?;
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

/// Dati dopo l'eliminazione di un blocco, con quello che serve per ripristinarlo.
#[derive(Serialize)]
struct Deleted {
    data: Data,
    deleted: DeletedBlock,
}

#[tauri::command]
fn move_link_to(state: State<AppState>, link_id: String, position: usize) -> CmdResult<Data> {
    change(&state, |s| s.move_link_to(&link_id, position))
}

#[derive(Serialize)]
struct DeletedKindResult {
    data: Data,
    deleted: DeletedKind,
}

#[tauri::command]
fn rename_kind(state: State<AppState>, old: String, new: String) -> CmdResult<Data> {
    change(&state, |s| s.rename_kind(&old, &new))
}

#[tauri::command]
fn delete_kind(state: State<AppState>, name: String) -> CmdResult<DeletedKindResult> {
    modify(&state, |s| {
        let deleted = s.delete_kind(&name)?;
        Ok(DeletedKindResult { data: s.load()?, deleted })
    })
}

#[tauri::command]
fn restore_kind(state: State<AppState>, deleted: DeletedKind) -> CmdResult<Data> {
    change(&state, |s| s.restore_kind(&deleted))
}

#[tauri::command]
fn move_link_into(state: State<AppState>, link_id: String, topic_id: String, position: usize) -> CmdResult<Data> {
    change(&state, |s| s.move_link_into(&link_id, &topic_id, position))
}

#[tauri::command]
fn delete_block(state: State<AppState>, id: String) -> CmdResult<Deleted> {
    modify(&state, |s| {
        let deleted = s.delete_block(&id)?;
        Ok(Deleted { data: s.load()?, deleted })
    })
}

#[tauri::command]
fn restore_block(state: State<AppState>, deleted: DeletedBlock) -> CmdResult<Data> {
    change(&state, |s| s.restore_block(&deleted))
}

#[tauri::command]
fn restore_links(state: State<AppState>, links: Vec<Link>) -> CmdResult<Data> {
    change(&state, |s| s.restore_links(&links))
}

/// Lampeggio del cursore di testo (impostazione «Blinking cursor» dell'interfaccia, src/caretBlink.ts). Su Linux
/// WebKitGTK segue l'impostazione `gtk-cursor-blink` di GTK, che qui cambia solo per questa app; su Windows basta il
/// CSS `caret-animation`, e il comando non fa niente.
#[tauri::command]
fn set_caret_blink(app: tauri::AppHandle, blink: bool) {
    #[cfg(target_os = "linux")]
    {
        use gtk::prelude::ObjectExt;
        let _ = app.run_on_main_thread(move || {
            if let Some(settings) = gtk::Settings::default() {
                settings.set_property("gtk-cursor-blink", blink);
            }
        });
    }
    #[cfg(not(target_os = "linux"))]
    let _ = (app, blink);
}

#[tauri::command]
fn reset_demo(state: State<AppState>) -> CmdResult<Data> {
    change(&state, |s| s.reset_demo())
}

/// Lavoro in sottofondo, una volta al secondo:
/// - se un altro programma (per esempio lo strumento `mdnotes_for_AI` usato da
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
                let error =
                    data.and_then(|d| export(&d, &state.export_dir, Some(&state.files_dir)).map_err(|e| e.to_string())).err();
                if let Some(e) = &error {
                    log::warn!("export failed: {e}");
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
/// Posizione e grandezza di una finestra (x, y, larghezza, altezza) portate
/// dentro un'area dello schermo: la finestra si rimpicciolisce se è più
/// grande dell'area, poi si sposta quanto basta per starci dentro.
fn fit_inside(window: (i32, i32, u32, u32), area: (i32, i32, u32, u32)) -> (i32, i32, u32, u32) {
    let (x, y, width, height) = window;
    let (ax, ay, aw, ah) = area;
    let (width, height) = (width.min(aw), height.min(ah));
    let x = x.clamp(ax, ax + (aw - width) as i32);
    let y = y.clamp(ay, ay + (ah - height) as i32);
    (x, y, width, height)
}

/// All'avvio la finestra sta dentro l'area di lavoro dello schermo, cioè
/// senza la barra delle applicazioni: altrimenti la parte bassa della pagina,
/// e con lei i menu che vi si aprono, poteva finire sotto la barra
/// (segnalazione dell'utente del 13 dicembre 2026).
fn keep_inside_work_area(window: &tauri::WebviewWindow) {
    let (Ok(Some(monitor)), Ok(position), Ok(size)) = (window.current_monitor(), window.outer_position(), window.outer_size()) else {
        return;
    };
    let area = monitor.work_area();
    let now = (position.x, position.y, size.width, size.height);
    let fitted = fit_inside(now, (area.position.x, area.position.y, area.size.width, area.size.height));
    if fitted == now {
        return;
    }
    let (x, y, width, height) = fitted;
    if (width, height) != (size.width, size.height) {
        let _ = window.set_size(tauri::PhysicalSize::new(width, height));
    }
    let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
}

pub fn run() {
    // La cartella dei file serve già al protocollo `mdfile`, che si registra prima di `setup`.
    let files_dir = default_db_path().map(|p| files::files_dir(&p)).unwrap_or_else(|_| PathBuf::from("files"));
    let served = files_dir.clone();
    tauri::Builder::default()
        .register_uri_scheme_protocol("mdfile", move |_ctx, request| serve_file(&served, &request))
        // Finestra di scelta della cartella da importare.
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(move |app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())?;
            }
            // Aggiornamenti automatici dalle release di GitHub (14 dicembre 2026): il plugin si
            // registra solo se la configurazione lo descrive, con la chiave pubblica che controlla
            // la firma degli aggiornamenti; senza, l'interfaccia non trova aggiornamenti.
            #[cfg(desktop)]
            if app.config().plugins.0.contains_key("updater") {
                app.handle().plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            let path = default_db_path()?;
            let store = Store::open(&path)?;
            let export_dir = default_export_dir()?;
            log::info!("database: {}; esportazione: {}", path.display(), export_dir.display());
            app.manage(AppState {
                store: Mutex::new(store),
                db_path: path.display().to_string(),
                export_dir,
                files_dir,
                // La prima esportazione avviene all'avvio.
                dirty: AtomicBool::new(true),
            });
            background_work(app.handle().clone());
            if let Some(window) = app.get_webview_window("main") {
                keep_inside_work_area(&window);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load,
            db_path,
            export_dir,
            create_page,
            create_block_in,
            set_content,
            set_title_doc,
            set_show_blocks,
            set_pinned,
            set_show_text,
            set_show_title,
            set_show_graph,
            set_font,
            set_icon,
            set_cover,
            save_file,
            copy_file,
            link,
            link_to_new_page,
            remove_from_page,
            set_perspective,
            set_link_kind,
            set_highlight,
            set_condition,
            dynamic_blocks,
            import_markdown,
            search,
            move_link,
            delete_block,
            move_link_to,
            move_link_into,
            rename_kind,
            delete_kind,
            restore_kind,
            restore_block,
            restore_links,
            reset_demo,
            set_caret_blink,
        ])
        .run(tauri::generate_context!())
        .expect("error while starting the app");
}

#[cfg(test)]
mod tests {
    use super::fit_inside;

    #[test]
    fn la_finestra_resta_dentro_l_area_di_lavoro() {
        // Schermo 2560×1600 con la barra delle applicazioni alta 72 pixel: area di lavoro 2560×1528.
        let area = (0, 0, 2560, 1528);
        // Una finestra che sta già dentro non cambia.
        assert_eq!(fit_inside((190, 190, 1822, 1256), area), (190, 190, 1822, 1256));
        // Una finestra che finisce sotto la barra sale quanto basta.
        assert_eq!(fit_inside((190, 400, 1822, 1256), area), (190, 272, 1822, 1256));
        // Una finestra più alta dell'area si accorcia e parte dall'alto.
        assert_eq!(fit_inside((100, 50, 1800, 1700), area), (100, 0, 1800, 1528));
        // Anche a sinistra e su un secondo schermo con l'origine spostata.
        assert_eq!(fit_inside((-50, 10, 800, 600), (1920, 0, 1920, 1040)), (1920, 10, 800, 600));
    }
}
