import { describe, expect, it } from 'vitest'
import { isSelectAllKey, joinPieces } from './pageSelection'

/** Un elemento della pagina: `editable` dice se è (o sta dentro) una casella di testo o un editor. */
const element = (editable: boolean) => ({ isContentEditable: false, closest: () => (editable ? {} : null) })

const key = (key: string, target: unknown, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }> = {}) => ({
  key,
  ctrlKey: true,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  target: target as EventTarget,
  ...extra,
})

describe('Ctrl+A fuori dai testi', () => {
  it('fuori dai testi Ctrl+A (e Cmd+A) seleziona la pagina', () => {
    expect(isSelectAllKey(key('a', element(false)))).toBe(true)
    expect(isSelectAllKey(key('A', element(false)))).toBe(true)
    expect(isSelectAllKey(key('a', element(false), { ctrlKey: false, metaKey: true }))).toBe(true)
  })

  it('in un testo o in una casella Ctrl+A resta quello del testo', () => {
    expect(isSelectAllKey(key('a', element(true)))).toBe(false)
    expect(isSelectAllKey(key('a', { isContentEditable: true }))).toBe(false)
  })

  it('A senza Ctrl, o con altri tasti, non seleziona la pagina', () => {
    expect(isSelectAllKey(key('a', element(false), { ctrlKey: false }))).toBe(false)
    expect(isSelectAllKey(key('a', element(false), { shiftKey: true }))).toBe(false)
    expect(isSelectAllKey(key('a', element(false), { altKey: true }))).toBe(false)
    expect(isSelectAllKey(key('z', element(false)))).toBe(false)
  })

  it('i testi copiati insieme si uniscono nell\'ordine della pagina, separati da una riga vuota', () => {
    expect(
      joinPieces([
        { html: '<p><strong>Titolo</strong></p>', text: 'Titolo' },
        { html: '<p>Testo</p><p>Altro</p>', text: 'Testo\n\nAltro' },
      ]),
    ).toEqual({ html: '<p><strong>Titolo</strong></p><p>Testo</p><p>Altro</p>', text: 'Titolo\n\nTesto\n\nAltro' })
  })

  it('un testo con la sola immagine non aggiunge righe vuote al testo semplice', () => {
    expect(
      joinPieces([
        { html: '<p>Prima</p>', text: 'Prima' },
        { html: '<img src="data:image/png;base64,AAAA">', text: '' },
        { html: '<p>Dopo</p>', text: 'Dopo' },
      ]).text,
    ).toBe('Prima\n\nDopo')
  })
})
