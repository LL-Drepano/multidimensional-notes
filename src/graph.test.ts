import { describe, expect, it } from 'vitest'
import { fullGraph, localGraph, NO_KIND } from './graph'
import { demoData } from './model'
import * as ops from './operations'

describe('grafo', () => {
  it('contiene tutti i blocchi e tutti i collegamenti, con il tipo', () => {
    const g = fullGraph(demoData())
    expect(g.nodes).toHaveLength(5)
    expect(g.nodes.find((n) => n.id === 'python')?.isPage).toBe(true)
    expect(g.edges).toHaveLength(4)
    expect(g.edges.find((e) => e.target === 'python')?.kind).toBe('implementazione')
  })

  it('nasconde i collegamenti dei tipi scelti, compresi quelli senza tipo', () => {
    let data = demoData()
    const r = ops.createBlock(data)
    data = ops.link(r.data, r.id, 'python')
    expect(fullGraph(data, new Set(['esempio'])).edges).toHaveLength(3)
    expect(fullGraph(data, new Set([NO_KIND])).edges).toHaveLength(4)
  })

  it('il grafo della pagina mostra i suoi blocchi e le altre pagine di quei blocchi', () => {
    let data = demoData()
    const r = ops.createBlock(data, { title: 'Isolata' })
    data = r.data
    const g = localGraph(data, 'python')
    expect(g.nodes.map((n) => n.id).sort()).toEqual(['machine-learning', 'matematica', 'python', 'reti-neurali', 'transformer'])
    expect(g.nodes.some((n) => n.id === r.id)).toBe(false)
    expect(localGraph(data, r.id).edges).toHaveLength(0)
  })
})

describe('tag', () => {
  it('si normalizzano, non si ripetono e si contano', async () => {
    const { normalizeTag } = await import('./model')
    expect(normalizeTag('  #Da Studiare ')).toBe('da-studiare')
    expect(normalizeTag(' # ')).toBe('')
    let data = demoData()
    data = ops.addTag(data, 'transformer', '#Esame')
    data = ops.addTag(data, 'transformer', 'esame')
    data = ops.addTag(data, 'transformer', 'da studiare')
    data = ops.addTag(data, 'python', 'da-studiare')
    expect(data.blocks.transformer.tags).toEqual(['da-studiare', 'esame'])
    expect(ops.allTags(data)).toEqual([['da-studiare', 2], ['esame', 1]])
    data = ops.removeTag(data, 'transformer', 'ESAME')
    expect(data.blocks.transformer.tags).toEqual(['da-studiare'])
  })
})
