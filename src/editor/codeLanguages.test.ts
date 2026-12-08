import { describe, expect, it } from 'vitest'
import { CODE_LANGUAGES, codeLanguage } from './codeLanguages'

describe('linguaggi dei blocchi di codice', () => {
  it('senza linguaggio il codice è testo semplice', () => {
    expect(codeLanguage(null)).toBe('plaintext')
    expect(codeLanguage(' ')).toBe('plaintext')
    expect(codeLanguage('Python')).toBe('python')
  })

  it('ci sono i linguaggi usati nelle note e nessun doppione', () => {
    const ids = CODE_LANGUAGES.map(([id]) => id)
    for (const id of ['bash', 'powershell', 'python', 'sql', 'rust']) expect(ids).toContain(id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})
