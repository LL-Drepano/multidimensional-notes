import { getSchema } from '@tiptap/core'
import { Fragment, Slice, type Node as PmNode } from '@tiptap/pm/model'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { oneLine, titleExtensions } from './titleExtensions'

const schema = getSchema(titleExtensions(''))

/** Titolo con il testo indicato, di tipo paragrafo o titolo di livello 2. */
function title(type: 'paragraph' | 'heading', text: string): EditorState {
  const attrs = type === 'heading' ? { level: 2 } : undefined
  return EditorState.create({
    schema,
    doc: schema.nodeFromJSON({ type: 'doc', content: [{ type, attrs, content: [{ type: 'text', text }] }] }),
  })
}

/** Incolla in fondo al titolo, come fa l'editor dopo `transformPasted`. */
function paste(state: EditorState, content: PmNode[], open = 0): PmNode {
  const end = state.tr.setSelection(TextSelection.atEnd(state.doc))
  return end.replaceSelection(oneLine(new Slice(Fragment.from(content), open, open))).doc
}

describe('testo incollato nel titolo', () => {
  it('un pezzo di riga senza paragrafo intorno si incolla con la sua formattazione', () => {
    const bold = schema.marks.bold.create()
    const doc = paste(title('paragraph', 'Titolo '), [schema.text('da Notion', [bold])])
    expect(doc.textContent).toBe('Titolo da Notion')
    expect(doc.childCount).toBe(1)
    expect(doc.firstChild?.type.name).toBe('paragraph')
    expect(doc.firstChild?.lastChild?.marks.map((m) => m.type.name)).toEqual(['bold'])
  })

  it('più paragrafi e titoli diventano una riga sola, e il titolo mantiene il suo tipo di riga', () => {
    const p = (text: string) => schema.nodes.paragraph.create(null, schema.text(text))
    const h = (text: string) => schema.nodes.heading.create({ level: 1 }, schema.text(text))
    let doc = paste(title('paragraph', 'Titolo '), [h('uno'), p('due')])
    expect(doc.textContent).toBe('Titolo uno due')
    expect(doc.firstChild?.type.name).toBe('paragraph')
    doc = paste(title('heading', 'Titolo '), [p('uno')])
    expect(doc.textContent).toBe('Titolo uno')
    expect(doc.firstChild?.type.name).toBe('heading')
    expect(doc.firstChild?.attrs.level).toBe(2)
  })

  it('un pezzo di riga seguito da un paragrafo diventa una riga sola', () => {
    const doc = paste(title('paragraph', 'Titolo '), [schema.text('uno'), schema.nodes.paragraph.create(null, schema.text('due'))])
    expect(doc.textContent).toBe('Titolo uno due')
  })

  it('un contenuto senza testo non incolla nulla', () => {
    expect(oneLine(new Slice(Fragment.from(schema.nodes.paragraph.create()), 0, 0)).size).toBe(0)
  })

  it('un riferimento a una pagina incollato nel titolo resta un riferimento', () => {
    const reference = schema.marks.reference.create({ id: 'pagina' })
    const doc = paste(title('heading', 'Vedi '), [schema.nodes.paragraph.create(null, schema.text('Rust', [reference]))])
    expect(doc.textContent).toBe('Vedi Rust')
    expect(doc.firstChild?.lastChild?.marks.map((m) => [m.type.name, m.attrs.id])).toEqual([['reference', 'pagina']])
  })
})
