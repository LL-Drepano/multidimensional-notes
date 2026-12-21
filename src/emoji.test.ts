import { describe, expect, it } from 'vitest'
import { emojiOf, searchEmojis } from './emoji'

describe('emoji', () => {
  it('si cercano per nome inglese, prima quelle che cominciano con il testo', () => {
    expect(searchEmojis('fire')[0].emoji).toBe('🔥')
    expect(searchEmojis('fir')[0].emoji).toBe('🔥')
    expect(emojiOf('thumbsup')).toBe('👍')
    expect(searchEmojis('thumbs').map((e) => e.emoji)).toContain('👍')
    expect(searchEmojis('xyzxyz')).toEqual([])
    expect(searchEmojis('', 5)).toHaveLength(5)
  })

  it('senza ricerca le prime sono faccine, non le lettere delle bandiere', () => {
    expect(searchEmojis('', 1)[0].emoji).toBe('😀')
    expect(searchEmojis('regional').map((e) => e.emoji)).not.toContain('🇦')
  })

  it('il codice breve esatto dà l’emoji', () => {
    expect(emojiOf('fire')).toBe('🔥')
    expect(emojiOf('nessuna')).toBeNull()
  })
})
