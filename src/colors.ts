/**
 * Colori del testo e dello sfondo, gli stessi di Notion. Nel testo dei
 * blocchi si salva il nome della variabile CSS (per esempio
 * `var(--c-red)`), non il colore: così ogni tema può dare al rosso la
 * tonalità che si legge meglio sul suo sfondo.
 */
export const COLORS: { name: string; label: string }[] = [
  { name: 'gray', label: 'Grigio' },
  { name: 'brown', label: 'Marrone' },
  { name: 'orange', label: 'Arancione' },
  { name: 'yellow', label: 'Giallo' },
  { name: 'green', label: 'Verde' },
  { name: 'blue', label: 'Blu' },
  { name: 'purple', label: 'Viola' },
  { name: 'pink', label: 'Rosa' },
  { name: 'red', label: 'Rosso' },
]

export const textColor = (name: string) => `var(--c-${name})`
export const backgroundColor = (name: string) => `var(--bg-${name})`
