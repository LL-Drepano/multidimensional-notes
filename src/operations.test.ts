import { describe, expect, it } from 'vitest'
import { docToText, highlightNeedsReview, normalizeTag, ruleIsComplete } from './model'
import * as ops from './operations'
import { demoData, textToDoc, withBlock, withLink } from './testData'

describe('dati mostrati dall\'interfaccia', () => {
  it('i blocchi di una pagina sono in ordine e le prospettive di un blocco in ordine di titolo', () => {
    const data = withLink(withBlock(demoData(), { id: 'nuovo' }), 'nuovo', 'python')
    expect(ops.linksOfTopic(data, 'python').map((l) => l.blockId)).toEqual(['transformer', 'nuovo'])
    expect(ops.linksOfBlock(data, 'transformer').map((l) => l.topicId)).toEqual([
      'machine-learning',
      'matematica',
      'python',
      'reti-neurali',
    ])
  })

  it('un blocco senza blocchi propri si mostra nella pagina che lo contiene', () => {
    const data = demoData()
    // Fra le pagine che contengono il blocco, la prima in ordine di titolo o quella preferita.
    expect(ops.containingPage(data, 'transformer')).toBe('machine-learning')
    expect(ops.containingPage(data, 'transformer', 'python')).toBe('python')
    expect(ops.containingPage(data, 'transformer', 'altra')).toBe('machine-learning')
    // Si aprono come pagine a sé: una pagina con blocchi, un blocco che non è in
    // nessuna pagina, una pagina fissata o dinamica.
    expect(ops.containingPage(data, 'python')).toBeNull()
    expect(ops.containingPage(withBlock(data, { id: 'solo' }), 'solo')).toBeNull()
    let other = withLink(withBlock(data, { id: 'fissata', pinned: true }), 'fissata', 'python')
    expect(ops.containingPage(other, 'fissata')).toBeNull()
    other = withLink(withBlock(data, { id: 'dinamica', condition: { mode: 'all', rules: [] } }), 'dinamica', 'python')
    expect(ops.containingPage(other, 'dinamica')).toBeNull()
  })

  it('un blocco si sposta in una posizione qualunque della pagina', () => {
    let data = withLink(withBlock(demoData(), { id: 'a' }), 'a', 'python')
    data = withLink(withBlock(data, { id: 'b' }), 'b', 'python')
    const order = (d: typeof data) => ops.linksOfTopic(d, 'python').map((l) => l.blockId)
    expect(order(data)).toEqual(['transformer', 'a', 'b'])
    const link = ops.linksOfTopic(data, 'python')[2]
    expect(order(ops.moveLinkTo(data, link.id, 0))).toEqual(['b', 'transformer', 'a'])
    expect(order(ops.moveLinkTo(data, link.id, 1))).toEqual(['transformer', 'b', 'a'])
    expect(order(ops.moveLinkTo(ops.moveLinkTo(data, link.id, 0), link.id, 99))).toEqual(['transformer', 'a', 'b'])
    // I dati ricevuti non cambiano.
    expect(order(data)).toEqual(['transformer', 'a', 'b'])
  })

  it('i tag si contano', () => {
    let data = withBlock(demoData(), { id: 'transformer', title: 'Transformer', tags: ['da-studiare', 'esame'] })
    data = withBlock(data, { id: 'python', title: 'Python', tags: ['da-studiare'] })
    expect(ops.allTags(data)).toEqual([
      ['da-studiare', 2],
      ['esame', 1],
    ])
    expect(normalizeTag('  #Da Studiare ')).toBe('da-studiare')
    expect(normalizeTag(' # ')).toBe('')
  })
})

describe('modifiche applicate subito mentre si scrive', () => {
  it('una modifica del testo vale per il blocco in tutte le pagine, senza copie', () => {
    const data = ops.setContent(demoData(), 'transformer', textToDoc('Testo nuovo'))
    for (const page of ['python', 'matematica', 'machine-learning', 'reti-neurali']) {
      const [link] = ops.linksOfTopic(data, page)
      expect(docToText(data.blocks[link.blockId].content)).toBe('Testo nuovo')
    }
  })

  it('non modificano i dati ricevuti', () => {
    const data = demoData()
    const before = JSON.stringify(data)
    ops.setContent(data, 'transformer', textToDoc('Altro'))
    ops.setPerspective(data, 'transformer-python', 'Altro')
    expect(JSON.stringify(data)).toBe(before)
  })

  it('ogni argomento ha il suo testo aggiuntivo', () => {
    const data = ops.setPerspective(demoData(), 'transformer-python', 'Usa torch.nn.MultiheadAttention.')
    expect(data.links['transformer-python'].perspective).toBe('Usa torch.nn.MultiheadAttention.')
    expect(data.links['transformer-matematica'].perspective).toBe('Prodotti scalari, algebra lineare, softmax.')
  })

  it('una modifica dentro un passaggio evidenziato lo rende «da rivedere»', () => {
    let data = demoData()
    const python = data.links['transformer-python']
    expect(highlightNeedsReview(python, data.blocks.transformer)).toBe(false)
    data = ops.setContent(data, 'transformer', textToDoc('Un Transformer si scrive in Python.'))
    expect(highlightNeedsReview(python, data.blocks.transformer)).toBe(true)
  })

  it('la condizione di una pagina dinamica si applica e si toglie', () => {
    const rule = { type: 'tag' as const, tag: 'esame', not: false }
    let data = ops.setCondition(demoData(), 'python', { mode: 'all', rules: [rule] })
    expect(data.blocks.python.condition?.rules).toEqual([rule])
    data = ops.setCondition(data, 'python', null)
    expect(data.blocks.python.condition).toBeNull()
    expect(ruleIsComplete(rule)).toBe(true)
    expect(ruleIsComplete({ type: 'text', words: ' ,; ', not: false })).toBe(false)
  })
})
