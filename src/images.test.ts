import { getSchema } from '@tiptap/core'
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { MIN_IMAGE_WIDTH, resizedWidth, selectsImage } from './editor/Image'
import { extensionFor, hasTemporarySrc } from './editor/persistImages'
import { atomsInSelection } from './editor/SelectedAtoms'
import { editorExtensions } from './editorExtensions'
import { fileTitle, isImagePath } from './files'
import { imageBlockContent, plainTitleDoc } from './operations'
import { titleExtensions } from './titleExtensions'

const schema = getSchema(editorExtensions(''))

describe('immagini nel testo', () => {
  it('un\'immagine senza allineamento è centrata e non ha didascalia', () => {
    const image = schema.nodes.image.create({ src: 'files/a.png' })
    expect(image.attrs.align).toBe('center')
    expect(image.attrs.caption).toBeNull()
  })

  it('un\'immagine centrata si allarga dai due lati: la larghezza cambia del doppio dello spostamento', () => {
    expect(resizedWidth(300, 50, 'right', 'center', 800)).toBe(400)
    expect(resizedWidth(300, -50, 'left', 'center', 800)).toBe(400)
    expect(resizedWidth(300, 50, 'left', 'center', 800)).toBe(200)
  })

  it('un\'immagine allineata a un lato cambia larghezza quanto lo spostamento', () => {
    expect(resizedWidth(300, 50, 'right', 'left', 800)).toBe(350)
    expect(resizedWidth(300, -50, 'left', 'right', 800)).toBe(350)
  })

  it('la larghezza resta fra il minimo e la larghezza della colonna', () => {
    expect(resizedWidth(300, -1000, 'right', 'center', 800)).toBe(MIN_IMAGE_WIDTH)
    expect(resizedWidth(300, 1000, 'right', 'left', 800)).toBe(800)
  })

  it('il menu del testo non compare sopra un\'immagine selezionata', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Testo' }] },
        { type: 'image', attrs: { src: 'files/a.png' } },
      ],
    })
    const state = EditorState.create({ schema, doc })
    expect(selectsImage(state.apply(state.tr.setSelection(NodeSelection.create(doc, 7))))).toBe(true)
    expect(selectsImage(state.apply(state.tr.setSelection(TextSelection.create(doc, 1, 6))))).toBe(false)
  })
})

describe('immagini e formule dentro una selezione', () => {
  it('si colorano quando la selezione le contiene tutte, non con un clic né con il cursore', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'testo' }] },
        { type: 'image', attrs: { src: 'files/a.png' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'altro' }] },
      ],
    })
    const state = EditorState.create({ schema, doc })
    const at = (selection: TextSelection | NodeSelection) => atomsInSelection(state.apply(state.tr.setSelection(selection)))
    // Il paragrafo «testo» occupa le posizioni 0-7, l'immagine la 7, il paragrafo «altro» comincia alla 8.
    expect(at(TextSelection.create(doc, 3, 11))).toEqual([7])
    expect(at(TextSelection.create(doc, 3, 5))).toEqual([])
    expect(at(TextSelection.create(doc, 3))).toEqual([])
    expect(at(NodeSelection.create(doc, 7))).toEqual([])
  })
})

describe('immagini trascinate da Esplora file', () => {
  it('si riconoscono dall\'estensione, senza distinguere le maiuscole', () => {
    expect(isImagePath('C:\\Foto\\Schema.PNG')).toBe(true)
    expect(isImagePath('C:\\Foto\\disegno.svg')).toBe(true)
    expect(isImagePath('C:\\Documenti\\note.md')).toBe(false)
    expect(isImagePath('C:\\Documenti\\senza estensione')).toBe(false)
  })

  it('il titolo del blocco di immagine è il nome del file senza cartelle ed estensione', () => {
    expect(fileTitle('C:\\Foto\\Schema del codificatore.png')).toBe('Schema del codificatore')
    expect(fileTitle('/home/foto/a.b.jpg')).toBe('a.b')
  })

  it('il blocco di immagine ha un titolo in testo normale e il testo con la sola immagine', () => {
    const title = getSchema(titleExtensions('')).nodeFromJSON(plainTitleDoc('Schema'))
    expect(title.firstChild?.type.name).toBe('paragraph')
    expect(title.textContent).toBe('Schema')
    const text = schema.nodeFromJSON(imageBlockContent('files/schema.png', 'Schema'))
    expect(text.firstChild?.type.name).toBe('image')
    expect(text.firstChild?.attrs.src).toBe('files/schema.png')
    expect(text.textContent).toBe('')
  })
})

describe('immagini con un indirizzo temporaneo', () => {
  it('si salvano nei file le immagini «blob:» e «data:», non quelle dei file delle note o del web', () => {
    const image = (src: string) => schema.nodes.image.create({ src })
    expect(hasTemporarySrc(image('blob:http://tauri.localhost/1b2c'))).toBe(true)
    expect(hasTemporarySrc(image('data:image/png;base64,iVBORw0KGgo='))).toBe(true)
    expect(hasTemporarySrc(image('files/a.png'))).toBe(false)
    expect(hasTemporarySrc(image('https://example.com/a.png'))).toBe(false)
    expect(hasTemporarySrc(schema.nodes.paragraph.create())).toBe(false)
  })

  it('l\'estensione del file viene dal tipo dell\'immagine', () => {
    expect(extensionFor('image/png')).toBe('png')
    expect(extensionFor('image/jpeg')).toBe('jpg')
    expect(extensionFor('image/svg+xml')).toBe('svg')
    expect(extensionFor('image/webp')).toBe('webp')
    expect(extensionFor('image/x-weird type')).toBe('png')
  })
})
