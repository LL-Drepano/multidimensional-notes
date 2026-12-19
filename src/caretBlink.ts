import { invoke } from '@tauri-apps/api/core'

/**
 * Lampeggio del cursore di testo («Blinking cursor» in «Settings» →
 * «Autistic settings» della barra laterale; richiesta dell'utente del 19
 * dicembre 2026, per un amico a cui il lampeggio dà fastidio). È acceso in
 * modo predefinito; la scelta è una preferenza dell'interfaccia, salvata nel
 * `localStorage` come il tema.
 *
 * Su Windows il cursore smette di lampeggiare con la proprietà CSS
 * `caret-animation: manual` (classe `no-caret-blink` dell'elemento `html`,
 * index.css). Su Linux WebKitGTK segue l'impostazione `gtk-cursor-blink` di
 * GTK, che il comando `set_caret_blink` cambia per la sola app.
 */
const KEY = 'multidimensional-notes-caret-blink'

/** Vero se il cursore deve lampeggiare: lo fa, a meno che l'utente non l'abbia spento. */
export function savedCaretBlink(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off'
  } catch {
    return true
  }
}

/** Applica la scelta e la ricorda. */
export function applyCaretBlink(blink: boolean) {
  document.documentElement.classList.toggle('no-caret-blink', !blink)
  try {
    localStorage.setItem(KEY, blink ? 'on' : 'off')
  } catch {
    // Senza localStorage la scelta vale fino alla chiusura dell'app.
  }
  // Fuori dall'app desktop (o in una versione senza il comando) basta il CSS.
  void invoke('set_caret_blink', { blink }).catch(() => undefined)
}
