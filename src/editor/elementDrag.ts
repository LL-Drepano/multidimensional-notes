import type { Node as PmNode } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { MAX_COLUMNS, fitIntoColumn, normalizeColumns } from './Columns'

/**
 * Trascinamento degli elementi del testo con la maniglia «⠿» (19 dicembre
 * 2026, con le colonne). Si usano gli eventi del puntatore e non il
 * trascinamento HTML dell'estensione della maniglia, che nella finestra di
 * Tauri su Windows è intercettato per ricevere i file (come per i blocchi,
 * components/blockDrag.ts).
 *
 * Un elemento si lascia sopra o sotto un altro elemento del testo o di una
 * colonna, oppure alla sua sinistra o alla sua destra: accanto a un elemento
 * del testo nascono due colonne, accanto a un elemento di una colonna nasce
 * una colonna nuova (al massimo MAX_COLUMNS). Le colonne intere si spostano
 * solo sopra o sotto gli elementi del testo.
 */

export interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

/** Elemento su cui si può lasciare l'elemento trascinato. */
export interface Slot {
  pos: number
  box: Box
}

/** Colonna, con gli elementi che contiene. */
export interface ColumnSlot extends Slot {
  children: Slot[]
}

/** Elemento del testo; per le colonne, anche le colonne. */
export interface Row extends Slot {
  columns?: ColumnSlot[]
}

/** Elemento trascinato. */
export interface Dragged {
  pos: number
  /** Vero se è un elemento di colonne intero. */
  isColumns: boolean
  /** Posizione delle colonne che contengono l'elemento trascinato, se è in una colonna. */
  columnsPos: number | null
  /** Vero se l'elemento trascinato è l'unico della sua colonna. */
  aloneInColumn: boolean
}

export type DropKind = 'before' | 'after' | 'left' | 'right'

/**
 * Dove lasciare l'elemento: rispetto all'elemento in `pos`. `mark` è ciò che
 * lo mostra sullo schermo: sopra e sotto una linea; ai lati il riquadro della
 * colonna nuova, nel posto e con la larghezza che avrà (richiesta dell'utente
 * del 19 dicembre 2026: le linee verticali, al bordo dell'elemento o della
 * colonna, non facevano capire che cosa sarebbe successo, e fra due colonne
 * due linee diverse portavano alla stessa colonna nuova).
 */
export interface ElementDrop {
  kind: DropKind
  pos: number
  mark: Box
}

/** Spazio fra due colonne, in pixel (`gap` di `.columns` in index.css), quando non si può misurare. */
const COLUMN_GAP = 38.4

/** Riquadro della colonna numero `index` (da 0) quando `area` contiene `count` colonne uguali. */
function columnBox(area: Box, count: number, index: number, gap: number): Box {
  const width = (area.right - area.left - gap * (count - 1)) / count
  const left = area.left + index * (width + gap)
  return { left, right: left + width, top: area.top, bottom: area.bottom }
}

/** Larghezza, in pixel, della zona ai lati di un elemento in cui il rilascio crea una colonna. */
export function sideZone(box: Box): number {
  return Math.min(80, (box.right - box.left) * 0.2)
}

const verticalDistance = (box: Box, y: number) => (y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0)
const horizontalDistance = (box: Box, x: number) => (x < box.left ? box.left - x : x > box.right ? x - box.right : 0)

function nearest<T extends Slot>(slots: T[], distance: (box: Box) => number): T | undefined {
  let best: T | undefined
  let bestDistance = Infinity
  for (const slot of slots) {
    const d = distance(slot.box)
    if (d < bestDistance) {
      best = slot
      bestDistance = d
    }
  }
  return best
}

const visible = (box: Box) => box.bottom - box.top > 0 && box.right - box.left > 0

/** Dove va l'elemento trascinato se si rilascia il puntatore in (`x`, `y`). */
export function chooseDrop(rows: Row[], x: number, y: number, dragged: Dragged): ElementDrop | null {
  const shown = rows.filter((r) => visible(r.box))
  const row = nearest(shown, (b) => verticalDistance(b, y))
  if (!row) return null
  /*
   * Sopra o sotto un elemento: una linea a metà dello spazio fra l'elemento e
   * quello prima (o dopo), fra i `slots` dello stesso livello. Sotto un
   * elemento e sopra il seguente l'elemento trascinato va nello stesso posto,
   * e la linea è una sola (richiesta dell'utente del 19 dicembre 2026: sotto
   * le colonne e sopra il testo seguente comparivano due linee vicine).
   */
  const vertical = <T extends Slot>(slots: T[], slot: T, kind: 'before' | 'after' = y < (slot.box.top + slot.box.bottom) / 2 ? 'before' : 'after'): ElementDrop => {
    const { box } = slot
    const i = slots.indexOf(slot)
    const neighbor = kind === 'before' ? slots[i - 1]?.box : slots[i + 1]?.box
    const middle = kind === 'before' ? (neighbor ? (neighbor.bottom + box.top) / 2 : box.top - 1) : neighbor ? (box.bottom + neighbor.top) / 2 : box.bottom + 1
    return { kind, pos: slot.pos, mark: { left: box.left, right: box.right, top: middle - 1, bottom: middle + 1 } }
  }

  // Le colonne intere vanno solo sopra o sotto gli elementi del testo.
  if (dragged.isColumns || !row.columns) {
    if (!dragged.isColumns && row.pos !== dragged.pos) {
      // Accanto a un elemento del testo nascono due colonne, ognuna larga metà del testo.
      const zone = sideZone(row.box)
      if (x < row.box.left + zone) return { kind: 'left', pos: row.pos, mark: columnBox(row.box, 2, 0, COLUMN_GAP) }
      if (x > row.box.right - zone) return { kind: 'right', pos: row.pos, mark: columnBox(row.box, 2, 1, COLUMN_GAP) }
    }
    return vertical(shown, row)
  }

  // Sopra o sotto le colonne, fuori dal loro contorno: l'elemento va sopra o sotto le colonne intere.
  if (y < row.box.top) return vertical(shown, row, 'before')
  if (y > row.box.bottom) return vertical(shown, row, 'after')
  const column = nearest(
    row.columns.filter((c) => visible(c.box)),
    (b) => horizontalDistance(b, x),
  )
  const children = column ? column.children.filter((c) => visible(c.box)) : []
  const child = nearest(children, (b) => verticalDistance(b, y))
  if (!column || !child) return vertical(shown, row)
  // Una colonna in più solo se le colonne non sono già MAX_COLUMNS, o se l'elemento lascia vuota una colonna delle stesse colonne.
  const sameColumns = dragged.columnsPos === row.pos && dragged.aloneInColumn
  const canAddColumn = sameColumns || row.columns.length < MAX_COLUMNS
  if (canAddColumn && child.pos !== dragged.pos) {
    const zone = sideZone(column.box)
    const side = x < column.box.left + zone ? 'left' : x > column.box.right - zone ? 'right' : null
    if (side) {
      // La colonna nuova, nel posto che avrà fra le colonne, tutte larghe uguali dopo il rilascio: a destra della prima
      // colonna e a sinistra della seconda il riquadro è lo stesso.
      const columns = row.columns
      const gap = columns.length > 1 ? columns[1].box.left - columns[0].box.right : COLUMN_GAP
      const from = sameColumns ? columns.findIndex((c) => c.children.some((ch) => ch.pos === dragged.pos)) : -1
      let index = columns.indexOf(column) + (side === 'right' ? 1 : 0)
      if (from >= 0 && from < index) index -= 1
      const count = sameColumns ? columns.length : columns.length + 1
      return { kind: side, pos: child.pos, mark: columnBox(row.box, count, index, gap) }
    }
  }
  return vertical(children, child)
}

/** Toglie la larghezza scelta dalle colonne dell'elemento di colonne in `pos`: tornano tutte uguali. */
function equalColumns(tr: Transaction, pos: number) {
  const columns = tr.doc.nodeAt(pos)
  if (!columns || columns.type.name !== 'columns') return
  columns.forEach((column, offset) => {
    if (column.attrs.width != null) tr.setNodeMarkup(pos + 1 + offset, undefined, { ...column.attrs, width: null })
  })
}

/**
 * Sposta l'elemento in `from` nel punto indicato da `drop`. Restituisce null
 * se l'elemento resterebbe dov'è. Una colonna che resta vuota si toglie, e
 * colonne rimaste da sole diventano testo normale (`normalizeColumns`).
 */
export function moveElement(state: EditorState, from: number, drop: Pick<ElementDrop, 'kind' | 'pos'>): Transaction | null {
  const { doc, schema } = state
  const node = doc.nodeAt(from)
  const target = doc.nodeAt(drop.pos)
  const { columns: columnsType, column: columnType } = schema.nodes
  if (!node || !target || drop.pos === from || !columnsType || !columnType) return null
  const $from = doc.resolve(from)
  const $target = doc.resolve(drop.pos)
  const fromColumn = $from.parent.type === columnType && $from.parent.childCount === 1 ? $from.before($from.depth) : null
  const tr = state.tr

  if (drop.kind === 'before' || drop.kind === 'after') {
    const at = drop.kind === 'before' ? drop.pos : drop.pos + target.nodeSize
    if (at === from || at === from + node.nodeSize) return null
    if (node.type === columnsType && $target.depth > 0) return null
    // Un'immagine che entra in un'altra colonna, o in una colonna dal testo, ne prende la larghezza.
    const sameColumn = $target.parent.type === columnType && $from.parent === $target.parent && $from.before() === $target.before()
    tr.insert(at, $target.parent.type === columnType && !sameColumn ? fitIntoColumn(node) : node)
  } else if ($target.parent.type === columnType) {
    if (node.type === columnsType) return null
    const columnPos = $target.before($target.depth)
    const at = drop.kind === 'left' ? columnPos : columnPos + $target.parent.nodeSize
    if (fromColumn !== null && (at === fromColumn || at === fromColumn + $from.parent.nodeSize)) return null
    tr.insert(at, columnType.create(null, fitIntoColumn(node)))
    equalColumns(tr, $target.before($target.depth - 1))
  } else {
    if (node.type === columnsType || target.type === columnsType) return null
    const pair = drop.kind === 'left' ? [node, target] : [target, node]
    const cells = pair.map((n) => columnType.create(null, fitIntoColumn(n)))
    tr.replaceWith(drop.pos, drop.pos + target.nodeSize, columnsType.create(null, cells))
  }

  // Poi si toglie l'elemento dal posto di prima; con lui la sua colonna, se resta vuota.
  if (!removeElement(tr, tr.mapping.map(from, 1))) return null
  // Colonne rimaste con una colonna sola: il loro contenuto torna nel testo.
  normalizeColumns(tr)
  return tr.scrollIntoView()
}

/**
 * Toglie l'elemento in `pos`, e con lui la sua colonna se resta vuota (le
 * altre colonne tornano larghe uguali). Restituisce falso se in `pos` non c'è
 * un elemento.
 */
function removeElement(tr: Transaction, pos: number): boolean {
  const node = tr.doc.nodeAt(pos)
  if (!node) return false
  const $pos = tr.doc.resolve(pos)
  if ($pos.parent.type.name === 'column' && $pos.parent.childCount === 1) {
    const columnPos = $pos.before($pos.depth)
    const columnsPos = $pos.before($pos.depth - 1)
    tr.delete(columnPos, columnPos + $pos.parent.nodeSize)
    equalColumns(tr, columnsPos)
  } else {
    tr.delete(pos, pos + node.nodeSize)
  }
  return true
}

/**
 * Vero se «Delete» cambia qualcosa. Non lo cambia per una riga vuota alla fine
 * del testo dopo un elemento che non è un paragrafo, o da sola nel testo:
 * l'editor la rimette subito, perché il testo finisce sempre con un paragrafo
 * (estensione TrailingNode di Tiptap; segnalazione dell'utente del 19 dicembre
 * 2026: «Delete» non faceva niente).
 */
export function canDeleteElement(state: EditorState, pos: number): boolean {
  const node = state.doc.nodeAt(pos)
  if (!node) return false
  const $pos = state.doc.resolve(pos)
  const last = $pos.depth === 0 && pos + node.nodeSize === state.doc.content.size
  if (!last || node.type.name !== 'paragraph' || node.content.size > 0) return true
  const before = $pos.nodeBefore
  return !!before && before.type.name === 'paragraph'
}

/**
 * «Delete» del menu della maniglia: toglie l'elemento in `pos`. Un testo che
 * resterebbe vuoto riceve un paragrafo vuoto.
 */
export function deleteElement(state: EditorState, pos: number): Transaction | null {
  const tr = state.tr
  if (!removeElement(tr, pos)) return null
  normalizeColumns(tr)
  if (tr.doc.childCount === 0) tr.insert(0, state.schema.nodes.paragraph.create())
  return tr
}

/** «Duplicate» del menu della maniglia: una copia dell'elemento in `pos` subito sotto di lui. */
export function duplicateElement(state: EditorState, pos: number): Transaction | null {
  const node = state.doc.nodeAt(pos)
  if (!node) return null
  return state.tr.insert(pos + node.nodeSize, node).scrollIntoView()
}

/** Vero se accanto all'elemento in `pos` si può aggiungere una colonna di testo (`addTextBeside`). */
export function canAddTextBeside(state: EditorState, pos: number): boolean {
  const node = state.doc.nodeAt(pos)
  if (!node || node.type.name === 'columns') return false
  const $pos = state.doc.resolve(pos)
  if ($pos.parent.type.name !== 'column') return $pos.depth === 0
  return $pos.node($pos.depth - 1).childCount < MAX_COLUMNS
}

/**
 * «Text on the left» e «Text on the right» del menu della maniglia (richiesta
 * dell'utente del 19 dicembre 2026: non era chiaro come mettere del testo
 * accanto a un'immagine): accanto all'elemento nasce una colonna con un
 * paragrafo vuoto, che riceve il cursore. Un elemento del testo diventa due
 * colonne; accanto a un elemento di una colonna nasce una colonna nuova.
 */
export function addTextBeside(state: EditorState, pos: number, side: 'left' | 'right'): Transaction | null {
  if (!canAddTextBeside(state, pos)) return null
  const { schema } = state
  const node = state.doc.nodeAt(pos)!
  const $pos = state.doc.resolve(pos)
  const { columns: columnsType, column: columnType, paragraph } = schema.nodes
  const text = columnType.create(null, paragraph.create())
  const tr = state.tr
  let textPos: number
  if ($pos.parent.type === columnType) {
    const columnPos = $pos.before($pos.depth)
    const at = side === 'left' ? columnPos : columnPos + $pos.parent.nodeSize
    tr.insert(at, text)
    equalColumns(tr, $pos.before($pos.depth - 1))
    textPos = at + 1
  } else {
    const element = columnType.create(null, fitIntoColumn(node))
    tr.replaceWith(pos, pos + node.nodeSize, columnsType.create(null, side === 'left' ? [text, element] : [element, text]))
    textPos = side === 'left' ? pos + 2 : pos + 1 + element.nodeSize + 1
  }
  return tr.setSelection(TextSelection.create(tr.doc, textPos + 1)).scrollIntoView()
}

/** Contorno di un nodo del testo sullo schermo. */
function boxOf(view: EditorView, pos: number): Box | null {
  const dom = view.nodeDOM(pos)
  if (!(dom instanceof HTMLElement)) return null
  const { left, right, top, bottom } = dom.getBoundingClientRect()
  return { left, right, top, bottom }
}

/** Elementi del testo, con le colonne e i loro elementi, e i loro contorni sullo schermo. */
export function rowsOf(view: EditorView): Row[] {
  const rows: Row[] = []
  view.state.doc.forEach((node: PmNode, pos: number) => {
    const box = boxOf(view, pos)
    if (!box) return
    if (node.type.name !== 'columns') {
      rows.push({ pos, box })
      return
    }
    const columns: ColumnSlot[] = []
    node.forEach((column, columnOffset) => {
      const columnPos = pos + 1 + columnOffset
      const columnBox = boxOf(view, columnPos)
      if (!columnBox) return
      const children: Slot[] = []
      column.forEach((_child, childOffset) => {
        const childPos = columnPos + 1 + childOffset
        const childBox = boxOf(view, childPos)
        if (childBox) children.push({ pos: childPos, box: childBox })
      })
      columns.push({ pos: columnPos, box: columnBox, children })
    })
    rows.push({ pos, box, columns })
  })
  return rows
}

/** Informazioni sull'elemento trascinato che servono a `chooseDrop`. */
export function draggedAt(state: EditorState, pos: number): Dragged | null {
  const node = state.doc.nodeAt(pos)
  if (!node) return null
  const $pos = state.doc.resolve(pos)
  const inColumn = $pos.parent.type.name === 'column'
  return {
    pos,
    isColumns: node.type.name === 'columns',
    columnsPos: inColumn ? $pos.before($pos.depth - 1) : null,
    aloneInColumn: inColumn && $pos.parent.childCount === 1,
  }
}

/** Distanza dal bordo della finestra, in pixel, entro cui la pagina scorre da sola durante il trascinamento. */
const EDGE = 60
/** Pixel di scorrimento a ogni fotogramma vicino al bordo. */
const SPEED = 14

/**
 * Trascina l'elemento in `from`: una linea mostra dove andrà (orizzontale
 * sopra o sotto un elemento, verticale ai lati); al rilascio l'elemento si
 * sposta. Esc annulla. `done` si chiama alla fine, spostato o no.
 */
/** Grandezza massima, in pixel, della copia dell'elemento che segue il puntatore. */
const GHOST_WIDTH = 240
const GHOST_HEIGHT = 160

/**
 * Copia rimpicciolita e trasparente dell'elemento trascinato, che segue il
 * puntatore (richiesta dell'utente del 19 dicembre 2026, come in Notion):
 * ricorda che cosa si sta spostando anche quando l'elemento è uscito dalla
 * finestra. Di un'immagine si copia solo l'immagine, senza lo spazio intorno.
 * La copia sta dentro due contenitori con le classi dell'editor, perché le
 * regole di index.css valgono solo dentro `.rich-editor .tiptap`.
 */
function ghostOf(view: EditorView, dom: Node | null): HTMLElement | null {
  if (!(dom instanceof HTMLElement)) return null
  const source = dom.querySelector<HTMLElement>('.image__frame') ?? dom
  const { width, height } = source.getBoundingClientRect()
  if (width === 0 || height === 0) return null
  const scale = Math.min(1, GHOST_WIDTH / width, GHOST_HEIGHT / height)
  const copy = source.cloneNode(true) as HTMLElement
  copy.classList.remove('element--dragging', 'ProseMirror-selectednode')
  const editor = document.createElement('div')
  editor.className = view.dom.closest('.rich-editor')?.className ?? 'rich-editor'
  Object.assign(editor.style, { width: `${width}px`, transform: `scale(${scale})`, transformOrigin: 'top left', margin: '0' })
  const text = document.createElement('div')
  text.className = 'tiptap'
  text.append(copy)
  editor.append(text)
  const ghost = document.createElement('div')
  ghost.className = 'element-ghost'
  Object.assign(ghost.style, { width: `${width * scale}px`, height: `${height * scale}px` })
  ghost.append(editor)
  document.body.append(ghost)
  return ghost
}

export function startElementDrag(view: EditorView, from: number, start: { x: number; y: number }, done: () => void) {
  const dragged = draggedAt(view.state, from)
  if (!dragged) return done()
  const draggedDom = view.nodeDOM(from)
  const ghost = ghostOf(view, draggedDom)
  const line = document.createElement('div')
  line.className = 'element-drop'
  const label = document.createElement('span')
  label.className = 'element-drop__label'
  label.textContent = 'New column'
  line.append(label)
  document.body.append(line)
  document.body.classList.add('dragging-element')
  if (draggedDom instanceof HTMLElement) draggedDom.classList.add('element--dragging')

  let { x, y } = start
  let drop: ElementDrop | null = null
  const place = () => {
    if (ghost) {
      // La copia sta in basso a destra del puntatore, o dall'altra parte se lì uscirebbe dalla finestra.
      const { width, height } = ghost.getBoundingClientRect()
      const left = x + 14 + width > window.innerWidth ? x - 14 - width : x + 14
      const top = y + 14 + height > window.innerHeight ? y - 14 - height : y + 14
      Object.assign(ghost.style, { left: `${left}px`, top: `${top}px` })
    }
    drop = chooseDrop(rowsOf(view), x, y, dragged)
    const side = drop?.kind === 'left' || drop?.kind === 'right'
    line.classList.toggle('element-drop--column', side)
    label.hidden = !side
    if (!drop) {
      line.style.display = 'none'
      return
    }
    const { left, right, top, bottom } = drop.mark
    Object.assign(line.style, {
      display: side ? 'flex' : 'block',
      left: `${left}px`,
      top: `${top}px`,
      width: `${right - left}px`,
      height: `${bottom - top}px`,
    })
  }

  let frame = 0
  const tick = () => {
    if (y < EDGE) window.scrollBy(0, -SPEED)
    else if (y > window.innerHeight - EDGE) window.scrollBy(0, SPEED)
    place()
    frame = requestAnimationFrame(tick)
  }
  const move = (e: PointerEvent) => {
    x = e.clientX
    y = e.clientY
  }
  const finish = (dropped: boolean) => {
    cancelAnimationFrame(frame)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('keydown', key, true)
    line.remove()
    ghost?.remove()
    document.body.classList.remove('dragging-element')
    if (draggedDom instanceof HTMLElement) draggedDom.classList.remove('element--dragging')
    const chosen = drop as ElementDrop | null
    if (dropped && chosen && !view.isDestroyed) {
      const tr = moveElement(view.state, from, chosen)
      if (tr) view.dispatch(tr)
    }
    done()
  }
  const up = () => finish(true)
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    // Esc annulla solo il trascinamento: non deve anche uscire dal testo o tornare alla pagina precedente.
    e.preventDefault()
    e.stopPropagation()
    finish(false)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('keydown', key, true)
  place()
  frame = requestAnimationFrame(tick)
}
