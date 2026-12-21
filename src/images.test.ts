import { getSchema } from '@tiptap/core'
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { MIN_IMAGE_WIDTH, resizedWidth, selectsImage, withoutImages } from './editor/Image'
import { extensionFor, hasTemporarySrc } from './editor/persistImages'
import { atomsInSelection, paintedEnds, selectionThrough } from './editor/SelectedAtoms'
import { imagesIn, withImageData } from './editor/clipboardImages'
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

describe('selezione trascinata sopra un\'immagine', () => {
  it('arriva al primo punto di testo dopo l\'immagine, o prima se si trascina verso l\'alto', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'testo' }] },
        { type: 'image', attrs: { src: 'files/a.png' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'altro' }] },
      ],
    })
    const image = doc.child(1)
    // Dal paragrafo sopra: fino all'inizio del paragrafo sotto (posizione 9), così l'immagine in 7 è compresa.
    expect([selectionThrough(doc, 3, 7, image)!.anchor, selectionThrough(doc, 3, 7, image)!.head]).toEqual([3, 9])
    // Dal paragrafo sotto: fino alla fine del paragrafo sopra (posizione 6).
    expect(selectionThrough(doc, 11, 7, image)!.head).toBe(6)
  })

  it('con l\'immagine all\'inizio del testo, verso l\'alto la selezione arriva all\'inizio e comprende l\'immagine', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'files/a.png' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'Random text' }] },
      ],
    })
    const selection = selectionThrough(doc, 5, 0, doc.child(0))
    expect([selection.from, selection.to]).toEqual([0, 5])
    const state = EditorState.create({ schema, doc, selection })
    expect(atomsInSelection(state)).toEqual([0])
  })

  it('in WebKit il capo fuori dal testo si mostra nel punto di testo più vicino verso l\'altro capo', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'files/a.png' } },
        { type: 'paragraph', content: [{ type: 'text', text: 'Random text' }] },
        { type: 'image', attrs: { src: 'files/b.png' } },
      ],
    })
    // Immagine all'inizio: dal paragrafo verso l'alto, e nell'altra direzione.
    expect(paintedEnds(doc, 5, 0)).toEqual([5, 2])
    expect(paintedEnds(doc, 0, 5)).toEqual([2, 5])
    // Tutto il testo, dall'inizio alla fine (15, dopo la seconda immagine).
    expect(paintedEnds(doc, 0, 15)).toEqual([2, 13])
    // Capi già nel testo: nulla da cambiare.
    expect(paintedEnds(doc, 3, 8)).toBeNull()
    // Fra i due capi non c'è testo.
    expect(paintedEnds(doc, 0, 1)).toBeNull()
  })
})

describe('immagini copiate negli appunti', () => {
  it('le immagini dei file si trovano nel testo copiato, una volta sola', () => {
    const doc = schema.nodeFromJSON({
      type: 'doc',
      content: [
        { type: 'image', attrs: { src: 'files/a.png' } },
        { type: 'image', attrs: { src: 'files/a.png' } },
        { type: 'image', attrs: { src: 'https://esempio.it/b.png' } },
      ],
    })
    expect(imagesIn(doc.content)).toEqual(['files/a.png'])
  })

  it('gli indirizzi delle immagini già lette diventano indirizzi data:, gli altri restano', () => {
    const urls = new Map([['https://esempio.it/a.png', 'data:image/png;base64,AAA']])
    const html = '<p>x</p><img src="https://esempio.it/a.png" alt="a"><img src="https://esempio.it/b.png">'
    expect(withImageData(html, (src) => urls.get(src))).toBe('<p>x</p><img src="data:image/png;base64,AAA" alt="a"><img src="https://esempio.it/b.png">')
  })
})

describe('immagini incollate da un file', () => {
  it('il testo HTML degli appunti si incolla senza le immagini, che arrivano già dal file', () => {
    const html = '<meta charset="utf-8"><p>prima</p><img src="blob:http://localhost/abc" alt=""><IMG SRC="https://x/y.png"><p>dopo</p>'
    expect(withoutImages(html)).toBe('<meta charset="utf-8"><p>prima</p><p>dopo</p>')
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
