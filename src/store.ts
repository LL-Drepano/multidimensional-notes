import type { JSONContent } from '@tiptap/react'
import { create } from 'zustand'
import { backend } from './backend'
import { readCollapsed, withCollapsed, withMovedCard, writeCollapsed, type CardKey } from './collapsed'
import { blockLabel, type Condition, type Data, type Id } from './model'
import * as ops from './operations'
import { applyTheme, savedTheme, type Theme } from './theme'

/** Eliminazione che si può annullare con Ctrl+Z. */
interface Undo {
  /** Che cosa è stato eliminato, per esempio «Eliminato il blocco «Linux»». */
  label: string
  /** Ripristina quello che è stato eliminato e restituisce i dati aggiornati. */
  restore: () => Promise<Data>
  /** Pagina da riaprire dopo il ripristino: la pagina eliminata, se era aperta. */
  reopen?: Id
}

/** Schermata visitata: Esc vi riporta, allo stesso punto della pagina. */
interface Visit {
  view: 'page' | 'graph'
  id: Id | null
  /** Scorrimento verticale della finestra quando si è lasciata la schermata. */
  scroll: number
}

/** Messaggio breve in fondo alla finestra, dopo un'eliminazione o un annullamento. */
export interface Toast {
  text: string
  /** Vero se il messaggio offre il pulsante «Annulla». */
  canUndo: boolean
}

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
  /** Vista mostrata: una pagina o il grafo di tutti i blocchi. */
  view: 'page' | 'graph'
  showGraph: () => void
  init: () => Promise<void>
  dismissError: () => void
  /**
   * Apre un blocco come pagina. La pagina si mostra dall'inizio oppure, se è
   * indicato `focus`, con quel blocco della pagina al centro dello schermo.
   */
  open: (id: Id, focus?: Id) => void
  /**
   * Mostra un blocco: se il blocco è dentro una pagina e non contiene altri
   * blocchi (o è un gruppo), apre la pagina che lo contiene, con il blocco e i
   * gruppi che lo contengono espansi e il blocco al centro dello schermo
   * (vedi operations.blockPath); altrimenti lo apre come pagina.
   */
  show: (id: Id) => void
  /**
   * Apre la pagina in cui si vede l'argomento `topicId` (lui stesso, o la
   * pagina che contiene il gruppo `topicId`), con il blocco `blockId` al
   * centro dello schermo e i gruppi che lo contengono espansi.
   */
  reveal: (blockId: Id, topicId: Id) => void
  /** Blocco da mettere al centro dello schermo nella pagina aperta; null: la pagina si mostra dall'inizio. */
  focusId: Id | null
  /**
   * Cresce a ogni cambio di schermata, anche quando si riapre la pagina già
   * aperta: dice alla schermata quando scorrere.
   */
  openCount: number
  /** Schermate visitate prima di quella mostrata, dalla più vecchia (solo in memoria). */
  history: Visit[]
  /** Torna alla schermata precedente, allo stesso punto (Esc). */
  back: () => void
  /** Scorrimento da rimettere dopo `back`; null: la pagina si mostra dall'inizio o con `focusId` in vista. */
  restoreScroll: number | null
  /** Blocchi mostrati solo con il titolo, come chiavi argomento-blocco (vedi collapsed.ts). */
  collapsed: string[]
  /** Comprime (o espande) le schede indicate, ognuna come coppia argomento-blocco. */
  setCollapsed: (cards: CardKey[], collapsed: boolean) => void
  /** Eliminazioni che si possono annullare, dalla più vecchia alla più recente (solo in memoria). */
  undoStack: Undo[]
  /** Annulla l'ultima eliminazione. */
  undo: () => void
  toast: Toast | null
  dismissToast: () => void
  createPage: (title: string) => void
  /**
   * Crea un blocco vuoto nella pagina indicata: in fondo, oppure nella
   * posizione indicata (contando da 0). Con `group` il blocco è un gruppo.
   */
  createBlockIn: (topicId: Id, position?: number, group?: boolean) => void
  /**
   * Crea un blocco di immagine per ogni immagine, uno dopo l'altro dalla
   * posizione indicata: il titolo, nascosto, è `title` e il testo è solo
   * l'immagine (immagini trascinate fra i blocchi, src/fileDrop.ts).
   */
  createImageBlocks: (topicId: Id, position: number, images: { src: string; title: string }[]) => void
  /** Blocco appena creato: la sua scheda mette il cursore nel titolo. */
  freshId: Id | null
  setContent: (id: Id, content: JSONContent) => void
  /** Titolo con la sua formattazione (documento Tiptap di un solo elemento). */
  setTitleDoc: (id: Id, doc: JSONContent) => void
  /** Rende il blocco un gruppo o lo fa tornare un blocco normale. */
  setGroup: (id: Id, group: boolean) => void
  setPinned: (id: Id, pinned: boolean) => void
  /** Impostazioni «Has page text» e «Show page graph» del menu «⋯» della pagina. */
  setShowText: (id: Id, show: boolean) => void
  setShowGraph: (id: Id, show: boolean) => void
  setShowTitle: (id: Id, show: boolean) => void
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
  /** Crea una pagina, non fissata, con il titolo indicato e vi collega il blocco («Create block» di «Add link»). */
  linkToNewPage: (blockId: Id, title: string) => void
  unlink: (linkId: Id) => void
  /**
   * Toglie il blocco dagli argomenti indicati (la pagina e i suoi gruppi che lo
   * contengono); si annulla con Ctrl+Z.
   */
  removeFromPage: (blockId: Id, topicIds: Id[]) => void
  setPerspective: (linkId: Id, text: string) => void
  setLinkKind: (linkId: Id, kind: string) => void
  /** Rinomina un tipo di collegamento ovunque. */
  renameKind: (old: string, name: string) => void
  /** Toglie un tipo dall'elenco (si annulla con Ctrl+Z). */
  deleteKind: (name: string) => void
  setHighlight: (linkId: Id, highlight: string) => void
  move: (linkId: Id, direction: -1 | 1) => void
  /** Sposta un blocco nella posizione indicata (contando da 0) della pagina. */
  moveTo: (linkId: Id, position: number) => void
  /** Sposta un blocco nella pagina di un altro argomento (per esempio in un gruppo), nella posizione indicata. */
  moveInto: (linkId: Id, topicId: Id, position: number) => void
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

/** Schede lungo una catena pagina → gruppo → … → blocco: ogni elemento nella scheda del precedente. */
const cardsAlong = (path: Id[]): CardKey[] => path.slice(1).map((id, i) => [path[i], id])

/** Schermate ricordate per Esc. */
const MAX_HISTORY = 100
/** Eliminazioni ricordate per Ctrl+Z. */
const MAX_UNDO = 50
/** Durata del messaggio in fondo alla finestra. */
const TOAST_MS = 8000

export const useStore = create<State>()((set, get) => {
  const fail = (e: unknown) => set({ error: String(e) })

  /** Operazione che cambia la struttura: i dati restituiti dal backend sostituiscono quelli locali. */
  const structural = (p: Promise<Data>) => {
    p.then((d) => set({ blocks: d.blocks, links: d.links, kinds: d.kinds })).catch(fail)
  }

  let toastTimer: ReturnType<typeof setTimeout> | undefined
  const showToast = (text: string, canUndo: boolean) => {
    clearTimeout(toastTimer)
    set({ toast: { text, canUndo } })
    toastTimer = setTimeout(() => set({ toast: null }), TOAST_MS)
  }

  /** Ricorda un'eliminazione, per poterla annullare con Ctrl+Z o con il pulsante «Annulla». */
  const remember = (undo: Undo) => {
    set({ undoStack: [...get().undoStack, undo].slice(-MAX_UNDO) })
    showToast(undo.label, true)
  }

  /** Ricorda la schermata mostrata prima di cambiarla, per tornarci con Esc. */
  const leave = () => {
    const s = get()
    const visit: Visit = { view: s.view, id: s.currentId, scroll: window.scrollY }
    set({ history: [...s.history, visit].slice(-MAX_HISTORY), restoreScroll: null })
  }

  /** Nome di un blocco nei messaggi. */
  const named = (id: Id) => {
    const block = get().blocks[id]
    return block ? blockLabel(block) : ''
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
    focusId: null,
    openCount: 0,
    history: [],
    restoreScroll: null,
    collapsed: readCollapsed(),
    undoStack: [],
    toast: null,
    freshId: null,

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
          if (error) set({ error: `export failed: ${error}` })
        })
        // Modifiche fatte da altri programmi, per esempio dallo strumento mdnotes_for_AI.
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
      leave()
      writeCurrent(id)
      set({ currentId: id, view: 'page', focusId: focus ?? null, openCount: get().openCount + 1 })
    },
    back: () => {
      const s = get()
      const history = [...s.history]
      // Si saltano le pagine eliminate nel frattempo.
      let visit = history.pop()
      while (visit && visit.view === 'page' && !(visit.id && s.blocks[visit.id])) visit = history.pop()
      if (!visit) return set({ history })
      if (visit.view === 'page' && visit.id) writeCurrent(visit.id)
      set({
        history,
        view: visit.view,
        currentId: visit.view === 'page' ? visit.id : s.currentId,
        focusId: null,
        restoreScroll: visit.scroll,
        openCount: s.openCount + 1,
      })
    },
    show: (id) => {
      const s = get()
      const path = ops.blockPath(data(s), id, s.view === 'page' ? s.currentId : null)
      if (!path) return s.open(id)
      s.setCollapsed(cardsAlong([...path, id]), false)
      s.open(path[0], id)
    },
    reveal: (blockId, topicId) => {
      const s = get()
      // Se l'argomento mostra il blocco dentro un suo gruppo, si aprono anche i gruppi.
      const path = [
        ...ops.topicPath(data(s), topicId, s.view === 'page' ? s.currentId : null),
        ...ops.groupsAround(data(s), topicId, blockId),
      ]
      s.setCollapsed(cardsAlong(path), false)
      s.open(path[0], blockId)
    },
    undo: () => {
      const stack = get().undoStack
      const last = stack.at(-1)
      if (!last) return
      set({ undoStack: stack.slice(0, -1) })
      last
        .restore()
        .then((d) => {
          set({ blocks: d.blocks, links: d.links, kinds: d.kinds })
          if (last.reopen) get().open(last.reopen)
          showToast(`Undone: ${last.label.charAt(0).toLowerCase()}${last.label.slice(1)}`, false)
        })
        .catch(fail)
    },
    dismissToast: () => {
      clearTimeout(toastTimer)
      set({ toast: null })
    },
    setCollapsed: (cards, value) => {
      const collapsed = withCollapsed(get().collapsed, cards, value)
      writeCollapsed(collapsed)
      set({ collapsed })
    },
    showGraph: () => {
      leave()
      set({ view: 'graph', openCount: get().openCount + 1 })
    },
    createPage: (title) =>
      backend
        .createPage(title)
        .then(({ data: d, id }) => {
          set({ blocks: d.blocks, links: d.links, kinds: d.kinds })
          get().open(id)
        })
        .catch(fail),
    createBlockIn: (topicId, position, group) =>
      backend
        .createBlockIn(topicId, position, group)
        .then(({ data: d, id }) => set({ blocks: d.blocks, links: d.links, kinds: d.kinds, freshId: id }))
        .catch(fail),
    createImageBlocks: (topicId, position, images) => {
      const create = async () => {
        let fresh: Data | null = null
        for (const [i, image] of images.entries()) {
          const { id } = await backend.createBlockIn(topicId, position + i)
          await backend.setTitleDoc(id, ops.plainTitleDoc(image.title))
          await backend.setContent(id, ops.imageBlockContent(image.src, image.title))
          fresh = await backend.setShowTitle(id, false)
        }
        if (fresh) set({ blocks: fresh.blocks, links: fresh.links, kinds: fresh.kinds })
      }
      create().catch(fail)
    },
    setContent: (id, content) => textEdit((d) => ops.setContent(d, id, content), backend.setContent(id, content)),
    setTitleDoc: (id, doc) => textEdit((d) => ops.setTitleDoc(d, id, doc), backend.setTitleDoc(id, doc)),
    setGroup: (id, group) => {
      set(ops.setGroup(data(get()), id, group))
      structural(backend.setGroup(id, group))
    },
    setPinned: (id, pinned) => structural(backend.setPinned(id, pinned)),
    setShowText: (id, show) => structural(backend.setShowText(id, show)),
    setShowGraph: (id, show) => structural(backend.setShowGraph(id, show)),
    setShowTitle: (id, show) => structural(backend.setShowTitle(id, show)),
    setFont: (id, font) => structural(backend.setFont(id, font)),
    setIcon: (id, icon) => {
      const old = get().blocks[id]?.icon ?? ''
      structural(backend.setIcon(id, icon))
      if (old && !icon.trim())
        remember({ label: `Removed the icon of “${named(id)}”`, restore: () => backend.setIcon(id, old) })
    },
    setCover: (id, cover) => {
      const old = get().blocks[id]?.cover ?? ''
      structural(backend.setCover(id, cover))
      if (old && !cover.trim())
        remember({ label: `Removed the cover of “${named(id)}”`, restore: () => backend.setCover(id, old) })
    },
    theme: savedTheme(),
    setTheme: (theme) => {
      applyTheme(theme)
      set({ theme })
    },
    // Le caselle delle regole si aggiornano a ogni tasto: come per il testo, la modifica si applica subito in locale.
    setCondition: (id, condition) => {
      const old = get().blocks[id]?.condition ?? null
      textEdit((d) => ops.setCondition(d, id, condition), backend.setCondition(id, condition))
      if (old && !condition)
        remember({
          label: `Removed the condition of “${named(id)}”`,
          restore: () => backend.setCondition(id, old).then(() => backend.load()),
        })
    },
    link: (blockId, topicId) => structural(backend.link(blockId, topicId)),
    linkToNewPage: (blockId, title) => structural(backend.linkToNewPage(blockId, title).then((r) => r.data)),
    unlink: (linkId) => {
      const link = get().links[linkId]
      const label = link ? `Removed “${named(link.blockId)}” from the page “${named(link.topicId)}”` : ''
      backend
        .unlink(linkId)
        .then((d) => {
          set({ blocks: d.blocks, links: d.links, kinds: d.kinds })
          if (link) remember({ label, restore: () => backend.restoreLink(link) })
        })
        .catch(fail)
    },
    removeFromPage: (blockId, topicIds) => {
      const removed = Object.values(get().links).filter((l) => l.blockId === blockId && topicIds.includes(l.topicId))
      if (removed.length === 0) return
      const label = `Removed “${named(blockId)}” from the page “${named(topicIds[0])}”`
      removed
        .reduce<Promise<Data | null>>((done, l) => done.then(() => backend.unlink(l.id)), Promise.resolve(null))
        .then((d) => {
          if (d) set({ blocks: d.blocks, links: d.links, kinds: d.kinds })
          remember({
            label,
            restore: () =>
              removed
                .reduce<Promise<unknown>>((done, l) => done.then(() => backend.restoreLink(l)), Promise.resolve())
                .then(() => backend.load()),
          })
        })
        .catch(fail)
    },
    setPerspective: (linkId, text) =>
      textEdit((d) => ops.setPerspective(d, linkId, text), backend.setPerspective(linkId, text)),
    setLinkKind: (linkId, kind) => structural(backend.setLinkKind(linkId, kind)),
    renameKind: (old, name) => structural(backend.renameKind(old, name)),
    deleteKind: (name) => {
      backend
        .deleteKind(name)
        .then(({ data: d, deleted }) => {
          set({ blocks: d.blocks, links: d.links, kinds: d.kinds })
          remember({ label: `Deleted the link type “${name}”`, restore: () => backend.restoreKind(deleted) })
        })
        .catch(fail)
    },
    setHighlight: (linkId, highlight) => {
      const link = get().links[linkId]
      structural(backend.setHighlight(linkId, highlight))
      if (link?.highlight && !highlight)
        remember({
          label: `Removed the highlight of “${named(link.blockId)}” for “${named(link.topicId)}”`,
          restore: () => backend.setHighlight(linkId, link.highlight),
        })
    },
    move: (linkId, direction) => structural(backend.move(linkId, direction)),
    moveTo: (linkId, position) => {
      // Il nuovo ordine si vede subito; poi arrivano i dati salvati.
      set(ops.moveLinkTo(data(get()), linkId, position))
      structural(backend.moveTo(linkId, position))
    },
    moveInto: (linkId, topicId, position) => {
      // Il blocco spostato resta compresso o intero com'era (lo stato vale per la coppia argomento-blocco).
      const link = get().links[linkId]
      if (link) {
        const collapsed = withMovedCard(get().collapsed, [link.topicId, link.blockId], [topicId, link.blockId])
        writeCollapsed(collapsed)
        set({ collapsed })
      }
      set(ops.moveLinkInto(data(get()), linkId, topicId, position))
      structural(backend.moveInto(linkId, topicId, position))
    },
    deleteBlock: (id) => {
      const label = `Deleted the block “${named(id)}”`
      const wasOpen = get().currentId === id
      if (wasOpen) get().open(Object.values(get().blocks).find((b) => b.pinned && b.id !== id)?.id ?? '')
      backend
        .deleteBlock(id)
        .then(({ data: d, deleted }) => {
          set({ blocks: d.blocks, links: d.links, kinds: d.kinds })
          remember({ label, restore: () => backend.restoreBlock(deleted), reopen: wasOpen ? id : undefined })
        })
        .catch(fail)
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
