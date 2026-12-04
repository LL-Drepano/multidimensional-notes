import { describe, expect, it } from 'vitest'
import { demoData, textToDoc, type Condition, type Rule } from './model'
import * as ops from './operations'

const linked = (topic: string, kind = '', not = false): Rule => ({ type: 'linked', topic, kind, not })
const tag = (t: string, not = false): Rule => ({ type: 'tag', tag: t, not })
const text = (words: string, not = false): Rule => ({ type: 'text', words, not })

/** Dati di esempio più «Prodotto scalare» (Python e Matematica, tag esame) e un blocco su liste e dizionari (Python, tag da-studiare). */
function dataForConditions() {
  let data = demoData()
  let r = ops.createBlock(data, { title: 'Prodotto scalare' })
  const scalar = r.id
  data = ops.link(r.data, scalar, 'matematica')
  data = ops.link(data, scalar, 'python')
  const toPython = Object.values(data.links).find((l) => l.blockId === scalar && l.topicId === 'python')!
  data = ops.setLinkKind(data, toPython.id, 'implementazione')
  data = ops.addTag(data, scalar, 'esame')
  r = ops.createBlock(data, { content: textToDoc('Liste e dizionari') })
  const lists = r.id
  data = ops.addTag(ops.link(r.data, lists, 'python'), lists, 'da-studiare')
  return { data, scalar, lists }
}

const matching = (data: ReturnType<typeof dataForConditions>['data'], mode: Condition['mode'], rules: Rule[]) =>
  ops.matchingBlocks(data, { mode, rules }, '')

describe('pagine dinamiche', () => {
  it('le condizioni combinano collegamenti, tipi, tag e parole come nella libreria Rust', () => {
    const { data, scalar, lists } = dataForConditions()
    expect(matching(data, 'all', [linked('python'), linked('matematica')])).toEqual([scalar, 'transformer'])
    expect(matching(data, 'any', [linked('matematica'), tag('#Da Studiare')])).toEqual([lists, scalar, 'transformer'])
    expect(matching(data, 'all', [linked('', 'implementazione')])).toEqual([scalar, 'transformer'])
    expect(matching(data, 'all', [linked('python'), tag('esame', true)])).toEqual([lists, 'transformer'])
    expect(matching(data, 'all', [text('DIZIONAR')])).toEqual([lists])
    expect(matching(data, 'all', [tag('esame'), tag(' # '), text('  ')])).toEqual([scalar])
    expect(matching(data, 'any', [tag(''), text('')])).toEqual([])
  })

  it('una pagina dinamica non trova se stessa e torna normale senza condizione', () => {
    const { data: start, scalar } = dataForConditions()
    const r = ops.createBlock(start, { title: 'Esame', pinned: true })
    let data = ops.addTag(r.data, r.id, 'esame')
    expect(ops.dynamicBlocks(data, r.id)).toEqual([])
    data = ops.setCondition(data, r.id, { mode: 'all', rules: [tag('esame')] })
    expect(ops.dynamicBlocks(data, r.id)).toEqual([scalar])
    data = ops.setCondition(data, r.id, null)
    expect(data.blocks[r.id].condition).toBeNull()
    expect(ops.dynamicBlocks(data, r.id)).toEqual([])
  })
})
