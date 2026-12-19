import { Extension, Node, mergeAttributes } from '@tiptap/core'
import type { Node as PmNode, NodeType, Schema } from '@tiptap/pm/model'
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView, type NodeView } from '@tiptap/pm/view'

/**
 * Colonne, come in Notion (richiesta dell'utente del 19 dicembre 2026, per
 * mettere due immagini una accanto all'altra): l'elemento `columns` contiene
 * da due a quattro elementi `column`, ognuno con qualunque contenuto del
 * testo. Le colonne stanno solo nel testo, non dentro un elenco, un callout o
 * un'altra colonna: il documento accetta `columns` fra i suoi figli diretti,
 * mentre il contenuto delle colonne (`block+`) non le comprende.
 *
 * La larghezza di una colonna è un peso (`width`, 1 se manca): le colonne si
 * dividono lo spazio in proporzione ai pesi. Si cambia trascinando la linea
 * fra due colonne. Le colonne si creano dal menu «/» o trascinando un
 * elemento con la maniglia «⠿» a destra o a sinistra di un altro elemento
 * (editor/elementDrag.ts).
 */

export const MIN_COLUMNS = 2
export const MAX_COLUMNS = 4
/** Larghezza minima di una colonna, in pixel, quando si trascina la linea fra due colonne. */
const MIN_COLUMN_PX = 80

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    columns: {
      /** Inserisce `count` colonne vuote al posto dell'elemento vuoto con il cursore, o dopo l'elemento con il cursore. */
      insertColumns: (count: number) => ReturnType
    }
  }
}

/** Documento che accetta le colonne fra i suoi elementi (al posto del documento di StarterKit). */
export const ColumnsDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: '(block | columns)+',
})

/** Peso della larghezza di una colonna. */
export function columnWeight(node: PmNode): number {
  const width = Number(node.attrs.width)
  return Number.isFinite(width) && width > 0 ? width : 1
}

/** Pesi di due colonne vicine dopo aver spostato di `dx` pixel la linea fra loro (larghe `left` e `right` pixel). */
export function resizedWeights(left: number, right: number, leftWeight: number, rightWeight: number, dx: number) {
  const total = left + right
  const min = Math.min(MIN_COLUMN_PX, total / 2)
  const newLeft = Math.min(Math.max(left + dx, min), total - min)
  const weights = leftWeight + rightWeight
  const a = Math.round(((weights * newLeft) / total) * 1000) / 1000
  return [a, Math.round((weights - a) * 1000) / 1000] as const
}

/** Colonne con un paragrafo vuoto ciascuna. */
export function emptyColumns(schema: Schema, count: number): PmNode {
  const { columns, column, paragraph } = schema.nodes
  const n = Math.min(Math.max(count, MIN_COLUMNS), MAX_COLUMNS)
  return columns.create(null, Array.from({ length: n }, () => column.create(null, paragraph.create())))
}

/**
 * Un'immagine che entra in una colonna perde la larghezza e l'allineamento
 * scelti fuori dalle colonne: occupa la larghezza della colonna, al massimo
 * la sua grandezza naturale (richiesta dell'utente del 19 dicembre 2026: due
 * immagini allineate una a sinistra e una a destra restavano lontane, ai due
 * bordi delle colonne). Gli altri elementi restano uguali.
 */
export function fitIntoColumn(node: PmNode): PmNode {
  if (node.type.name !== 'image') return node
  return node.type.create({ ...node.attrs, align: 'center', width: null, height: null }, node.content, node.marks)
}

/**
 * Sistema le colonne dopo una modifica, aggiungendo i passi a `tr`: un
 * elemento `columns` con una sola colonna diventa il contenuto di quella
 * colonna, uno senza colonne si toglie. Un'immagine di una colonna allineata a
 * sinistra o a destra è entrata nella colonna prima di `fitIntoColumn` (o vi è
 * stata incollata) e riceve la stessa correzione. Restituisce vero se ha
 * cambiato qualcosa.
 */
export function normalizeColumns(tr: Transaction): boolean {
  const type = tr.doc.type.schema.nodes.columns as NodeType | undefined
  if (!type) return false
  const found: { pos: number; node: PmNode }[] = []
  tr.doc.forEach((node, pos) => {
    if (node.type === type && node.childCount < MIN_COLUMNS) found.push({ pos, node })
  })
  for (const { pos, node } of found.reverse()) {
    const content = node.firstChild?.content
    if (content && content.size > 0) tr.replaceWith(pos, pos + node.nodeSize, content)
    else tr.delete(pos, pos + node.nodeSize)
  }
  const images: { pos: number; node: PmNode }[] = []
  tr.doc.descendants((node, pos, parent) => {
    if (node.type.name === 'image' && parent?.type.name === 'column' && ['left', 'right'].includes(node.attrs.align)) {
      images.push({ pos, node })
    }
    return node.type === type || node.type.name === 'column'
  })
  for (const { pos, node } of images) tr.setNodeMarkup(pos, undefined, fitIntoColumn(node).attrs)
  return found.length > 0 || images.length > 0
}

/** Posizione dell'elemento del documento che contiene `pos` (il figlio diretto del documento). */
function topLevelAt(state: EditorState, pos: number) {
  const $pos = state.doc.resolve(pos)
  if ($pos.depth < 1) return null
  return { pos: $pos.before(1), node: $pos.node(1) }
}

/** Profondità della colonna che contiene la posizione, o -1. */
function columnDepth($pos: ReturnType<EditorState['doc']['resolve']>): number {
  for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === 'column') return d
  return -1
}

/**
 * Freccia giù nell'ultima riga di una colonna, o freccia su nella prima: il
 * cursore esce dalle colonne, sotto o sopra, invece di passare alla colonna
 * accanto (come in Notion). Sotto le ultime colonne del testo si crea un
 * paragrafo vuoto.
 */
function leaveColumns(view: EditorView, dir: 'up' | 'down'): boolean {
  const { state } = view
  const { $head, empty } = state.selection
  if (!empty) return false
  const depth = columnDepth($head)
  if (depth < 0 || !view.endOfTextblock(dir)) return false
  const columnStart = $head.start(depth)
  const columnEnd = $head.end(depth)
  // L'elemento di testo con il cursore deve essere l'ultimo (o il primo) della colonna.
  const textblockDepth = $head.depth
  const next =
    dir === 'down'
      ? Selection.findFrom(state.doc.resolve($head.after(textblockDepth)), 1, true)
      : Selection.findFrom(state.doc.resolve($head.before(textblockDepth)), -1, true)
  if (next && next.from >= columnStart && next.to <= columnEnd) return false
  const columnsPos = $head.before(depth - 1)
  const columns = $head.node(depth - 1)
  const tr = state.tr
  if (dir === 'up') {
    tr.setSelection(Selection.near(state.doc.resolve(columnsPos), -1))
  } else {
    const after = columnsPos + columns.nodeSize
    if (after >= state.doc.content.size) {
      tr.insert(after, state.schema.nodes.paragraph.create())
      tr.setSelection(TextSelection.create(tr.doc, after + 1))
    } else {
      tr.setSelection(Selection.near(tr.doc.resolve(after), 1))
    }
  }
  view.dispatch(tr.scrollIntoView())
  return true
}

/**
 * Vista di una colonna: il contenuto e, dalla seconda colonna in poi, la
 * linea a sinistra che si trascina per cambiare la larghezza delle due
 * colonne che separa.
 */
class ColumnView implements NodeView {
  dom: HTMLElement
  contentDOM: HTMLElement
  private handle: HTMLElement
  private node: PmNode
  private view: EditorView
  private getPos: () => number | undefined

  constructor(node: PmNode, view: EditorView, getPos: () => number | undefined) {
    this.node = node
    this.view = view
    this.getPos = getPos
    this.dom = document.createElement('div')
    this.dom.className = 'column'
    this.dom.dataset.type = 'column'
    this.handle = document.createElement('div')
    this.handle.className = 'column__resize'
    this.handle.contentEditable = 'false'
    this.handle.title = 'Drag to change the width of the columns'
    this.handle.addEventListener('pointerdown', (e) => this.resize(e))
    this.contentDOM = document.createElement('div')
    this.contentDOM.className = 'column__content'
    this.dom.append(this.handle, this.contentDOM)
    this.render()
  }

  private render() {
    this.dom.style.flexGrow = String(columnWeight(this.node))
  }

  update(node: PmNode) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render()
    return true
  }

  ignoreMutation(mutation: MutationRecord | { type: 'selection'; target: globalThis.Node }) {
    return mutation.type !== 'selection' && !this.contentDOM.contains(mutation.target)
  }

  stopEvent(event: Event) {
    return this.handle.contains(event.target as globalThis.Node)
  }

  /** Trascinamento della linea a sinistra della colonna. */
  private resize(e: PointerEvent) {
    const pos = this.getPos()
    const previous = this.dom.previousElementSibling as HTMLElement | null
    if (pos === undefined || !previous || e.button !== 0) return
    e.preventDefault()
    const $pos = this.view.state.doc.resolve(pos)
    const index = $pos.index()
    const before = $pos.parent.child(index - 1)
    const startX = e.clientX
    const left = previous.getBoundingClientRect().width
    const right = this.dom.getBoundingClientRect().width
    let weights = [columnWeight(before), columnWeight(this.node)] as const
    document.body.classList.add('resizing-columns')
    const move = (ev: PointerEvent) => {
      weights = resizedWeights(left, right, columnWeight(before), columnWeight(this.node), ev.clientX - startX)
      previous.style.flexGrow = String(weights[0])
      this.dom.style.flexGrow = String(weights[1])
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('resizing-columns')
      const now = this.getPos()
      if (now === undefined) return
      const beforePos = now - before.nodeSize
      const tr = this.view.state.tr
        .setNodeMarkup(beforePos, undefined, { ...before.attrs, width: weights[0] })
        .setNodeMarkup(now, undefined, { ...this.node.attrs, width: weights[1] })
      this.view.dispatch(tr)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
}

export const Column = Node.create({
  name: 'column',
  content: 'block+',
  // Backspace all'inizio di una colonna non la unisce alla colonna prima.
  isolating: true,

  addAttributes() {
    return {
      width: {
        default: null,
        parseHTML: (element: HTMLElement) => Number(element.getAttribute('data-width')) || null,
        renderHTML: (attributes: Record<string, unknown>) => (attributes.width ? { 'data-width': attributes.width } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'column', class: 'column' }), 0]
  },

  addNodeView() {
    return ({ node, view, getPos }) => new ColumnView(node, view, getPos)
  },
})

export const Columns = Node.create({
  name: 'columns',
  content: 'column+',
  // Selezionabile come elemento intero, per esempio per cancellarlo.
  selectable: true,

  parseHTML() {
    return [{ tag: 'div[data-type="columns"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'columns', class: 'columns' }), 0]
  },

  addCommands() {
    return {
      insertColumns:
        (count) =>
        ({ state, tr, dispatch }) => {
          const top = topLevelAt(state, state.selection.from)
          if (!top) return false
          const columns = emptyColumns(state.schema, count)
          const emptyParagraph = top.node.type.name === 'paragraph' && top.node.content.size === 0
          const at = emptyParagraph ? top.pos : top.pos + top.node.nodeSize
          if (dispatch) {
            if (emptyParagraph) tr.replaceWith(top.pos, top.pos + top.node.nodeSize, columns)
            else tr.insert(at, columns)
            // Il cursore va nel paragrafo della prima colonna: columns, column, paragraph.
            tr.setSelection(TextSelection.create(tr.doc, at + 3))
          }
          return true
        },
    }
  },

  addKeyboardShortcuts() {
    return {
      ArrowDown: ({ editor }) => leaveColumns(editor.view, 'down'),
      ArrowUp: ({ editor }) => leaveColumns(editor.view, 'up'),
    }
  },

  // Un testo salvato con immagini da sistemare (normalizeColumns) si sistema appena si apre, non alla prima modifica.
  onCreate() {
    const tr = this.editor.state.tr
    if (normalizeColumns(tr)) this.editor.view.dispatch(tr.setMeta('addToHistory', false))
  },

  addProseMirrorPlugins() {
    return [
      // Le colonne con il cursore hanno la classe `columns--active`: index.css mostra i contorni delle loro colonne.
      new Plugin({
        key: new PluginKey('activeColumns'),
        props: {
          decorations: ({ doc, selection }) => {
            const { $from } = selection
            for (let depth = $from.depth; depth > 0; depth--) {
              const node = $from.node(depth)
              if (node.type.name !== 'columns') continue
              const pos = $from.before(depth)
              return DecorationSet.create(doc, [Decoration.node(pos, pos + node.nodeSize, { class: 'columns--active' })])
            }
            return null
          },
        },
      }),
      new Plugin({
        key: new PluginKey('normalizeColumns'),
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((t) => t.docChanged)) return null
          const tr = state.tr
          return normalizeColumns(tr) ? tr : null
        },
      }),
    ]
  },
})

/** Documento con le colonne, colonne e colonna: si mettono al posto del documento di StarterKit. */
export const ColumnsKit = Extension.create({
  name: 'columnsKit',
  addExtensions() {
    return [ColumnsDocument, Columns, Column]
  },
})
