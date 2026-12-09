import { describe, expect, it } from 'vitest'
import { allCollapsed, collapseKey, withCollapsed } from './collapsed'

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

  it('un elenco vuoto non è compresso', () => {
    expect(allCollapsed([collapseKey('p', 'a')], [])).toBe(false)
  })
})
