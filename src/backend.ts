import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import type { JSONContent } from '@tiptap/react'
import { IMAGE_EXTENSIONS } from './files'
import type { Condition, Data, DeletedBlock, DeletedKind, Id, Link, SearchHit } from './model'

/**
 * Comandi dell'app desktop. I dati sono nel database SQLite e tutte le
 * operazioni che li modificano o li cercano le esegue la libreria Rust
 * `mdnotes-core`, attraverso i comandi Tauri di `src-tauri/src/lib.rs`.
 *
 * Le modifiche di testo non restituiscono i dati: l'interfaccia le applica
 * subito da sola, così la scrittura non viene mai interrotta.
 */
export interface Backend {
  /** Dove sono salvati i dati, da mostrare all'utente. */
  location(): Promise<string>
  /** Cartella in cui l'app esporta le note in Markdown e JSON; vuota se non c'è. */
  exportLocation(): Promise<string>
  /** Chiama `callback` dopo ogni esportazione, con il messaggio di errore oppure null. */
  onExport(callback: (error: string | null) => void): void
  load(): Promise<Data>
  createPage(title: string): Promise<{ data: Data; id: Id }>
  /**
   * Crea un blocco vuoto nella pagina: in fondo, oppure nella posizione
   * indicata (contando da 0). Con `group` il blocco mostra i suoi blocchi in
   * quella pagina («+ New group»).
   */
  createBlockIn(topicId: Id, position?: number, group?: boolean): Promise<{ data: Data; id: Id }>
  setContent(id: Id, content: JSONContent): Promise<void>
  /** Titolo con la sua formattazione; il testo semplice del titolo lo ricava il backend. */
  setTitleDoc(id: Id, doc: JSONContent): Promise<void>
  /**
   * Interruttore «Show its blocks here» del blocco nella pagina dell'argomento
   * del collegamento. Restituisce anche i collegamenti tolti spegnendolo (i
   * blocchi che non si vedono più dentro un altro blocco), da rimettere con
   * restoreLinks.
   */
  setShowBlocks(linkId: Id, show: boolean): Promise<{ data: Data; removed: Link[] }>
  setPinned(id: Id, pinned: boolean): Promise<Data>
  setShowText(id: Id, show: boolean): Promise<Data>
  setShowGraph(id: Id, show: boolean): Promise<Data>
  setShowTitle(id: Id, show: boolean): Promise<Data>
  /** Carattere della pagina: vuoto (predefinito), «serif» o «mono». */
  setFont(id: Id, font: string): Promise<Data>
  /** Icona della pagina: un'emoji, oppure vuoto. */
  setIcon(id: Id, icon: string): Promise<Data>
  /** Copertina della pagina: «files/<nome>», «gradient:N» oppure vuoto. */
  setCover(id: Id, cover: string): Promise<Data>
  /** Salva un file incollato o trascinato nella cartella dei file; restituisce il riferimento «files/<nome>». */
  saveFile(file: File): Promise<string>
  /** Chiede un'immagine sul disco e la copia nella cartella dei file; null se l'utente chiude la finestra. */
  pickImage(): Promise<string | null>
  /** Copia un file del disco nella cartella dei file e restituisce `files/<nome>`. */
  copyFile(path: string): Promise<string>
  link(blockId: Id, topicId: Id): Promise<Data>
  /** Crea una pagina, non fissata, con il titolo indicato e vi collega il blocco. */
  linkToNewPage(blockId: Id, title: string): Promise<{ data: Data; id: Id }>
  /**
   * Toglie il blocco dagli argomenti indicati (la pagina e i blocchi della
   * pagina che lo contengono) e, dalle pagine, i blocchi che così non si
   * vedono più dentro un altro blocco. Restituisce anche tutti i collegamenti tolti.
   */
  removeFromPage(blockId: Id, topicIds: Id[]): Promise<{ data: Data; removed: Link[] }>
  /** Rimette dei collegamenti tolti, nella stessa posizione e con la stessa prospettiva. */
  restoreLinks(links: Link[]): Promise<Data>
  setPerspective(linkId: Id, perspective: string): Promise<void>
  setLinkKind(linkId: Id, kind: string): Promise<Data>
  /** Rinomina un tipo di collegamento ovunque; se il nome nuovo c'è già, i due tipi diventano uno. */
  renameKind(old: string, name: string): Promise<Data>
  /** Toglie un tipo dall'elenco: i collegamenti che lo avevano restano senza tipo. */
  deleteKind(name: string): Promise<{ data: Data; deleted: DeletedKind }>
  /** Ripristina un tipo tolto, nella stessa posizione e negli stessi collegamenti. */
  restoreKind(deleted: DeletedKind): Promise<Data>
  setHighlight(linkId: Id, highlight: string): Promise<Data>
  /** Rende il blocco una pagina dinamica (null: pagina normale). Come le modifiche di testo, non restituisce i dati. */
  setCondition(id: Id, condition: Condition | null): Promise<void>
  /** Blocchi che soddisfano la condizione della pagina dinamica, in ordine. */
  dynamicBlocks(pageId: Id): Promise<Id[]>
  /**
   * Chiede una cartella e ne importa i file Markdown. Restituisce i dati
   * aggiornati e il riassunto dell'importazione, oppure null se l'utente
   * chiude la finestra senza scegliere.
   */
  importMarkdown(): Promise<{ data: Data; message: string } | null>
  search(query: string): Promise<SearchHit[]>
  move(linkId: Id, direction: -1 | 1): Promise<Data>
  /** Sposta un blocco nella posizione indicata (contando da 0) della pagina. */
  moveTo(linkId: Id, position: number): Promise<Data>
  /** Sposta un blocco nella pagina di un altro argomento (per esempio in un gruppo), nella posizione indicata. */
  moveInto(linkId: Id, topicId: Id, position: number): Promise<Data>
  /** Elimina un blocco; restituisce i dati aggiornati e quello che serve per ripristinarlo. */
  deleteBlock(id: Id): Promise<{ data: Data; deleted: DeletedBlock }>
  /** Ripristina un blocco eliminato, con i suoi collegamenti. */
  restoreBlock(deleted: DeletedBlock): Promise<Data>
  resetDemo(): Promise<Data>
  /** Chiama `callback` quando un altro programma modifica i dati. */
  onExternalChange(callback: () => void): void
}

export const backend: Backend = {
  location: () => invoke('db_path'),
  exportLocation: () => invoke('export_dir'),
  onExport: (callback) => void listen<string | null>('export-done', (e) => callback(e.payload)),
  load: () => invoke('load'),
  createPage: (title) => invoke('create_page', { title }),
  createBlockIn: (topicId, position, group) =>
    invoke('create_block_in', { topicId, position: position ?? null, group: group ?? false }),
  setContent: (id, content) => invoke('set_content', { id, content }),
  setTitleDoc: (id, doc) => invoke('set_title_doc', { id, doc }),
  setShowBlocks: (linkId, show) => invoke('set_show_blocks', { linkId, show }),
  setPinned: (id, pinned) => invoke('set_pinned', { id, pinned }),
  setShowText: (id, show) => invoke('set_show_text', { id, show }),
  setShowGraph: (id, show) => invoke('set_show_graph', { id, show }),
  setShowTitle: (id, show) => invoke('set_show_title', { id, show }),
  setFont: (id, font) => invoke('set_font', { id, font }),
  setIcon: (id, icon) => invoke('set_icon', { id, icon }),
  setCover: (id, cover) => invoke('set_cover', { id, cover }),
  saveFile: async (file) => {
    // I byte del file arrivano a Rust così come sono, senza passare dal JSON.
    const bytes = new Uint8Array(await file.arrayBuffer())
    const name = await invoke<string>('save_file', bytes, {
      headers: { 'x-file-name': encodeURIComponent(file.name || 'immagine.png') },
    })
    return `files/${name}`
  },
  pickImage: async () => {
    const path = await open({
      title: 'Image',
      filters: [{ name: 'Images', extensions: IMAGE_EXTENSIONS }],
    })
    if (typeof path !== 'string') return null
    return `files/${await invoke<string>('copy_file', { path })}`
  },
  copyFile: async (path) => `files/${await invoke<string>('copy_file', { path })}`,
  link: (blockId, topicId) => invoke('link', { blockId, topicId }),
  linkToNewPage: (blockId, title) => invoke('link_to_new_page', { blockId, title }),
  removeFromPage: (blockId, topicIds) => invoke('remove_from_page', { blockId, topicIds }),
  restoreLinks: (links) => invoke('restore_links', { links }),
  setPerspective: (linkId, perspective) => invoke('set_perspective', { linkId, perspective }),
  setLinkKind: (linkId, kind) => invoke('set_link_kind', { linkId, kind }),
  renameKind: (old, name) => invoke('rename_kind', { old, new: name }),
  deleteKind: (name) => invoke('delete_kind', { name }),
  restoreKind: (deleted) => invoke('restore_kind', { deleted }),
  setHighlight: (linkId, highlight) => invoke('set_highlight', { linkId, highlight }),
  setCondition: (id, condition) => invoke('set_condition', { id, condition }),
  dynamicBlocks: (pageId) => invoke('dynamic_blocks', { pageId }),
  importMarkdown: async () => {
    const dir = await open({ directory: true, title: 'Folder of Markdown files to import' })
    if (typeof dir !== 'string') return null
    return invoke('import_markdown', { dir })
  },
  search: (query) => invoke('search', { query }),
  move: (linkId, direction) => invoke('move_link', { linkId, direction }),
  moveTo: (linkId, position) => invoke('move_link_to', { linkId, position }),
  moveInto: (linkId, topicId, position) => invoke('move_link_into', { linkId, topicId, position }),
  deleteBlock: (id) => invoke('delete_block', { id }),
  restoreBlock: (deleted) => invoke('restore_block', { deleted }),
  resetDemo: () => invoke('reset_demo'),
  onExternalChange: (callback) => void listen('data-changed', callback),
}
