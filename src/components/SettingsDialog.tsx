import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { applyCaretBlink, savedCaretBlink } from '../caretBlink'
import { Switch } from './Switch'

/**
 * Finestra delle impostazioni dell'app, che si apre con «Settings» nella
 * barra laterale, come in quasi tutte le app (richiesta dell'utente del 20
 * dicembre 2026: nella barra laterale «Settings» e il gruppo «Autistic
 * settings» sarebbero stati due sezioni apribili una dentro l'altra). I
 * gruppi di impostazioni si aprono e si chiudono; per ora c'è «Autistic
 * settings», con l'interruttore del lampeggio del cursore (src/caretBlink.ts).
 * Esc, un clic fuori dalla finestra o «✕» la chiudono. La finestra sta
 * direttamente nel `body`: dentro la barra laterale, che con `position:
 * sticky` è un livello a sé, finiva sotto la pagina.
 */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [caretBlink, setCaretBlink] = useState(savedCaretBlink)

  // Il fuoco va nella finestra, così Esc arriva a lei.
  useEffect(() => box.current?.focus(), [])

  return createPortal(
    <div
      className="settings"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={box}
        className="settings__box"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      >
        <div className="settings__head">
          <h2 id="settings-title" className="settings__title">
            Settings
          </h2>
          <button type="button" className="settings__close" title="Close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <details className="settings__group">
          <summary>Autistic settings</summary>
          <Switch
            label="Blinking cursor"
            title="The text cursor blinks while it waits for you to write"
            on={caretBlink}
            onChange={(on) => {
              setCaretBlink(on)
              applyCaretBlink(on)
            }}
          />
        </details>
      </div>
    </div>,
    document.body,
  )
}
