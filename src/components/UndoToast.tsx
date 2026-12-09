import { useStore } from '../store'

/** Messaggio in fondo alla finestra dopo un'eliminazione, con il pulsante «Annulla». */
export function UndoToast() {
  const toast = useStore((s) => s.toast)
  if (!toast) return null
  const store = useStore.getState()
  return (
    <div className="toast" role="status">
      <span>{toast.text}</span>
      {toast.canUndo && (
        <button type="button" className="toast__undo" title="Annulla l'eliminazione (Ctrl+Z)" onClick={() => store.undo()}>
          Annulla
        </button>
      )}
      <button type="button" className="toast__close" aria-label="Chiudi il messaggio" onClick={() => store.dismissToast()}>
        ×
      </button>
    </div>
  )
}
