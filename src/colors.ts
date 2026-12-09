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
