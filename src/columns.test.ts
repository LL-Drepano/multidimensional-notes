import { getSchema } from '@tiptap/core'
import { Fragment, type Node as PmNode } from '@tiptap/pm/model'
import { EditorState } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { columnWeight, emptyColumns, normalizeColumns, resizedWeights } from './editor/Columns'
import {
  addTextBeside,
  canAddTextBeside,
  canDeleteElement,
  chooseDrop,
  deleteElement,
  duplicateElement,
  moveElement,
  type Box,
  type Dragged,
  type Row,
} from './editor/elementDrag'
import { editorExtensions } from './editorExtensions'

const schema = getSchema(editorExtensions(''))

const p = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] })
const col = (...content: object[]) => ({ type: 'column', content })
const cols = (...columns: object[]) => ({ type: 'columns', content: columns })
const stateOf = (...content: object[]) => EditorState.create({ schema, doc: schema.nodeFromJSON({ type: 'doc', content }) })

/** Struttura del documento in breve: i testi dei paragrafi, le colonne fra parentesi quadre. */
function shape(node: PmNode): string {
  if (node.type.name === 'paragraph') return node.textContent
  const inner: string[] = []
  node.forEach((child) => inner.push(shape(child)))
  if (node.type.name === 'columns') return `[${inner.join(' | ')}]`
  return inner.join(', ')
}

/** Posizione del paragrafo con il testo indicato. */
function posOf(state: EditorState, text: string): number {
  let found = -1
  state.doc.descendants((node, pos) => {
    if (node.type.name === 'paragraph' && node.textContent === text) found = pos
  })
  return found
}

function move(state: EditorState, text: string, kind: 'before' | 'after' | 'left' | 'right', targetText: string) {
  const tr = moveElement(state, posOf(state, text), { kind, pos: posOf(state, targetText) })
  return tr ? shape(state.apply(tr).doc) : null
}

describe('colonne', () => {
  it('stanno solo fra gli elementi del testo, non dentro una colonna o un elenco', () => {
    const columns = emptyColumns(schema, 2)
    expect(schema.topNodeType.validContent(Fragment.from(columns))).toBe(true)
    expect(schema.nodes.column.validContent(Fragment.from(columns))).toBe(false)
    expect(schema.nodes.listItem.validContent(Fragment.from([schema.nodes.paragraph.create(), columns]))).toBe(false)
  })

  it('nuove colonne: da due a quattro, ognuna con un paragrafo vuoto', () => {
    expect(emptyColumns(schema, 3).childCount).toBe(3)
    expect(emptyColumns(schema, 1).childCount).toBe(2)
    expect(emptyColumns(schema, 9).childCount).toBe(4)
    expect(emptyColumns(schema, 2).firstChild?.firstChild?.type.name).toBe('paragraph')
  })

  it('colonne rimaste con una colonna sola diventano il contenuto di quella colonna', () => {
    const state = stateOf(p('a'), cols(col(p('b'), p('c'))), p('d'))
    const tr = state.tr
    expect(normalizeColumns(tr)).toBe(true)
    expect(shape(tr.doc)).toBe('a, b, c, d')
    expect(normalizeColumns(stateOf(cols(col(p('a')), col(p('b')))).tr)).toBe(false)
  })

  it('la linea fra due colonne cambia i loro pesi, senza farle più strette del minimo', () => {
    expect(resizedWeights(300, 300, 1, 1, 60)).toEqual([1.2, 0.8])
    expect(resizedWeights(300, 300, 1, 1, -1000)).toEqual([0.267, 1.733])
    expect(columnWeight(schema.nodes.column.create(null, schema.nodes.paragraph.create()))).toBe(1)
    expect(columnWeight(schema.nodes.column.create({ width: 1.5 }, schema.nodes.paragraph.create()))).toBe(1.5)
  })
})

describe('spostamento degli elementi con «⠿»', () => {
  it('sopra o sotto un altro elemento', () => {
    const state = stateOf(p('a'), p('b'), p('c'))
    expect(move(state, 'a', 'after', 'c')).toBe('b, c, a')
    expect(move(state, 'c', 'before', 'a')).toBe('c, a, b')
    // Lasciato dov'era: nessuna modifica.
    expect(move(state, 'a', 'before', 'b')).toBeNull()
    expect(move(state, 'b', 'after', 'a')).toBeNull()
  })

  it('accanto a un elemento del testo: nascono due colonne', () => {
    const state = stateOf(p('a'), p('b'), p('c'))
    expect(move(state, 'c', 'right', 'a')).toBe('[a | c], b')
    expect(move(state, 'c', 'left', 'a')).toBe('[c | a], b')
  })

  it('accanto a un elemento di una colonna: nasce una colonna, e le colonne tornano larghe uguali', () => {
    const state = stateOf(cols({ ...col(p('a')), attrs: { width: 2 } }, col(p('b'))), p('c'))
    const tr = moveElement(state, posOf(state, 'c'), { kind: 'left', pos: posOf(state, 'b') })
    const doc = state.apply(tr!).doc
    expect(shape(doc)).toBe('[a | c | b]')
    doc.firstChild?.forEach((column) => expect(column.attrs.width).toBeNull())
  })

  it('una colonna che resta vuota si toglie, e due colonne diventano testo normale', () => {
    const state = stateOf(cols(col(p('a')), col(p('b'))), p('c'))
    expect(move(state, 'a', 'after', 'c')).toBe('b, c, a')
    expect(move(state, 'b', 'left', 'a')).toBe('[b | a], c')
    // L'unico elemento di una colonna lasciato accanto alla sua colonna: nessuna modifica.
    expect(move(state, 'a', 'left', 'b')).toBeNull()
    const three = stateOf(cols(col(p('a'), p('x')), col(p('b')), col(p('c'))))
    expect(move(three, 'b', 'after', 'x')).toBe('[a, x, b | c]')
  })

  it('le colonne intere vanno solo sopra o sotto gli elementi del testo', () => {
    const state = stateOf(p('a'), cols(col(p('b')), col(p('c'))))
    const columnsPos = state.doc.child(0).nodeSize
    const tr = moveElement(state, columnsPos, { kind: 'before', pos: posOf(state, 'a') })
    expect(shape(state.apply(tr!).doc)).toBe('[b | c], a')
    expect(moveElement(state, columnsPos, { kind: 'right', pos: posOf(state, 'a') })).toBeNull()
  })
})

describe('menu della maniglia', () => {
  const apply = (state: EditorState, tr: ReturnType<typeof deleteElement>) => state.apply(tr!)

  it('«Delete» toglie l\'elemento, e con lui la colonna se resta vuota', () => {
    const state = stateOf(p('a'), cols(col(p('b')), col(p('c'), p('x'))), p('d'))
    expect(shape(apply(state, deleteElement(state, posOf(state, 'a'))).doc)).toBe('[b | c, x], d')
    expect(shape(apply(state, deleteElement(state, posOf(state, 'x'))).doc)).toBe('a, [b | c], d')
    expect(shape(apply(state, deleteElement(state, posOf(state, 'b'))).doc)).toBe('a, c, x, d')
    const alone = stateOf(p('a'))
    expect(apply(alone, deleteElement(alone, posOf(alone, 'a'))).doc.childCount).toBe(1)
  })

  it('niente «Delete» per la riga vuota finale che l\'editor rimetterebbe subito', () => {
    const empty = { type: 'paragraph' }
    const last = (state: EditorState) => state.doc.content.size - state.doc.lastChild!.nodeSize
    const afterColumns = stateOf(cols(col(p('a')), col(p('b'))), empty)
    expect(canDeleteElement(afterColumns, last(afterColumns))).toBe(false)
    const alone = stateOf(empty)
    expect(canDeleteElement(alone, 0)).toBe(false)
    const afterText = stateOf(p('a'), empty)
    expect(canDeleteElement(afterText, last(afterText))).toBe(true)
    const full = stateOf(cols(col(p('a')), col(p('b'))), p('c'))
    expect(canDeleteElement(full, last(full))).toBe(true)
    expect(canDeleteElement(afterColumns, 0)).toBe(true)
  })

  it('«Duplicate» mette una copia subito sotto', () => {
    const state = stateOf(p('a'), cols(col(p('b')), col(p('c'))))
    expect(shape(apply(state, duplicateElement(state, posOf(state, 'a'))).doc)).toBe('a, a, [b | c]')
    expect(shape(apply(state, duplicateElement(state, posOf(state, 'c'))).doc)).toBe('a, [b | c, c]')
  })

  it('«Text on the left» e «Text on the right»: una colonna con un paragrafo vuoto, con il cursore', () => {
    const state = stateOf(p('a'), cols(col(p('b')), col(p('c'))))
    const left = apply(state, addTextBeside(state, posOf(state, 'a'), 'left'))
    expect(shape(left.doc)).toBe('[ | a], [b | c]')
    expect(left.selection.$head.parent.type.name).toBe('paragraph')
    expect(left.selection.$head.parent.textContent).toBe('')
    expect(left.selection.$head.node(-1).type.name).toBe('column')
    expect(left.selection.$head.index(-2)).toBe(0)
    const right = apply(state, addTextBeside(state, posOf(state, 'b'), 'right'))
    expect(shape(right.doc)).toBe('a, [b |  | c]')
    expect(right.selection.$head.index(-2)).toBe(1)
  })

  it('niente testo accanto alle colonne intere né in colonne che sono già quattro', () => {
    const state = stateOf(p('a'), cols(col(p('b')), col(p('c')), col(p('d')), col(p('e'))))
    expect(canAddTextBeside(state, posOf(state, 'a'))).toBe(true)
    expect(canAddTextBeside(state, state.doc.child(0).nodeSize)).toBe(false)
    expect(canAddTextBeside(state, posOf(state, 'b'))).toBe(false)
    expect(addTextBeside(state, posOf(state, 'b'), 'left')).toBeNull()
  })
})

describe('immagini nelle colonne', () => {
  const img = (src: string, align = 'center', width: number | null = null) => ({
    type: 'image',
    attrs: { src, align, width, height: width },
  })
  /** Allineamento e larghezza delle immagini, nell'ordine del documento. */
  function images(doc: PmNode): string[] {
    const found: string[] = []
    doc.descendants((node) => {
      if (node.type.name === 'image') found.push(`${node.attrs.src} ${node.attrs.align} ${node.attrs.width}`)
    })
    return found
  }
  const posOfImage = (state: EditorState, src: string) => {
    let found = -1
    state.doc.descendants((node, pos) => {
      if (node.type.name === 'image' && node.attrs.src === src) found = pos
    })
    return found
  }

  it('due immagini affiancate perdono allineamento e larghezza: occupano le loro colonne', () => {
    const state = stateOf(img('a.png', 'left', 214), img('b.png', 'right', 224))
    const tr = moveElement(state, posOfImage(state, 'b.png'), { kind: 'right', pos: posOfImage(state, 'a.png') })
    expect(images(state.apply(tr!).doc)).toEqual(['a.png center null', 'b.png center null'])
  })

  it('un\'immagine che entra in una colonna, di lato o sopra un altro elemento, fa lo stesso', () => {
    const state = stateOf(img('a.png', 'left', 214), img('c.png', 'right', 300), cols(col(p('b')), col(p('x'))))
    const side = moveElement(state, posOfImage(state, 'a.png'), { kind: 'left', pos: posOf(state, 'b') })
    expect(images(state.apply(side!).doc)).toEqual(['c.png right 300', 'a.png center null'])
    const above = moveElement(state, posOfImage(state, 'a.png'), { kind: 'before', pos: posOf(state, 'x') })
    expect(images(state.apply(above!).doc)).toEqual(['c.png right 300', 'a.png center null'])
  })

  it('un\'immagine spostata nella sua stessa colonna mantiene la larghezza scelta', () => {
    const state = stateOf(cols(col(img('a.png', 'center', 150), p('b')), col(p('c'))))
    const tr = moveElement(state, posOfImage(state, 'a.png'), { kind: 'after', pos: posOf(state, 'b') })
    expect(images(state.apply(tr!).doc)).toEqual(['a.png center 150'])
  })

  it('le immagini allineate a sinistra o a destra già nelle colonne si sistemano; le altre restano', () => {
    const state = stateOf(img('t.png', 'left', 100), cols(col(img('a.png', 'left', 214)), col(img('b.png', 'center', 150))))
    const tr = state.tr
    expect(normalizeColumns(tr)).toBe(true)
    expect(images(tr.doc)).toEqual(['t.png left 100', 'a.png center null', 'b.png center 150'])
    expect(normalizeColumns(stateOf(cols(col(img('a.png')), col(p('b')))).tr)).toBe(false)
  })
})

describe('dove si lascia l\'elemento trascinato', () => {
  const box = (left: number, top: number, right: number, bottom: number): Box => ({ left, top, right, bottom })
  const dragged = (pos: number, extra: Partial<Dragged> = {}): Dragged => ({
    pos,
    isColumns: false,
    columnsPos: null,
    aloneInColumn: false,
    ...extra,
  })
  // Tre elementi del testo, larghi 600 pixel, alti 40, uno sotto l'altro.
  const rows: Row[] = [
    { pos: 0, box: box(100, 0, 700, 40) },
    { pos: 10, box: box(100, 50, 700, 90) },
    { pos: 20, box: box(100, 100, 700, 140) },
  ]

  it('sopra o sotto l\'elemento più vicino, secondo la metà in cui sta il puntatore', () => {
    expect(chooseDrop(rows, 400, 60, dragged(0))).toMatchObject({ kind: 'before', pos: 10 })
    expect(chooseDrop(rows, 400, 80, dragged(0))).toMatchObject({ kind: 'after', pos: 10 })
    expect(chooseDrop(rows, 400, 500, dragged(0))).toMatchObject({ kind: 'after', pos: 20 })
  })

  it('ai lati di un elemento: a sinistra o a destra, ma non accanto all\'elemento trascinato', () => {
    expect(chooseDrop(rows, 120, 60, dragged(0))).toMatchObject({ kind: 'left', pos: 10 })
    expect(chooseDrop(rows, 690, 60, dragged(0))).toMatchObject({ kind: 'right', pos: 10 })
    expect(chooseDrop(rows, 750, 60, dragged(0))).toMatchObject({ kind: 'right', pos: 10 })
    expect(chooseDrop(rows, 690, 60, dragged(10))).toMatchObject({ kind: 'before', pos: 10 })
    expect(chooseDrop(rows, 690, 80, dragged(0, { isColumns: true }))).toMatchObject({ kind: 'after', pos: 10 })
  })

  it('nelle colonne: l\'elemento più vicino della colonna sotto il puntatore, e al massimo quattro colonne', () => {
    const columnRow = (count: number): Row => ({
      pos: 30,
      box: box(100, 0, 700, 100),
      columns: Array.from({ length: count }, (_, i) => {
        const left = 100 + (600 / count) * i
        const right = left + 600 / count - 20
        return { pos: 31 + i * 10, box: box(left, 0, right, 100), children: [{ pos: 32 + i * 10, box: box(left, 0, right, 40) }] }
      }),
    })
    expect(chooseDrop([columnRow(2)], 500, 30, dragged(0))).toMatchObject({ kind: 'after', pos: 42 })
    // Sotto il contorno delle colonne: sotto le colonne intere.
    expect(chooseDrop([columnRow(2)], 500, 130, dragged(42))).toMatchObject({ kind: 'after', pos: 30 })
    expect(chooseDrop([columnRow(2)], 405, 30, dragged(0))).toMatchObject({ kind: 'left', pos: 42 })
    expect(chooseDrop([columnRow(4)], 105, 10, dragged(0))).toMatchObject({ kind: 'before', pos: 32 })
    // Con quattro colonne si può ancora spostare l'unico elemento di una colonna accanto a un'altra.
    expect(chooseDrop([columnRow(4)], 105, 30, dragged(42, { columnsPos: 30, aloneInColumn: true }))).toMatchObject({
      kind: 'left',
      pos: 32,
    })
  })

  it('sotto un elemento e sopra il seguente, la stessa linea, a metà dello spazio fra i due', () => {
    const below = chooseDrop(rows, 400, 30, dragged(20))!
    const above = chooseDrop(rows, 400, 60, dragged(20))!
    expect([below.kind, above.kind]).toEqual(['after', 'before'])
    expect(below.mark).toEqual(above.mark)
    expect([below.mark.top, below.mark.bottom]).toEqual([44, 46])
  })

  it('ai lati il riquadro della colonna nuova, nel posto e con la larghezza che avrà', () => {
    const round = (b: Box) => [b.left, b.right, b.top, b.bottom].map((n) => Math.round(n))
    // Accanto a un elemento del testo: metà della larghezza, meno metà dello spazio fra le colonne.
    expect(round(chooseDrop(rows, 690, 60, dragged(0))!.mark)).toEqual([419, 700, 50, 90])
    expect(round(chooseDrop(rows, 120, 60, dragged(0))!.mark)).toEqual([100, 381, 50, 90])
    // Due colonne larghe 280 con 20 pixel in mezzo: a destra della prima e a sinistra della seconda, lo stesso riquadro.
    const two: Row = {
      pos: 30,
      box: box(100, 0, 680, 100),
      columns: [
        { pos: 31, box: box(100, 0, 380, 100), children: [{ pos: 32, box: box(100, 0, 380, 40) }] },
        { pos: 41, box: box(400, 0, 680, 100), children: [{ pos: 42, box: box(400, 0, 680, 40) }] },
      ],
    }
    const between = round(chooseDrop([two], 370, 20, dragged(0))!.mark)
    expect(between).toEqual([300, 480, 0, 100])
    expect(round(chooseDrop([two], 410, 20, dragged(0))!.mark)).toEqual(between)
    // L'unico elemento della seconda colonna, spostato a sinistra della prima: le colonne restano due.
    const moved = chooseDrop([two], 110, 20, dragged(42, { columnsPos: 30, aloneInColumn: true }))!
    expect(moved.kind).toBe('left')
    expect(round(moved.mark)).toEqual([100, 380, 0, 100])
  })
})
