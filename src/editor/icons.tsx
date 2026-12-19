/**
 * Icona dell'immagine nel menu «/» (13 dicembre 2026, su richiesta
 * dell'utente: l'emoji 🖼 era poco chiara e storta). Una cornice con due
 * colline e un sole al centro, simmetrica, a tratto sottile come le icone del
 * menu di formattazione.
 */
export function ImageIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <circle cx="8" cy="6" r="1.2" />
      <path d="M2 11.5l3.5-3.5 2.5 2.5 2.5-2.5 3.5 3.5" />
    </svg>
  )
}

/**
 * Icone di «Text on the left» e «Text on the right» nel menu della maniglia
 * (19 dicembre 2026): tre righe di testo da una parte e un riquadro, l'elemento,
 * dall'altra.
 */
export function TextBesideIcon({ side }: { side: 'left' | 'right' }) {
  const lines = side === 'left' ? 1.5 : 9.5
  const box = side === 'left' ? 9.5 : 1.5
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={`M${lines} 4.5h5M${lines} 8h5M${lines} 11.5h3.5`} />
      <rect x={box} y="3.5" width="5" height="9" rx="1" />
    </svg>
  )
}
