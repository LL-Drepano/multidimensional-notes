/**
 * Colori del testo e dello sfondo, gli stessi di Notion. Nel testo dei
 * blocchi si salva il nome della variabile CSS (per esempio
 * `var(--c-red)`), non il colore: così ogni tema può dare al rosso la
 * tonalità che si legge meglio sul suo sfondo.
 */
export const COLORS: { name: string; label: string }[] = [
  { name: 'gray', label: 'Gray' },
  { name: 'brown', label: 'Brown' },
  { name: 'orange', label: 'Orange' },
  { name: 'yellow', label: 'Yellow' },
  { name: 'green', label: 'Green' },
  { name: 'blue', label: 'Blue' },
  { name: 'purple', label: 'Purple' },
  { name: 'pink', label: 'Pink' },
  { name: 'red', label: 'Red' },
]

export const textColor = (name: string) => `var(--c-${name})`
export const backgroundColor = (name: string) => `var(--bg-${name})`

/**
 * Valori dei colori nei temi chiaro (anche «carta») e scuro, gli stessi di
 * `index.css` (un test controlla che lo restino). Servono a riconoscere i
 * colori del testo incollato da Notion, che arrivano come valori RGB.
 */
export const PALETTES: Record<'light' | 'dark', Record<'text' | 'background', Record<string, string>>> = {
  light: {
    text: {
      gray: '#787774',
      brown: '#9f6b53',
      orange: '#d9730d',
      yellow: '#cb912f',
      green: '#448361',
      blue: '#337ea9',
      purple: '#9065b0',
      pink: '#c14c8a',
      red: '#d44c47',
    },
    background: {
      gray: '#f1f1ef',
      brown: '#f4eeee',
      orange: '#fbecdd',
      yellow: '#fbf3db',
      green: '#edf3ec',
      blue: '#e7f3f8',
      purple: '#f4f0f7',
      pink: '#faf1f5',
      red: '#fdebec',
    },
  },
  dark: {
    text: {
      gray: '#9b9b9b',
      brown: '#ba856f',
      orange: '#c77d48',
      yellow: '#ca9849',
      green: '#529e72',
      blue: '#5e87c9',
      purple: '#9d68d3',
      pink: '#d15796',
      red: '#df5452',
    },
    background: {
      gray: '#2f2f2f',
      brown: '#4a3228',
      orange: '#5c3b23',
      yellow: '#564328',
      green: '#243d30',
      blue: '#143a4e',
      purple: '#3c2d49',
      pink: '#4e2c3c',
      red: '#522e2a',
    },
  },
}

/** Componenti rosso, verde, blu e opacità di un colore CSS scritto come `#rgb`, `#rrggbb`, `rgb(…)` o `rgba(…)`. */
function rgbaOf(value: string): [number, number, number, number] | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1]
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1]
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(value)
  if (!rgb) return null
  const alpha = rgb[4] === undefined ? 1 : rgb[4].endsWith('%') ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4])
  return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), alpha]
}

/** Distanza massima fra un colore incollato e il colore dell'app più vicino perché diventi quel colore. */
const MAX_DISTANCE = 48

/**
 * Colore dell'app per un colore del testo incollato: una variabile del tema
 * (`var(--c-…)` per il testo, `var(--bg-…)` per lo sfondo) resta com'è; un
 * valore RGB, come quelli che manda Notion, diventa il colore dell'app più
 * vicino, nel tema chiaro o in quello scuro, se è abbastanza vicino. Gli
 * altri valori danno `null`: per esempio il colore normale del testo di
 * Notion, `rgba(44, 44, 43, 1)`, che nel tema scuro dell'app si leggeva male
 * (segnalazione dell'utente del 12 dicembre 2026), o uno sfondo bianco o nero.
 */
export function themeColorFor(value: unknown, kind: 'text' | 'background'): string | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const v = value.trim()
  const own = /^var\(--(c|bg)-([a-z]+)\)$/.exec(v)
  if (own) return (own[1] === 'c') === (kind === 'text') && COLORS.some((c) => c.name === own[2]) ? v : null
  const rgba = rgbaOf(v)
  if (!rgba) return null
  const [r, g, b, alpha] = rgba
  if (alpha < (kind === 'text' ? 0.5 : 1)) return null
  // Uno sfondo quasi bianco o quasi nero e senza tinta è quello della pagina, non un colore.
  if (kind === 'background' && Math.max(r, g, b) - Math.min(r, g, b) <= 8 && (Math.min(r, g, b) >= 245 || Math.max(r, g, b) <= 40))
    return null
  let best: string | null = null
  let bestDistance = Infinity
  for (const palette of [PALETTES.light, PALETTES.dark]) {
    for (const [name, hex] of Object.entries(palette[kind])) {
      const [pr, pg, pb] = rgbaOf(hex) ?? [0, 0, 0]
      const distance = Math.hypot(r - pr, g - pg, b - pb)
      if (distance < bestDistance) {
        best = name
        bestDistance = distance
      }
    }
  }
  if (!best || bestDistance > MAX_DISTANCE) return null
  return kind === 'text' ? textColor(best) : backgroundColor(best)
}
