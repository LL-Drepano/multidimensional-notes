import { describe, expect, it } from 'vitest'
import { escapeAction } from './escapeKey'

const key = (fields: Partial<Parameters<typeof escapeAction>[0]>) => ({
  key: 'Escape',
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  target: null,
  defaultPrevented: false,
  ...fields,
})

/** Elemento finto: `closest` trova un antenato solo se l'elemento è dentro un campo di testo. */
const element = (insideTextField: boolean, isContentEditable = false) =>
  ({ isContentEditable, closest: () => (insideTextField ? {} : null) }) as unknown as EventTarget

describe('Esc', () => {
  it('fuori dal testo torna alla schermata precedente', () => {
    expect(escapeAction(key({}), false)).toBe('back')
    expect(escapeAction(key({ target: element(false) }), false)).toBe('back')
  })

  it('nelle caselle di testo e negli editor fa uscire il cursore dal testo', () => {
    expect(escapeAction(key({ target: element(true) }), false)).toBe('blur')
    // L'editor di testo segna sempre Esc come già usato.
    expect(escapeAction(key({ target: element(false, true), defaultPrevented: true }), false)).toBe('blur')
  })

  it('non fa niente con altri tasti, con un menu aperto o se Esc è già stato usato fuori dal testo', () => {
    expect(escapeAction(key({ key: 'Enter' }), false)).toBeNull()
    expect(escapeAction(key({ shiftKey: true }), false)).toBeNull()
    expect(escapeAction(key({ target: element(false, true) }), true)).toBeNull()
    expect(escapeAction(key({ defaultPrevented: true }), false)).toBeNull()
  })
})
