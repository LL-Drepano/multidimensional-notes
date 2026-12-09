import { isEditable, type KeyInfo } from './undoKey'

/**
 * Che cosa fa Esc premuto da solo:
 * - 'blur' nelle caselle di testo e negli editor: il cursore esce dal testo;
 * - 'back' altrove: si torna alla schermata precedente.
 * null se il tasto non è Esc, se è premuto con altri tasti o se l'ha già
 * usato qualcos'altro (per esempio il menu «/» o un trascinamento, che Esc chiude).
 */
export function escapeAction(e: KeyInfo & { defaultPrevented: boolean }): 'blur' | 'back' | null {
  if (e.key !== 'Escape' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return null
  return isEditable(e.target) ? 'blur' : 'back'
}
