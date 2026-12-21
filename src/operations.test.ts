import { describe, expect, it } from 'vitest'
import { docToText, highlightNeedsReview, ruleIsComplete, titleDocOf, titleLevel, titleText } from './model'
import * as ops from './operations'
import { demoData, textToDoc, withBlock, withLink } from './testData'

describe('dati mostrati dall\'interfaccia', () => {
  it('i blocchi di una pagina sono in ordine e le prospettive di un blocco in ordine di titolo', () => {
    const data = withLink(withBlock(demoData(), { id: 'nuovo' }), 'nuovo', 'python')
    expect(ops.linksOfTopic(data, 'python').map((l) => l.blockId)).toEqual(['transformer', 'nuovo'])
    expect(ops.linksOfBlock(data, 'transformer').map((l) => l.topicId)).toEqual([
      'machine-learning',
      'matematica',
      'reti-neurali',
      'python',
    ])
  })

  it('un gruppo mostra i suoi blocchi, anche dentro altri gruppi', () => {
    // Python contiene il gruppo «priorità», che contiene il gruppo «interno», che contiene «foglia»; un gruppo è
    // un blocco con l'interruttore «Show its blocks here» acceso nella pagina.
    let data = withLink(withBlock(demoData(), { id: 'priorita' }), 'priorita', 'python', '', true)
    data = withLink(withBlock(data, { id: 'interno' }), 'interno', 'priorita', '', true)
    data = withLink(withBlock(data, { id: 'foglia' }), 'foglia', 'interno')
    // I collegamenti alla pagina e al gruppo esterno, come li aggiunge la libreria Rust.
    data = withLink(data, 'interno', 'python', '', true)
    data = withLink(data, 'foglia', 'priorita')
    data = withLink(data, 'foglia', 'python')
    // «interno» contiene anche «priorità», cioè il gruppo che lo contiene.
    data = withLink(data, 'priorita', 'interno')
    expect(ops.showsInside(data, 'priorita', 'foglia')).toBe(true)
    expect(ops.showsInside(data, 'priorita', 'python')).toBe(false)
    // Un blocco normale non mostra niente dentro di sé.
    expect(ops.showsInside(data, 'python', 'transformer')).toBe(false)
    expect([...ops.insideOf(data, 'python')].sort()).toEqual(['foglia', 'interno'])
    // Le schede della pagina comprendono quelle dentro i gruppi, senza ripetere un gruppo dentro sé stesso.
    const blocks = ops.visibleLinksOfTopic(data, 'python').map((l) => l.blockId)
    expect(ops.cardsOf(data, 'python', blocks, ['python'])).toEqual([
      ['python', 'transformer'],
      ['python', 'priorita'],
      ['priorita', 'interno'],
      ['interno', 'foglia'],
      ['interno', 'priorita'],
    ])
  })

  it('un blocco dentro un altro si vede anche direttamente nella pagina, se il suo collegamento è «direct»', () => {
    // «Limite di una funzione» è dentro «Limite» nella pagina Matematica.
    let data = withBlock(withBlock(demoData(), { id: 'mat' }), { id: 'limite' })
    data = withLink(data, 'limite', 'mat', '', true)
    data = withLink(withLink(withBlock(data, { id: 'ldf' }), 'ldf', 'limite'), 'ldf', 'mat')
    expect(ops.visibleLinksOfTopic(data, 'mat').map((l) => l.blockId)).toEqual(['limite'])
    // «Add an existing block» in fondo alla pagina accende `direct`: il blocco si vede in tutti e due i posti.
    data = { ...data, links: { ...data.links, 'ldf-mat': { ...data.links['ldf-mat'], direct: true } } }
    expect(ops.visibleLinksOfTopic(data, 'mat').map((l) => l.blockId)).toEqual(['limite', 'ldf'])
    expect(ops.insideOf(data, 'mat').has('ldf')).toBe(true)
    expect(ops.cardsOf(data, 'mat', ['limite', 'ldf'], ['mat'])).toEqual([
      ['mat', 'limite'],
      ['limite', 'ldf'],
      ['mat', 'ldf'],
    ])
  })

  it("l'interruttore «Show its blocks here» vale solo nella sua pagina", () => {
    // RAM mostra i suoi blocchi in Hardware e solo titolo e testo in Informatica.
    let data = withBlock(withBlock(demoData(), { id: 'hardware' }), { id: 'informatica' })
    data = withLink(withBlock(data, { id: 'ram' }), 'ram', 'hardware', '', true)
    data = withLink(data, 'ram', 'informatica')
    data = withLink(withLink(withBlock(data, { id: 'ddr4' }), 'ddr4', 'ram'), 'ddr4', 'hardware')
    expect(ops.showsBlocks(data, 'ram', 'hardware')).toBe(true)
    expect(ops.showsBlocks(data, 'ram', 'informatica')).toBe(false)
    expect(ops.showsBlocksSomewhere(data, 'ram')).toBe(true)
    expect(ops.showsBlocksSomewhere(data, 'ddr4')).toBe(false)
    expect(ops.visibleLinksOfTopic(data, 'hardware').map((l) => l.blockId)).toEqual(['ram'])
    expect(ops.cardsOf(data, 'hardware', ['ram'], ['hardware'])).toEqual([
      ['hardware', 'ram'],
      ['ram', 'ddr4'],
    ])
    expect(ops.cardsOf(data, 'informatica', ['ram'], ['informatica'])).toEqual([['informatica', 'ram']])
    const on = ops.setShowBlocks(data, 'ram-informatica', true)
    expect(on.links['ram-informatica'].showBlocks).toBe(true)
    expect(data.links['ram-informatica'].showBlocks).toBe(false)

    // Memoria mostra RAM in Hardware, e RAM mostra la DDR4 nella pagina Memoria ma non in Hardware: in Hardware,
    // dentro Memoria, c'è solo RAM, anche se la DDR4 è collegata anche a Memoria.
    data = withLink(withBlock(data, { id: 'memoria' }), 'memoria', 'hardware', '', true)
    data = withLink(data, 'ram', 'memoria', '', true)
    data = withLink(data, 'ddr4', 'memoria')
    data = ops.setShowBlocks(data, 'ram-hardware', false)
    const visible = (topic: string) => ops.visibleLinksOfTopic(data, topic).map((l) => l.blockId)
    expect(visible('memoria')).toEqual(['ram'])
    expect(ops.cardsOf(data, 'hardware', ['memoria'], ['hardware'])).toEqual([
      ['hardware', 'memoria'],
      ['memoria', 'ram'],
    ])
    expect(ops.groupsAround(data, 'hardware', 'ram')).toEqual(['memoria'])
  })

  it('un blocco si sposta in un gruppo e ne esce', () => {
    let data = withLink(withBlock(demoData(), { id: 'gruppo' }), 'gruppo', 'python', '', true)
    data = withLink(withBlock(data, { id: 'a' }), 'a', 'python')
    const order = (d: typeof data, topic: string) => ops.linksOfTopic(d, topic).map((l) => [l.blockId, l.order])
    const link = ops.linksOfTopic(data, 'python')[0]
    const inside = ops.moveLinkInto(data, link.id, 'gruppo', 0)
    expect(order(inside, 'python')).toEqual([
      ['gruppo', 0],
      ['a', 1],
    ])
    expect(order(inside, 'gruppo')).toEqual([['transformer', 0]])
    expect(inside.links[link.id].perspective).toBe(data.links[link.id].perspective)
    const outside = ops.moveLinkInto(inside, link.id, 'python', 1)
    expect(order(outside, 'python')).toEqual([
      ['gruppo', 0],
      ['transformer', 1],
      ['a', 2],
    ])
    expect(order(outside, 'gruppo')).toEqual([])
  })

  it('un blocco dentro un gruppo è collegato anche alla pagina, dove si vede solo dentro il gruppo', () => {
    // Hardware contiene il gruppo Drive con HDD e SSD, collegati anche a Hardware come fa la libreria Rust.
    let data = withBlock(demoData(), { id: 'hardware', title: 'Hardware' })
    data = withLink(withBlock(data, { id: 'drive' }), 'drive', 'hardware', '', true)
    for (const id of ['hdd', 'ssd']) data = withLink(withLink(withBlock(data, { id }), id, 'drive'), id, 'hardware')
    data = withLink(withBlock(data, { id: 'cpu' }), 'cpu', 'hardware')
    const visible = (topic: string) => ops.visibleLinksOfTopic(data, topic).map((l) => l.blockId)
    expect(visible('hardware')).toEqual(['drive', 'cpu'])
    expect(visible('drive')).toEqual(['hdd', 'ssd'])
    // Dal collegamento a Hardware («Go to “Hardware”») l'HDD si mostra dentro il gruppo.
    expect(ops.groupsAround(data, 'hardware', 'hdd')).toEqual(['drive'])
    expect(ops.groupsAround(data, 'hardware', 'cpu')).toEqual([])
    // La posizione di un trascinamento conta anche i collegamenti che non si vedono: prima della CPU è la 3.
    const cpu = ops.linksOfTopic(data, 'hardware').find((l) => l.blockId === 'cpu')!
    expect(ops.positionBefore(data, 'hardware', 'hdd', cpu.id)).toBe(2)
    expect(ops.positionBefore(data, 'hardware', 'nuovo', cpu.id)).toBe(3)
    expect(ops.positionBefore(data, 'hardware', 'hdd', null)).toBe(3)
    // L'HDD esce dal gruppo verso Hardware: resta un solo collegamento, con la prospettiva di quello al gruppo.
    const inGroup = ops.linksOfTopic(data, 'drive')[0]
    data = ops.setPerspective(data, inGroup.id, 'Dischi meccanici.')
    const moved = ops.moveLinkInto(data, inGroup.id, 'hardware', 2)
    expect(moved.links[inGroup.id]).toBeUndefined()
    expect(ops.visibleLinksOfTopic(moved, 'hardware').map((l) => l.blockId)).toEqual(['drive', 'hdd', 'cpu'])
    expect(ops.linksOfTopic(moved, 'hardware').find((l) => l.blockId === 'hdd')?.perspective).toBe('Dischi meccanici.')
  })

  it('il titolo si formatta e il testo semplice lo segue', () => {
    const data = demoData()
    // Un titolo mai formattato è un titolo di livello 3; un titolo vuoto è testo normale.
    expect(titleLevel(data.blocks.python)).toBe(3)
    expect(titleText(titleDocOf(data.blocks.python))).toBe('Python')
    const empty = withBlock(data, { id: 'nuovo' })
    expect(titleLevel(empty.blocks.nuovo)).toBe(0)
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Argomenti ' },
            { type: 'text', text: 'prioritari', marks: [{ type: 'bold' }] },
          ],
        },
      ],
    }
    const changed = ops.setTitleDoc(empty, 'nuovo', doc)
    expect(changed.blocks.nuovo.title).toBe('Argomenti prioritari')
    expect(changed.blocks.nuovo.titleDoc).toBe(doc)
    expect(titleLevel(changed.blocks.nuovo)).toBe(0)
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

  it('i riferimenti nel testo si trovano e le pagine da citare si filtrano per titolo', () => {
    const ref = (id: string) => ({ type: 'text', text: 'formattato', marks: [{ type: 'reference', attrs: { id } }] })
    let data = withBlock(demoData(), { id: 'formattazione', title: 'Formattazione' })
    data = withBlock(data, {
      id: 'nota',
      content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'X viene ' }, ref('formattazione')] }] },
    })
    expect([...ops.referencesIn(data.blocks.nota.content)]).toEqual(['formattazione'])
    expect(ops.mentionsOf(data, 'formattazione').map((b) => b.id)).toEqual(['nota'])
    expect(ops.mentionsOf(data, 'python')).toEqual([])
    // Prima i titoli che cominciano con il testo, senza distinguere maiuscole e accenti.
    expect(ops.referenceTargets(data, 'ma').map((b) => b.id)).toEqual(['machine-learning', 'matematica', 'formattazione'])
    expect(ops.referenceTargets(data, 'FORMAT').map((b) => b.id)).toEqual(['formattazione'])
    expect(ops.referenceTargets(data, '').length).toBe(6)
  })

  it('anche un riferimento nel titolo mette il blocco in «Mentioned in»', () => {
    const ref = { type: 'text', text: 'formatta', marks: [{ type: 'reference', attrs: { id: 'formattazione' } }] }
    let data = withBlock(demoData(), { id: 'formattazione', title: 'Formattazione' })
    data = withBlock(data, {
      id: 'nota',
      title: 'Come si formatta',
      titleDoc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Come si ' }, ref] }] },
    })
    expect(ops.mentionsOf(data, 'formattazione').map((b) => b.id)).toEqual(['nota'])
    // Lo spazio che «[[» aggiunge dopo il riferimento non resta nel nome del blocco.
    const titleDoc = { type: 'doc', content: [{ type: 'paragraph', content: [ref, { type: 'text', text: ' ' }] }] }
    expect(ops.setTitleDoc(data, 'nota', titleDoc).blocks.nota.title).toBe('formatta')
  })

  it('«Add an existing block» propone al massimo i blocchi più pertinenti, solo dopo la prima lettera', () => {
    const titles = ['Matematica discreta', 'MATEMATICA', 'Algebra', 'Analisi matematica', 'Grammatica', 'Macchine', 'Màcro']
    let data = demoData()
    titles.forEach((title, i) => (data = withBlock(data, { id: `b${i}`, title })))
    const candidates = titles.map((_, i) => data.blocks[`b${i}`])
    const names = (query: string, limit = 5) => ops.bestMatches(candidates, query, limit).map((b) => b.title)
    expect(names('')).toEqual([])
    expect(names('  ')).toEqual([])
    // Prima i nomi che cominciano con la ricerca (i più corti prima), poi quelli con una parola che comincia
    // con la ricerca, poi quelli che la contengono; maiuscole e accenti non contano.
    expect(names('ma', 10)).toEqual(['Màcro', 'Macchine', 'MATEMATICA', 'Matematica discreta', 'Analisi matematica', 'Grammatica'])
    expect(names('ma')).toHaveLength(5)
    expect(names('MATE')).toEqual(['MATEMATICA', 'Matematica discreta', 'Analisi matematica'])
    expect(names('matematica d')).toEqual(['Matematica discreta'])
    expect(names('xyz')).toEqual([])
  })

  it('«Add link» propone le pagine a cui il blocco non è collegato e crea una pagina solo con un nome nuovo', () => {
    const data = withBlock(withBlock(demoData(), { id: 'senza-titolo' }), { id: 'deep', title: 'Deep learning' })
    const ids = ops.linkCandidates(data, 'transformer').map((b) => b.id)
    expect(ids).toContain('deep')
    // Non il blocco stesso, non le sue quattro pagine, non i blocchi senza titolo.
    for (const id of ['transformer', 'python', 'matematica', 'machine-learning', 'reti-neurali', 'senza-titolo'])
      expect(ids).not.toContain(id)
    expect(ops.titleTaken(data, ' deep LEARNING ')).toBe(true)
    expect(ops.titleTaken(data, 'Deep')).toBe(false)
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
    expect(data.links['transformer-matematica'].perspective).toBe('Dot products, linear algebra, softmax.')
  })

  it('una modifica dentro un passaggio evidenziato lo rende «da rivedere»', () => {
    let data = demoData()
    const python = data.links['transformer-python']
    expect(highlightNeedsReview(python, data.blocks.transformer)).toBe(false)
    data = ops.setContent(data, 'transformer', textToDoc('Un Transformer si scrive in Python.'))
    expect(highlightNeedsReview(python, data.blocks.transformer)).toBe(true)
  })

  it('la condizione di una pagina dinamica si applica e si toglie', () => {
    const rule = { type: 'text' as const, words: 'esame', not: false }
    let data = ops.setCondition(demoData(), 'python', { mode: 'all', rules: [rule] })
    expect(data.blocks.python.condition?.rules).toEqual([rule])
    data = ops.setCondition(data, 'python', null)
    expect(data.blocks.python.condition).toBeNull()
    expect(ruleIsComplete(rule)).toBe(true)
    expect(ruleIsComplete({ type: 'text', words: ' ,; ', not: false })).toBe(false)
  })
})
