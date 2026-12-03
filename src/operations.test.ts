import { describe, expect, it } from 'vitest'
import { demoData, docToText, textToDoc } from './model'
import * as ops from './operations'

describe('dati di esempio', () => {
  it('collegano il blocco Transformer alle quattro pagine', () => {
    const data = demoData()
    const topics = ops.linksOfBlock(data, 'transformer').map((l) => l.topicId).sort()
    expect(topics).toEqual(['machine-learning', 'matematica', 'python', 'reti-neurali'])
  })
})

describe('testo condiviso', () => {
  it('una modifica fatta da una pagina si vede in tutte le pagine, senza copie', () => {
    let data = demoData()
    data = ops.setContent(data, 'transformer', textToDoc('Testo nuovo'))
    for (const page of ['python', 'matematica', 'machine-learning', 'reti-neurali']) {
      const [link] = ops.linksOfTopic(data, page)
      expect(docToText(data.blocks[link.blockId].content)).toBe('Testo nuovo')
    }
    const transformerBlocks = Object.values(data.blocks).filter((b) => b.title === 'Transformer')
    expect(transformerBlocks).toHaveLength(1)
  })

  it('non modifica i dati ricevuti', () => {
    const data = demoData()
    const before = JSON.stringify(data)
    ops.setContent(data, 'transformer', textToDoc('Altro'))
    expect(JSON.stringify(data)).toBe(before)
  })
})

describe('prospettive', () => {
  it('ogni argomento ha il suo testo aggiuntivo', () => {
    let data = demoData()
    data = ops.setPerspective(data, 'transformer-python', 'Usa torch.nn.MultiheadAttention.')
    expect(data.links['transformer-python'].perspective).toBe('Usa torch.nn.MultiheadAttention.')
    expect(data.links['transformer-matematica'].perspective).toBe('Prodotti scalari, algebra lineare, softmax.')
  })
})

describe('collegamenti', () => {
  it('non duplicano un collegamento esistente e non collegano un blocco a sé stesso', () => {
    const data = demoData()
    expect(ops.link(data, 'transformer', 'python')).toBe(data)
    expect(ops.link(data, 'python', 'python')).toBe(data)
  })

  it('mettono un nuovo blocco in fondo alla pagina', () => {
    let data = demoData()
    const r = ops.createBlock(data)
    data = ops.link(r.data, r.id, 'python')
    expect(ops.linksOfTopic(data, 'python').map((l) => l.blockId)).toEqual(['transformer', r.id])
  })

  it('permettono di cambiare l’ordine dei blocchi', () => {
    let data = demoData()
    const r = ops.createBlock(data)
    data = ops.link(r.data, r.id, 'python')
    const newLink = ops.linksOfTopic(data, 'python')[1]
    data = ops.move(data, newLink.id, -1)
    expect(ops.linksOfTopic(data, 'python').map((l) => l.blockId)).toEqual([r.id, 'transformer'])
  })

  it('anche una pagina può essere collegata a un’altra pagina', () => {
    const data = ops.link(demoData(), 'reti-neurali', 'machine-learning')
    const blocks = ops.linksOfTopic(data, 'machine-learning').map((l) => l.blockId)
    expect(blocks).toContain('reti-neurali')
  })
})

describe('eliminazione', () => {
  it('elimina il blocco e tutti i suoi collegamenti', () => {
    const data = ops.deleteBlock(demoData(), 'transformer')
    expect(data.blocks.transformer).toBeUndefined()
    expect(Object.values(data.links)).toHaveLength(0)
  })
})
