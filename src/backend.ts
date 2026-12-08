import { invoke, isTauri } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { open } from '@tauri-apps/plugin-dialog'
import type { JSONContent } from '@tiptap/react'
import { DEFAULT_KINDS, demoData, type Condition, type Data, type Id, type SearchHit } from './model'
import * as ops from './operations'

/**
 * Dove stanno i dati. Nell'app desktop i dati sono nel database SQLite e le
 * operazioni le esegue la libreria Rust `mdnotes-core`. Nel browser (solo per
 * sviluppare l'interfaccia) i dati sono nel localStorage e le operazioni le
 * esegue `operations.ts`.
 *
 * Le modifiche di testo non restituiscono i dati: l'interfaccia le applica
 * subito da sola, così la scrittura non viene mai interrotta.
 */
export interface Backend {
  kind: 'desktop' | 'browser'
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
   * chiude la finestra senza scegliere. Solo nell'app desktop.
   */
  importMarkdown(): Promise<{ data: Data; message: string } | null>
  search(query: string): Promise<SearchHit[]>
  move(linkId: Id, direction: -1 | 1): Promise<Data>
  deleteBlock(id: Id): Promise<Data>
  resetDemo(): Promise<Data>
  /** Chiama `callback` quando un altro programma modifica i dati. */
  onExternalChange(callback: () => void): void
}

const desktopBackend: Backend = {
  kind: 'desktop',
  location: () => invoke('db_path'),
  exportLocation: () => invoke('export_dir'),
  onExport: (callback) => void listen<string | null>('export-done', (e) => callback(e.payload)),
  load: () => invoke('load'),
  createPage: (title) => invoke('create_page', { title }),
  createBlockIn: (topicId) => invoke('create_block_in', { topicId }),
  setContent: (id, content) => invoke('set_content', { id, content }),
  setTitle: (id, title) => invoke('set_title', { id, title }),
  setPinned: (id, pinned) => invoke('set_pinned', { id, pinned }),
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

const STORAGE_KEY = 'multidimensional-notes-data'

function createBrowserBackend(): Backend {
  let data: Data = readStorage() ?? demoData()

  function readStorage(): Data | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return null
      // I dati salvati prima del passo 2.3 non hanno i tipi di collegamento.
      const saved = JSON.parse(raw) as Data
      const links = Object.fromEntries(Object.entries(saved.links).map(([id, l]) => [id, { ...l, kind: l.kind ?? '', highlight: l.highlight ?? '' }]))
      const blocks = Object.fromEntries(
        Object.entries(saved.blocks).map(([id, b]) => [id, { ...b, tags: b.tags ?? [], condition: b.condition ?? null }]),
      )
      return { ...saved, blocks, links, kinds: saved.kinds ?? [...DEFAULT_KINDS] }
    } catch {
      return null
    }
  }

  function save(next: Data): Data {
    data = next
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    } catch {
      // Senza localStorage i dati restano solo in memoria.
    }
    return data
  }

  const apply = async (f: (d: Data) => Data) => save(f(data))

  return {
    kind: 'browser',
    location: async () => 'localStorage del browser (solo per sviluppo)',
    exportLocation: async () => '',
    onExport: () => {},
    load: async () => data,
    createPage: async (title) => {
      const r = ops.createBlock(data, { title, pinned: true })
      return { data: save(r.data), id: r.id }
    },
    createBlockIn: (topicId) =>
      apply((d) => {
        const r = ops.createBlock(d)
        return ops.link(r.data, r.id, topicId)
      }),
    setContent: async (id, content) => void save(ops.setContent(data, id, content)),
    setTitle: async (id, title) => void save(ops.setTitle(data, id, title)),
    setPinned: (id, pinned) => apply((d) => ops.setPinned(d, id, pinned)),
    link: (blockId, topicId) => apply((d) => ops.link(d, blockId, topicId)),
    unlink: (linkId) => apply((d) => ops.unlink(d, linkId)),
    setPerspective: async (linkId, text) => void save(ops.setPerspective(data, linkId, text)),
    setLinkKind: (linkId, kind) => apply((d) => ops.setLinkKind(d, linkId, kind)),
    setHighlight: (linkId, highlight) => apply((d) => ops.setHighlight(d, linkId, highlight)),
    addTag: (blockId, tag) => apply((d) => ops.addTag(d, blockId, tag)),
    removeTag: (blockId, tag) => apply((d) => ops.removeTag(d, blockId, tag)),
    setCondition: async (id, condition) => void save(ops.setCondition(data, id, condition)),
    dynamicBlocks: async (pageId) => ops.dynamicBlocks(data, pageId),
    // Il browser non può leggere una cartella del computer.
    importMarkdown: async () => null,
    search: async (query) => ops.search(data, query),
    move: (linkId, direction) => apply((d) => ops.move(d, linkId, direction)),
    deleteBlock: (id) => apply((d) => ops.deleteBlock(d, id)),
    resetDemo: () => apply(() => demoData()),
    // Nel browser i dati cambiano da fuori solo se un'altra scheda li modifica.
    onExternalChange: (callback) =>
      window.addEventListener('storage', (e) => {
        if (e.key !== STORAGE_KEY) return
        data = readStorage() ?? data
        callback()
      }),
  }
}

export const backend: Backend = isTauri() ? desktopBackend : createBrowserBackend()
