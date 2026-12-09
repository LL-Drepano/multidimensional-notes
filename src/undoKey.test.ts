import { describe, expect, it } from 'vitest'
import { isUndoDeletionKey } from './undoKey'

const key = (fields: Partial<Parameters<typeof isUndoDeletionKey>[0]>) => ({
  key: 'z',
  ctrlKey: true,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  target: null,
  ...fields,
})

/** Elemento finto: `closest` trova un antenato solo se l'elemento è dentro un campo di testo. */
const element = (insideTextField: boolean, isContentEditable = false) =>
  ({ isContentEditable, closest: () => (insideTextField ? {} : null) }) as unknown as EventTarget

describe('Ctrl+Z per annullare le eliminazioni', () => {
  it('vale solo per Ctrl+Z senza altri tasti', () => {
    expect(isUndoDeletionKey(key({}))).toBe(true)
    expect(isUndoDeletionKey(key({ key: 'Z' }))).toBe(true)
    expect(isUndoDeletionKey(key({ ctrlKey: false }))).toBe(false)
    expect(isUndoDeletionKey(key({ shiftKey: true }))).toBe(false)
    expect(isUndoDeletionKey(key({ key: 'y' }))).toBe(false)
  })

  it('nelle caselle di testo e negli editor resta l’annullamento del testo', () => {
    expect(isUndoDeletionKey(key({ target: element(false) }))).toBe(true)
    expect(isUndoDeletionKey(key({ target: element(true) }))).toBe(false)
    expect(isUndoDeletionKey(key({ target: element(false, true) }))).toBe(false)
  })
})
