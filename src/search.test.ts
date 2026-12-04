import { describe, expect, it } from 'vitest'
import { demoData, MARK_END, MARK_START } from './model'
import * as ops from './operations'

describe('ricerca nella modalità browser', () => {
  it('trova parole intere o iniziali, senza badare a maiuscole e accenti', () => {
    const data = demoData()
    expect(ops.search(data, 'PYTOR').map((h) => h.block.id)).toEqual(['transformer'])
    expect(ops.search(data, 'deep attenz').map((h) => h.block.id)).toEqual(['transformer'])
    expect(ops.search(data, 'e')).not.toHaveLength(0)
    expect(ops.search(data, 'ytorch')).toEqual([])
    expect(ops.search(data, '   ')).toEqual([])
  })

  it('evidenzia la parola trovata', () => {
    const [hit] = ops.search(demoData(), 'pytorch')
    expect(hit.snippet).toContain(`${MARK_START}PyTorch${MARK_END}`)
  })
})

describe('tipi di collegamento', () => {
  it('un tipo nuovo si aggiunge all’elenco, il tipo vuoto toglie il tipo', () => {
    let data = demoData()
    data = ops.setLinkKind(data, 'transformer-python', ' libreria ')
    expect(data.links['transformer-python'].kind).toBe('libreria')
    expect(data.kinds.at(-1)).toBe('libreria')
    data = ops.setLinkKind(data, 'transformer-python', '')
    expect(data.links['transformer-python'].kind).toBe('')
    expect(data.kinds).toHaveLength(5)
  })
})

describe('evidenziazioni', () => {
  it('il passaggio deve comparire nel testo e diventa «da rivedere» se cambia', async () => {
    const { highlightNeedsReview, textToDoc } = await import('./model')
    let data = demoData()
    const python = data.links['transformer-python']
    expect(python.highlight).toBe('implementabile in Python')
    expect(highlightNeedsReview(python, data.blocks.transformer)).toBe(false)
    expect(() => ops.setHighlight(data, python.id, 'non c’è')).toThrow()
    data = ops.setContent(data, 'transformer', textToDoc('Un Transformer si scrive in Python.'))
    expect(highlightNeedsReview(data.links[python.id], data.blocks.transformer)).toBe(true)
    data = ops.setHighlight(data, python.id, 'si scrive in Python')
    expect(highlightNeedsReview(data.links[python.id], data.blocks.transformer)).toBe(false)
    data = ops.setHighlight(data, python.id, '')
    expect(data.links[python.id].highlight).toBe('')
  })
})
