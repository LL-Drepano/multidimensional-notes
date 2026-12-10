import { useEffect, useRef } from 'react'
import { answerConfirmation, useConfirm } from '../confirm'

/**
 * Finestra di conferma dell'app (per esempio prima di «Delete»), al posto di
 * quella di Windows: Invio sceglie il pulsante con il fuoco (all'inizio quello
 * di conferma), Esc o un clic fuori dalla finestra annullano.
 */
export function ConfirmDialog() {
  const request = useConfirm((s) => s.request)
  const ok = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (request) ok.current?.focus()
  }, [request])

  if (!request) return null
  return (
    <div
      className="confirm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) answerConfirmation(false)
      }}
    >
      <div
        className="confirm__box"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            answerConfirmation(false)
          }
        }}
      >
        <h2 id="confirm-title" className="confirm__title">
          {request.title}
        </h2>
        <p id="confirm-message" className="confirm__message">
          {request.message}
        </p>
        <div className="confirm__buttons">
          <button type="button" className="confirm__cancel" onClick={() => answerConfirmation(false)}>
            Cancel
          </button>
          <button ref={ok} type="button" className="confirm__ok" onClick={() => answerConfirmation(true)}>
            {request.okLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
