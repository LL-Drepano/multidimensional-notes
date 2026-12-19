import { isEditable, type KeyInfo } from './undoKey'

/**
 * Menu e riquadri che Esc chiude da soli: il menu «/», quello delle emoji,
 * il riquadro di una formula, la scelta dell'icona della pagina, il menu di
 * un blocco, la finestra di conferma, quella delle impostazioni e la vista
 * ingrandita di un'immagine.
 */
export const ESCAPE_MENUS = '.slash-menu, .math-popover, .emoji-picker, .confirm, .settings, .block-menu, .image-zoom'

/**
 * Che cosa fa Esc premuto da solo:
 * - niente se era aperto uno dei menu di ESCAPE_MENUS (`menuOpen`), che Esc chiude;
 * - 'blur' nelle caselle di testo e negli editor: il cursore esce dal testo;
 * - 'back' altrove: si torna alla schermata precedente, se Esc non l'ha già
 *   usato qualcos'altro (per esempio un trascinamento, che Esc annulla).
 * Negli editor non si guarda `defaultPrevented`: l'editor di testo lo imposta
 * sempre per Esc.
 */
export function escapeAction(e: KeyInfo & { defaultPrevented: boolean }, menuOpen: boolean): 'blur' | 'back' | null {
  if (e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || menuOpen) return null
  if (isEditable(e.target)) return 'blur'
  return e.defaultPrevented ? null : 'back'
}
