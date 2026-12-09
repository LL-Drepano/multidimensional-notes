import { describe, expect, it } from 'vitest'
import { allCollapsed, collapseKey, withCollapsed, withMovedCard } from './collapsed'

describe('blocchi compressi', () => {
  it('si comprimono e si espandono per pagina', () => {
    let keys = withCollapsed(
      [],
      [
        ['informatica', 'linux'],
        ['informatica', 'git'],
      ],
      true,
    )
    expect(keys).toEqual([collapseKey('informatica', 'linux'), collapseKey('informatica', 'git')])
    expect(
      allCollapsed(keys, [
        ['informatica', 'linux'],
        ['informatica', 'git'],
      ]),
    ).toBe(true)
    // Lo stesso blocco in un'altra pagina, o in un gruppo, resta intero.
    expect(allCollapsed(keys, [['altra', 'linux']])).toBe(false)
    expect(allCollapsed(keys, [['gruppo', 'linux']])).toBe(false)

    keys = withCollapsed(keys, [['informatica', 'git']], false)
    expect(keys).toEqual([collapseKey('informatica', 'linux')])
    expect(
      allCollapsed(keys, [
        ['informatica', 'linux'],
        ['informatica', 'git'],
      ]),
    ).toBe(false)
  })

  it('comprimere di nuovo non crea doppioni', () => {
    const once = withCollapsed([], [['p', 'a']], true)
    expect(
      withCollapsed(
        once,
        [
          ['p', 'a'],
          ['p', 'b'],
        ],
        true,
      ),
    ).toEqual([collapseKey('p', 'a'), collapseKey('p', 'b')])
  })

  it('un blocco spostato in un gruppo mantiene il suo stato', () => {
    const keys = [collapseKey('pagina', 'a'), collapseKey('gruppo', 'b')]
    // Compresso nella pagina: resta compresso nel gruppo.
    expect(withMovedCard(keys, ['pagina', 'a'], ['gruppo', 'a'])).toEqual([collapseKey('gruppo', 'b'), collapseKey('gruppo', 'a')])
    // Intero fuori dal gruppo: resta intero, anche se in passato era stato compresso nel gruppo.
    const old = [collapseKey('gruppo', 'c')]
    expect(withMovedCard(old, ['pagina', 'c'], ['gruppo', 'c'])).toEqual([])
  })

  it('un elenco vuoto non è compresso', () => {
    expect(allCollapsed([collapseKey('p', 'a')], [])).toBe(false)
  })
})
