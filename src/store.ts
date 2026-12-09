import type { JSONContent } from '@tiptap/react'
import { create } from 'zustand'
import { backend } from './backend'
import { collapseKey, readCollapsed, withCollapsed, writeCollapsed } from './collapsed'
import type { Condition, Data, Id } from './model'
import * as ops from './operations'
import { applyTheme, savedTheme, type Theme } from './theme'

interface State extends Data {
  loaded: boolean
  /** Ultimo errore restituito dal backend, mostrato in cima alla pagina. */
  error: string | null
  /** Messaggio informativo mostrato in cima alla pagina, per esempio l'esito di un'importazione. */
  notice: string | null
  dismissNotice: () => void
  /** Chiede una cartella e ne importa i file Markdown (solo nell'app desktop). */
  importMarkdown: () => void
  /** Dove sono salvati i dati. */
  location: string
  /** Cartella di esportazione; vuota se l'esportazione non c'è. */
  exportLocation: string
  /** Blocco aperto come pagina. */
  currentId: Id | null
  /** Vista mostrata: una pagina, il grafo di tutti i blocchi o i blocchi con un tag. */
  view: 'page' | 'graph' | 'tag'
  /** Tag mostrato nella vista 'tag'. */
  currentTag: string
  showGraph: () => void
  showTag: (tag: string) => void
  addTag: (blockId: Id, tag: string) => void
  removeTag: (blockId: Id, tag: string) => void
  init: () => Promise<void>
  dismissError: () => void
  /**
   * Apre un blocco come pagina. La pagina si mostra dall'inizio oppure, se è
   * indicato `focus`, con quel blocco della pagina al centro dello schermo.
   */
  open: (id: Id, focus?: Id) => void
  /**
   * Mostra un blocco: se il blocco è dentro una pagina e non contiene altri
   * blocchi, apre la pagina che lo contiene, con il blocco espanso e al centro
   * dello schermo (vedi operations.containingPage); altrimenti lo apre come pagina.
   */
  show: (id: Id) => void
  /** Blocco da mettere al centro dello schermo nella pagina aperta; null: la pagina si mostra dall'inizio. */
  focusId: Id | null
  /** Cresce a ogni apertura di una pagina, anche di quella già aperta: dice alla pagina quando scorrere. */
  openCount: number
  /** Blocchi mostrati solo con il titolo, come chiavi pagina-blocco (vedi collapsed.ts). */
  collapsed: string[]
  /** Comprime (o espande) i blocchi indicati nella pagina indicata. */
  setCollapsed: (pageId: Id, blockIds: Id[], collapsed: boolean) => void
  createPage: (title: string) => void
  /** Crea un blocco vuoto collegato alla pagina indicata. */
  createBlockIn: (topicId: Id) => void
  setContent: (id: Id, content: JSONContent) => void
  setTitle: (id: Id, title: string) => void
  setPinned: (id: Id, pinned: boolean) => void
  /** Carattere della pagina: vuoto (predefinito), «serif» o «mono». */
  setFont: (id: Id, font: string) => void
  setIcon: (id: Id, icon: string) => void
  setCover: (id: Id, cover: string) => void
  /** Tema dell'interfaccia (chiaro, scuro, carta o come Windows). */
  theme: Theme
  setTheme: (theme: Theme) => void
  /** Rende il blocco una pagina dinamica con la condizione indicata; null la fa tornare normale. */
  setCondition: (id: Id, condition: Condition | null) => void
  link: (blockId: Id, topicId: Id) => void
  unlink: (linkId: Id) => void
  setPerspective: (linkId: Id, text: string) => void
  setLinkKind: (linkId: Id, kind: string) => void
  setHighlight: (linkId: Id, highlight: string) => void
  move: (linkId: Id, direction: -1 | 1) => void
  deleteBlock: (id: Id) => void
  resetDemo: () => void
}

const CURRENT_KEY = 'multidimensional-notes-current'

function readCurrent(): Id | null {
  try {
    return localStorage.getItem(CURRENT_KEY)
  } catch {
    return null
  }
}

function writeCurrent(id: Id | null) {
  try {
    if (id) localStorage.setItem(CURRENT_KEY, id)
    else localStorage.removeItem(CURRENT_KEY)
  } catch {
    // La pagina aperta non viene ricordata, ma l'app funziona lo stesso.
  }
}

const data = (s: State): Data => ({ blocks: s.blocks, links: s.links, kinds: s.kinds })

export const useStore = create<State>()((set, get) => {
  const fail = (e: unknown) => set({ error: String(e) })

  /** Operazione che cambia la struttura: i dati restituiti dal backend sostituiscono quelli locali. */
  const structural = (p: Promise<Data>) => {
    p.then((d) => set({ blocks: d.blocks, links: d.links, kinds: d.kinds })).catch(fail)
  }

  /** Modifica di testo: si applica subito in locale e poi si salva. */
  const textEdit = (local: (d: Data) => Data, save: Promise<void>) => {
    set(local(data(get())))
    save.catch(fail)
  }

  return {
    blocks: {},
    links: {},
    kinds: [],
    loaded: false,
    error: null,
    notice: null,
    location: '',
    exportLocation: '',
    currentId: null,
    view: 'page',
    currentTag: '',
    focusId: null,
    openCount: 0,
    collapsed: readCollapsed(),

    init: async () => {
      try {
        const [d, location, exportLocation] = await Promise.all([
          backend.load(),
          backend.location(),
          backend.exportLocation(),
        ])
        const saved = readCurrent()
        const currentId = saved && d.blocks[saved] ? saved : (Object.values(d.blocks).find((b) => b.pinned)?.id ?? null)
        set({ blocks: d.blocks, links: d.links, kinds: d.kinds, location, exportLocation, currentId, loaded: true })
        backend.onExport((error) => {
          if (error) set({ error: `esportazione non riuscita: ${error}` })
        })
        // Modifiche fatte da altri programmi, per esempio dallo strumento mdnotes.
        backend.onExternalChange(() => {
          backend
            .load()
            .then((fresh) => {
              const current = get().currentId
              set({
                blocks: fresh.blocks,
                links: fresh.links,
                kinds: fresh.kinds,
                currentId: current && fresh.blocks[current] ? current : null,
              })
            })
            .catch(fail)
        })
      } catch (e) {
        set({ error: String(e), loaded: true })
      }
    },
    dismissError: () => set({ error: null }),
    dismissNotice: () => set({ notice: null }),
    importMarkdown: () =>
      backend
        .importMarkdown()
        .then((r) => {
          if (r) set({ blocks: r.data.blocks, links: r.data.links, kinds: r.data.kinds, notice: r.message })
        })
        .catch(fail),
    open: (id, focus) => {
      writeCurrent(id)
      set({ currentId: id, view: 'page', focusId: focus ?? null, openCount: get().openCount + 1 })
    },
    show: (id) => {
      const s = get()
      const page = ops.containingPage(data(s), id, s.view === 'page' ? s.currentId : null)
      if (!page) return s.open(id)
      if (s.collapsed.includes(collapseKey(page, id))) s.setCollapsed(page, [id], false)
      s.open(page, id)
    },
    setCollapsed: (pageId, blockIds, value) => {
      const collapsed = withCollapsed(get().collapsed, pageId, blockIds, value)
      writeCollapsed(collapsed)
      set({ collapsed })
    },
    showGraph: () => set({ view: 'graph' }),
    showTag: (tag) => set({ view: 'tag', currentTag: tag }),
    addTag: (blockId, tag) => structural(backend.addTag(blockId, tag)),
    removeTag: (blockId, tag) => structural(backend.removeTag(blockId, tag)),
    createPage: (title) =>
      backend
        .createPage(title)
        .then(({ data: d, id }) => {
          set({ blocks: d.blocks, links: d.links, kinds: d.kinds })
          get().open(id)
        })
        .catch(fail),
    createBlockIn: (topicId) => structural(backend.createBlockIn(topicId)),
    setContent: (id, content) => textEdit((d) => ops.setContent(d, id, content), backend.setContent(id, content)),
    setTitle: (id, title) => textEdit((d) => ops.setTitle(d, id, title), backend.setTitle(id, title)),
    setPinned: (id, pinned) => structural(backend.setPinned(id, pinned)),
    setFont: (id, font) => structural(backend.setFont(id, font)),
    setIcon: (id, icon) => structural(backend.setIcon(id, icon)),
    setCover: (id, cover) => structural(backend.setCover(id, cover)),
    theme: savedTheme(),
    setTheme: (theme) => {
      applyTheme(theme)
      set({ theme })
    },
    // Le caselle delle regole si aggiornano a ogni tasto: come per il testo, la modifica si applica subito in locale.
    setCondition: (id, condition) =>
      textEdit((d) => ops.setCondition(d, id, condition), backend.setCondition(id, condition)),
    link: (blockId, topicId) => structural(backend.link(blockId, topicId)),
    unlink: (linkId) => structural(backend.unlink(linkId)),
    setPerspective: (linkId, text) =>
      textEdit((d) => ops.setPerspective(d, linkId, text), backend.setPerspective(linkId, text)),
    setLinkKind: (linkId, kind) => structural(backend.setLinkKind(linkId, kind)),
    setHighlight: (linkId, highlight) => structural(backend.setHighlight(linkId, highlight)),
    move: (linkId, direction) => structural(backend.move(linkId, direction)),
    deleteBlock: (id) => {
      if (get().currentId === id) get().open(Object.values(get().blocks).find((b) => b.pinned && b.id !== id)?.id ?? '')
      structural(backend.deleteBlock(id))
    },
    resetDemo: () => {
      writeCurrent(null)
      backend
        .resetDemo()
        .then((d) => set({ blocks: d.blocks, links: d.links, kinds: d.kinds, currentId: 'python' }))
        .catch(fail)
    },
  }
})
