/** Parte di un evento della tastiera che serve a riconoscere Ctrl+Z ed Esc. */
export interface KeyInfo {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  altKey: boolean
  target: EventTarget | null
}

/**
 * Vero se il tasto premuto deve annullare l'ultima eliminazione: Ctrl+Z,
 * senza altri tasti, fuori dalle caselle di testo e dagli editor, dove Ctrl+Z
 * annulla invece l'ultima modifica del testo.
 */
export function isUndoDeletionKey(e: KeyInfo): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return false
  return !isEditable(e.target)
}

/** Vero se l'elemento è una casella di testo, un menu a tendina o un editor, oppure è dentro uno di questi. */
export function isEditable(target: EventTarget | null): boolean {
  const element = target as { isContentEditable?: boolean; closest?: (selector: string) => unknown } | null
  if (!element) return false
  if (element.isContentEditable) return true
  return !!element.closest?.('input, textarea, select, [contenteditable="true"]')
}
