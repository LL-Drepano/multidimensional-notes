import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import type { JSONContent } from '@tiptap/react'
import type { Condition, Data, Id, SearchHit } from './model'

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
  createBlockIn(topicId: Id): Promise<Data>
  setContent(id: Id, content: JSONContent): Promise<void>
  setTitle(id: Id, title: string): Promise<void>
  setPinned(id: Id, pinned: boolean): Promise<Data>
  /** Carattere della pagina: vuoto (predefinito), «serif» o «mono». */
  setFont(id: Id, font: string): Promise<Data>
  link(blockId: Id, topicId: Id): Promise<Data>
  unlink(linkId: Id): Promise<Data>
  setPerspective(linkId: Id, perspective: string): Promise<void>
  setLinkKind(linkId: Id, kind: string): Promise<Data>
  setHighlight(linkId: Id, highlight: string): Promise<Data>
  addTag(blockId: Id, tag: string): Promise<Data>
  removeTag(blockId: Id, tag: string): Promise<Data>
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
  deleteBlock(id: Id): Promise<Data>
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
  createBlockIn: (topicId) => invoke('create_block_in', { topicId }),
  setContent: (id, content) => invoke('set_content', { id, content }),
  setTitle: (id, title) => invoke('set_title', { id, title }),
  setPinned: (id, pinned) => invoke('set_pinned', { id, pinned }),
  setFont: (id, font) => invoke('set_font', { id, font }),
  link: (blockId, topicId) => invoke('link', { blockId, topicId }),
  unlink: (linkId) => invoke('unlink', { linkId }),
  setPerspective: (linkId, perspective) => invoke('set_perspective', { linkId, perspective }),
  setLinkKind: (linkId, kind) => invoke('set_link_kind', { linkId, kind }),
  setHighlight: (linkId, highlight) => invoke('set_highlight', { linkId, highlight }),
  addTag: (blockId, tag) => invoke('add_tag', { blockId, tag }),
  removeTag: (blockId, tag) => invoke('remove_tag', { blockId, tag }),
  setCondition: (id, condition) => invoke('set_condition', { id, condition }),
  dynamicBlocks: (pageId) => invoke('dynamic_blocks', { pageId }),
  importMarkdown: async () => {
    const dir = await open({ directory: true, title: 'Cartella di file Markdown da importare' })
    if (typeof dir !== 'string') return null
    return invoke('import_markdown', { dir })
  },
  search: (query) => invoke('search', { query }),
  move: (linkId, direction) => invoke('move_link', { linkId, direction }),
  deleteBlock: (id) => invoke('delete_block', { id }),
  resetDemo: () => invoke('reset_demo'),
  onExternalChange: (callback) => void listen('data-changed', callback),
}
