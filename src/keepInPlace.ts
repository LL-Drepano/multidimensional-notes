/** Azioni con cui l'utente scorre la pagina, o la tocca: da quel momento l'elemento non si tiene più fermo. */
const USER_INPUT = ['wheel', 'keydown', 'pointerdown', 'touchstart'] as const

/**
 * Tiene fermo `element` nella finestra per `duration` millisecondi: se la
 * pagina si sposta (per esempio perché il browser la scorre per tenere fermo
 * un altro elemento, o perché un'immagine finisce di caricarsi più in alto),
 * la si scorre in modo che l'elemento torni dov'era. La correzione avviene
 * prima che la finestra si ridisegni, quindi lo spostamento non si vede.
 * Smette prima se l'utente usa la rotella, la tastiera, il mouse (anche
 * sulla barra di scorrimento) o il tocco.
 *
 * Serve ad aprire un blocco con il triangolo senza che il titolo si sposti
 * (richiesta dell'utente del 14 dicembre 2026). Restituisce la funzione che
 * smette subito.
 */
export function keepInPlace(element: HTMLElement, duration = 2000): () => void {
  const top = element.getBoundingClientRect().top
  const fix = () => {
    if (!element.isConnected) return stop()
    const shift = element.getBoundingClientRect().top - top
    if (Math.abs(shift) >= 0.5) window.scrollBy(0, shift)
  }
  // L'altezza della pagina cambia quando compare il testo del blocco o si carica un'immagine;
  // lo scorrimento cambia, per esempio, quando il browser tiene fermo un altro elemento.
  const observer = new ResizeObserver(fix)
  observer.observe(document.body)
  window.addEventListener('scroll', fix)
  const timer = window.setTimeout(stop, duration)
  for (const type of USER_INPUT) window.addEventListener(type, stop, { capture: true, passive: true })

  function stop() {
    observer.disconnect()
    window.removeEventListener('scroll', fix)
    window.clearTimeout(timer)
    for (const type of USER_INPUT) window.removeEventListener(type, stop, { capture: true })
  }
  return stop
}
