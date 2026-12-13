import { getCurrentWebview } from '@tauri-apps/api/webview'
import type { Editor } from '@tiptap/core'
import { Fragment, Slice } from '@tiptap/pm/model'
import { dropPoint } from '@tiptap/pm/transform'
import { backend } from './backend'
import { fileTitle, isImagePath } from './files'
import type { Id } from './model'
import { positionBefore } from './operations'
import { useStore } from './store'

/**
 * Immagini trascinate da Esplora file (13 dicembre 2026). Su Windows la
 * finestra di Tauri intercetta i file trascinati (impostazione
 * `dragDropEnabled`, attiva in modo predefinito): la pagina non riceve gli
 * eventi di trascinamento delle pagine web, ma gli eventi di Tauri, con i
 * percorsi dei file e la posizione del puntatore. Un'immagine lasciata in un
 * testo entra nel punto più vicino in cui può stare un elemento; lasciata fra
 * i blocchi di una pagina o di un gruppo, crea un blocco di immagine.
 */

/** Dove vanno le immagini: in un testo, nella posizione `pos`, oppure fra i blocchi dell'elenco di un argomento. */
export type DropTarget =
  | { kind: 'text'; editor: Editor; pos: number }
  | { kind: 'list'; topicId: Id; before: Id | null; line: Line }

/** Linea che mostra dove andranno le immagini, in pixel della finestra. */
interface Line {
  left: number
  width: number
  top: number
}

/** Distanza dal bordo della finestra entro cui la pagina scorre da sola, e pixel di scorrimento a ogni evento. */
const EDGE = 60
const SPEED = 14

/** Editor di testo che contiene l'elemento, se accetta immagini (non quelli dei titoli). */
function editorAt(element: Element): Editor | null {
  const dom = element.closest('.tiptap') as (HTMLElement & { editor?: Editor }) | null
  const editor = dom?.editor
  return editor && !editor.isDestroyed && editor.isEditable && editor.schema.nodes.image ? editor : null
}

function textTarget(editor: Editor, x: number, y: number): DropTarget | null {
  const { view } = editor
  const found = view.posAtCoords({ left: x, top: y })
  if (!found) return null
  // Il punto più vicino in cui un'immagine può stare, di solito fra due elementi: come per il trascinamento nell'editor.
  const image = editor.schema.nodes.image.create({ src: '' })
  const pos = dropPoint(view.state.doc, found.pos, new Slice(Fragment.from(image), 0, 0)) ?? found.pos
  return { kind: 'text', editor, pos }
}

/** Linea fra gli elementi del testo, nel punto `pos`. */
function textLine(editor: Editor, pos: number): Line {
  const { view } = editor
  const box = view.dom.getBoundingClientRect()
  const $pos = view.state.doc.resolve(pos)
  if (!$pos.parent.inlineContent) {
    const before = $pos.nodeBefore
    const after = $pos.nodeAfter
    const dom = before ? view.nodeDOM(pos - before.nodeSize) : after ? view.nodeDOM(pos) : null
    if (dom instanceof HTMLElement) {
      const r = dom.getBoundingClientRect()
      return { left: r.left, width: r.width, top: before ? r.bottom : r.top }
    }
  }
  return { left: box.left, width: box.width, top: view.coordsAtPos(pos).top }
}

/**
 * Elenco di blocchi sotto il puntatore e posizione fra le sue schede, come
 * nel trascinamento dei blocchi (components/blockDrag.ts): vale l'elenco più
 * interno che contiene il puntatore, e la posizione è il numero di schede con
 * il centro sopra il puntatore.
 */
function listTarget(section: Element, y: number): DropTarget | null {
  const lists = [...section.querySelectorAll<HTMLElement>('.block-list[data-topic]')]
  const depth = (l: HTMLElement) => {
    let n = 0
    for (let e = l.parentElement; e; e = e.parentElement) if (e.classList.contains('block-list')) n++
    return n
  }
  const inside = lists.filter((l) => {
    const r = l.getBoundingClientRect()
    return r.top - 4 <= y && y <= r.bottom + 4
  })
  const list = inside.sort((a, b) => depth(b) - depth(a))[0] ?? [...lists].sort((a, b) => depth(a) - depth(b))[0]
  if (!list) return null
  const cards = [...list.querySelectorAll<HTMLElement>(':scope > article.block[data-link]')]
  const position = cards.filter((a) => {
    const r = a.getBoundingClientRect()
    return r.top + r.height / 2 < y
  }).length
  const next = cards[position]
  const r = list.getBoundingClientRect()
  const top = next
    ? next.getBoundingClientRect().top
    : cards.length > 0
      ? cards[cards.length - 1].getBoundingClientRect().bottom
      : r.top + 2
  return { kind: 'list', topicId: list.dataset.topic as Id, before: next?.dataset.link ?? null, line: { left: r.left, width: r.width, top } }
}

/** Dove andrebbero le immagini lasciate nel punto (x, y) della finestra; null se lì non possono andare. */
export function dropTargetAt(x: number, y: number): DropTarget | null {
  const element = document.elementFromPoint(x, y)
  if (!element) return null
  const editor = editorAt(element)
  if (editor) return textTarget(editor, x, y)
  const section = element.closest('.page__blocks')
  return section ? listTarget(section, y) : null
}

let line: HTMLDivElement | null = null

function showLine(where: Line) {
  if (!line) {
    line = document.createElement('div')
    line.className = 'block-drop-line'
    document.body.append(line)
  }
  line.style.left = `${where.left}px`
  line.style.width = `${where.width}px`
  line.style.top = `${where.top}px`
}

function hideLine() {
  line?.remove()
  line = null
}

/** Copia le immagini nella cartella dei file e le mette nel testo o in blocchi nuovi. */
async function dropImages(target: DropTarget, paths: string[]) {
  try {
    const images: { src: string; title: string }[] = []
    for (const path of paths) images.push({ src: await backend.copyFile(path), title: fileTitle(path) })
    if (target.kind === 'text') {
      const nodes = images.map((i) => ({ type: 'image', attrs: { src: i.src, alt: i.title } }))
      target.editor.chain().insertContentAt(target.pos, nodes).run()
    } else {
      const s = useStore.getState()
      const position = positionBefore({ blocks: s.blocks, links: s.links, kinds: s.kinds }, target.topicId, '', target.before)
      s.createImageBlocks(target.topicId, position, images)
    }
  } catch (e) {
    useStore.setState({ error: `image not saved: ${String(e)}` })
  }
}

/** Comincia a ricevere i file trascinati nella finestra; restituisce la funzione che smette. */
export function listenFileDrops(): Promise<() => void> {
  // Gli eventi «over» non hanno i percorsi: si tengono quelli di «enter».
  let images: string[] = []
  return getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === 'leave') {
      images = []
      hideLine()
      return
    }
    if (payload.type === 'enter' || payload.type === 'drop') images = payload.paths.filter(isImagePath)
    // La posizione è in pixel fisici: quelli della pagina sono più grandi quando Windows ingrandisce lo schermo.
    const ratio = window.devicePixelRatio || 1
    const x = payload.position.x / ratio
    const y = payload.position.y / ratio
    const target = images.length > 0 ? dropTargetAt(x, y) : null
    if (payload.type === 'drop') {
      hideLine()
      if (target) void dropImages(target, images)
      images = []
      return
    }
    if (images.length > 0) {
      if (y < EDGE) window.scrollBy(0, -SPEED)
      else if (y > window.innerHeight - EDGE) window.scrollBy(0, SPEED)
    }
    if (target) showLine(target.kind === 'text' ? textLine(target.editor, target.pos) : target.line)
    else hideLine()
  })
}
