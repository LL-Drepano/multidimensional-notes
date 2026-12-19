import { describe, expect, it } from 'vitest'
import { BLOCK_GROUPS, BLOCK_TYPES, filterBlockTypes } from './blockTypes'

describe('menu «/»', () => {
  it('senza testo mostra tutti i tipi di elemento', () => {
    expect(filterBlockTypes('  ')).toEqual(BLOCK_TYPES)
  })

  it('trova i tipi per nome italiano o inglese, senza distinguere le maiuscole', () => {
    const ids = (q: string) => filterBlockTypes(q).map((t) => t.id)
    expect(ids('Titolo')).toEqual(['h1', 'h2', 'h3', 'h4'])
    expect(ids('h2')).toEqual(['h2'])
    expect(ids('todo')).toEqual(['task'])
    expect(ids('elenco')).toEqual(['bullet', 'ordered'])
    expect(ids('callout')).toEqual(['callout'])
    expect(ids('nessuno')).toEqual([])
    expect(ids('formula')).toEqual(['math', 'inline-math'])
    expect(ids('inline formula')).toEqual(['inline-math'])
    expect(ids('Heading')).toEqual(['h1', 'h2', 'h3', 'h4'])
    expect(ids('latex')).toEqual(['math', 'inline-math'])
    expect(ids('table')).toEqual(['table'])
  })

  it('le sezioni come in Notion: i tipi della stessa sezione stanno insieme, nell\'ordine delle sezioni', () => {
    const groups = BLOCK_TYPES.map((t) => t.group).filter((g, i, all) => g !== all[i - 1])
    expect(groups).toEqual(Object.keys(BLOCK_GROUPS))
    const of = (id: string) => BLOCK_TYPES.find((t) => t.id === id)?.group
    expect([of('quote'), of('callout'), of('divider'), of('toggle'), of('table')]).toEqual(['basic', 'basic', 'basic', 'basic', 'basic'])
    expect([of('image'), of('code')]).toEqual(['media', 'media'])
    expect([of('math'), of('columns-2')]).toEqual(['advanced', 'advanced'])
  })

  it('la linea di separazione non trasforma un paragrafo', () => {
    const turnInto = BLOCK_TYPES.filter((t) => t.turnInto).map((t) => t.id)
    expect(turnInto).not.toContain('divider')
    expect(turnInto).not.toContain('math')
    expect(turnInto).toContain('toggle')
    // La tabella si sceglie anche dal menu sul testo: il contenuto dell'elemento va nella prima cella.
    expect(turnInto).toContain('table')
    expect(BLOCK_TYPES.find((t) => t.id === 'table')?.turn).toBeDefined()
  })
})
