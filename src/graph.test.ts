import { describe, expect, it } from 'vitest'
import { fullGraph, localGraph, NO_KIND } from './graph'
import { demoData, withBlock, withLink } from './testData'

describe('grafo', () => {
  it('contiene tutti i blocchi e tutti i collegamenti, con il tipo', () => {
    const g = fullGraph(demoData())
    expect(g.nodes).toHaveLength(5)
    expect(g.nodes.find((n) => n.id === 'python')?.isPage).toBe(true)
    expect(g.edges).toHaveLength(4)
    expect(g.edges.find((e) => e.target === 'python')?.kind).toBe('implementazione')
  })

  it('nasconde i collegamenti dei tipi scelti, compresi quelli senza tipo', () => {
    const data = withLink(withBlock(demoData(), { id: 'nuovo' }), 'nuovo', 'python')
    expect(fullGraph(data, new Set(['esempio'])).edges).toHaveLength(3)
    expect(fullGraph(data, new Set([NO_KIND])).edges).toHaveLength(4)
  })

  it('il grafo della pagina mostra i suoi blocchi e le altre pagine di quei blocchi', () => {
    const data = withBlock(demoData(), { id: 'isolata', title: 'Isolata' })
    const g = localGraph(data, 'python')
    expect(g.nodes.map((n) => n.id).sort()).toEqual(['machine-learning', 'matematica', 'python', 'reti-neurali', 'transformer'])
    expect(g.nodes.some((n) => n.id === 'isolata')).toBe(false)
    expect(localGraph(data, 'isolata').edges).toHaveLength(0)
  })
})
