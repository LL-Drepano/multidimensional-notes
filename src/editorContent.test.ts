import { getSchema } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { hasContent } from './editorContent'
import { editorExtensions } from './editorExtensions'

const schema = getSchema(editorExtensions(''))

/** Testo con un paragrafo e un'immagine, scritto come lo scrive l'editor. */
const fromEditor = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', marks: [{ type: 'bold' }], text: 'Disco rigido' }] },
    {
      type: 'image',
      attrs: { src: 'files/hdd.png', alt: null, title: null, width: 172, height: null, align: 'left', caption: null },
    },
  ],
}

describe('confronto fra il documento di un editor e il contenuto salvato', () => {
  const doc = schema.nodeFromJSON(fromEditor)

  it('le chiavi in ordine alfabetico, come le scrive la libreria Rust, non contano', () => {
    const fromRust = JSON.parse(
      JSON.stringify(fromEditor, (_key, value: unknown) =>
        value && typeof value === 'object' && !Array.isArray(value)
          ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
          : value,
      ),
    )
    expect(JSON.stringify(fromRust)).not.toBe(JSON.stringify(fromEditor))
    expect(hasContent(doc, schema, fromRust)).toBe(true)
  })

  it('gli attributi che mancano valgono come il loro valore predefinito', () => {
    const short = {
      type: 'doc',
      content: [fromEditor.content[0], { type: 'image', attrs: { src: 'files/hdd.png', width: 172, align: 'left' } }],
    }
    expect(hasContent(doc, schema, short)).toBe(true)
  })

  it('un testo, un segno o un attributo diverso rende diversi i documenti', () => {
    const changed = (edit: (copy: typeof fromEditor) => void) => {
      const copy = structuredClone(fromEditor)
      edit(copy)
      return copy
    }
    expect(hasContent(doc, schema, changed((c) => (c.content[0].content![0].text = 'Disco')))).toBe(false)
    expect(hasContent(doc, schema, changed((c) => (c.content[0].content![0].marks = [])))).toBe(false)
    expect(hasContent(doc, schema, changed((c) => (c.content[1].attrs!.width = 300)))).toBe(false)
  })

  it('un contenuto che lo schema non accetta conta come diverso', () => {
    expect(hasContent(doc, schema, { type: 'doc', content: [{ type: 'nodo-inesistente' }] })).toBe(false)
  })
})
