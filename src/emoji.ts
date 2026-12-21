import { emojis } from '@tiptap/extension-emoji'

/** Emoji con il nome e le parole chiave in inglese, come nel menu «:» di Notion. */
export interface EmojiItem {
  emoji: string
  name: string
  shortcodes: string[]
  tags: string[]
}

/*
 * Senza le 26 lettere «regional indicator» (🇦, 🇧…), che servono a comporre le bandiere e su Windows si vedono come
 * lettere normali: erano le prime emoji della scelta senza ricerca (21 dicembre 2026, con la scelta dell'icona dei
 * callout).
 */
const ALL: EmojiItem[] = emojis
  .filter((e) => typeof e.emoji === 'string' && e.emoji && !e.name.startsWith('regional_indicator_'))
  .map((e) => ({ emoji: e.emoji as string, name: e.name, shortcodes: e.shortcodes ?? [], tags: e.tags ?? [] }))

/**
 * Emoji che corrispondono alla ricerca: prima quella con il nome o il codice breve
 * uguale al testo cercato, poi quelle il cui nome o codice breve comincia
 * con il testo cercato («fire» per «:fi»), poi quelle con una
 * parola chiave o una parte del nome uguale. Senza testo: le prime emoji.
 */
export function searchEmojis(query: string, limit = 8): EmojiItem[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, '_')
  if (!q) return ALL.slice(0, limit)
  const exact = ALL.filter((e) => e.name === q || e.shortcodes.includes(q))
  // Fra quelle che cominciano con il testo cercato, prima i nomi più corti: «:fir» propone prima «fire» di «firefighter».
  const shortest = (e: EmojiItem) => Math.min(...[e.name, ...e.shortcodes].filter((s) => s.startsWith(q)).map((s) => s.length))
  const starts = ALL.filter((e) => !exact.includes(e) && (e.name.startsWith(q) || e.shortcodes.some((s) => s.startsWith(q)))).sort(
    (a, b) => shortest(a) - shortest(b),
  )
  const others = ALL.filter(
    (e) => !exact.includes(e) && !starts.includes(e) && (e.tags.some((t) => t.startsWith(q)) || e.name.includes(q)),
  )
  return [...exact, ...starts, ...others].slice(0, limit)
}

/** Emoji del codice breve esatto, per esempio «🔥» per «fire». */
export function emojiOf(shortcode: string): string | null {
  const q = shortcode.toLowerCase()
  return ALL.find((e) => e.shortcodes.includes(q) || e.name === q)?.emoji ?? null
}

/** Un'emoji a caso, per il pulsante «Casuale» dell'icona della pagina. */
export function randomEmoji(): string {
  return ALL[Math.floor(Math.random() * ALL.length)].emoji
}
