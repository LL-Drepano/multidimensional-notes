import { create } from 'zustand'

/** Domanda mostrata dalla finestra di conferma dell'app (`ConfirmDialog`). */
export type ConfirmRequest = { title: string; message: string; okLabel: string }

type ConfirmState = {
  request: ConfirmRequest | null
  resolve: ((ok: boolean) => void) | null
}

export const useConfirm = create<ConfirmState>(() => ({ request: null, resolve: null }))

/**
 * Chiede una conferma con la finestra dell'app, senza il suono e l'aspetto
 * delle finestre di Windows (richiesta dell'utente del 10 dicembre 2026);
 * vero se l'utente sceglie `okLabel`. Una domanda nuova mentre un'altra è
 * aperta risponde «no» a quella aperta. Nell'app `window.confirm` non va
 * usata: il plugin dei dialoghi di Tauri la sostituisce con una funzione
 * asincrona, che restituisce una promessa (sempre «vera» in un `if`).
 */
export function askConfirmation(title: string, message: string, okLabel: string): Promise<boolean> {
  useConfirm.getState().resolve?.(false)
  return new Promise((resolve) => useConfirm.setState({ request: { title, message, okLabel }, resolve }))
}

/** Risposta alla domanda aperta: chiude la finestra e risolve la promessa di `askConfirmation`. */
export function answerConfirmation(ok: boolean) {
  const { resolve } = useConfirm.getState()
  useConfirm.setState({ request: null, resolve: null })
  resolve?.(ok)
}
