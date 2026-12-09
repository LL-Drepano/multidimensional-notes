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
        <button type="button" className="toast__undo" title="Undo the deletion (Ctrl+Z)" onClick={() => store.undo()}>
          Undo
        </button>
      )}
      <button type="button" className="toast__close" aria-label="Close the message" onClick={() => store.dismissToast()}>
        ×
      </button>
    </div>
  )
}
