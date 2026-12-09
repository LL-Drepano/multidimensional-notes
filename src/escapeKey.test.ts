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
    expect(escapeAction(key({}))).toBe('back')
    expect(escapeAction(key({ target: element(false) }))).toBe('back')
  })

  it('nelle caselle di testo e negli editor fa uscire il cursore dal testo', () => {
    expect(escapeAction(key({ target: element(true) }))).toBe('blur')
    expect(escapeAction(key({ target: element(false, true) }))).toBe('blur')
  })

  it('non fa niente con altri tasti o se Esc è già stato usato', () => {
    expect(escapeAction(key({ key: 'Enter' }))).toBeNull()
    expect(escapeAction(key({ shiftKey: true }))).toBeNull()
    expect(escapeAction(key({ defaultPrevented: true }))).toBeNull()
  })
})
