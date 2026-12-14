/**
 * Spazio vuoto in fondo alla pagina (richiesta dell'utente del 14 dicembre
 * 2026). Con la pagina scorsa fino in fondo, comprimere un blocco la accorcia
 * e il browser la fa risalire: il titolo del blocco scendeva. Per tenerlo
 * fermo, `keepInPlace` allunga la pagina con questo spazio quanto serve.
 * Lo spazio si accorcia di nuovo quando l'utente risale o quando la pagina si
 * allunga: sotto il contenuto resta solo lo spazio che la finestra sta
 * mostrando, quindi non si può scorrere oltre il punto in cui si era.
 */

/** Classe dell'elemento vuoto in fondo alla pagina (in PageView). */
export const SPACER_CLASS = 'page-spacer'

/**
 * Altezza dello spazio con cui la finestra può scorrere fino a `scrollTop`,
 * data l'altezza attuale dello spazio, quella della finestra e quella di
 * tutta la pagina.
 */
export function grownHeight(spacer: number, scrollTop: number, viewport: number, scrollHeight: number): number {
  const missing = scrollTop + viewport - scrollHeight
  return missing > 0 ? spacer + Math.ceil(missing) : spacer
}

/**
 * Altezza dello spazio senza la parte che non serve a mostrare ciò che la
 * finestra mostra ora. Le differenze sotto un pixel non contano, perché lo
 * scorrimento ha posizioni frazionarie.
 */
export function trimmedHeight(spacer: number, scrollTop: number, viewport: number, scrollHeight: number): number {
  const needed = Math.max(0, Math.ceil(scrollTop + viewport - (scrollHeight - spacer)))
  return needed <= spacer - 1 ? needed : spacer
}

function resize(next: (spacer: number, scrollTop: number, viewport: number, scrollHeight: number) => number, scrollTop: number) {
  const element = document.querySelector<HTMLElement>(`.${SPACER_CLASS}`)
  if (!element) return
  const root = document.documentElement
  const current = element.offsetHeight
  const height = next(current, scrollTop, root.clientHeight, root.scrollHeight)
  if (height !== current) element.style.height = `${height}px`
}

/** Allunga lo spazio in fondo quanto serve perché la finestra possa scorrere fino a `scrollTop`. */
export function makeRoom(scrollTop: number) {
  resize(grownHeight, scrollTop)
}

/** Toglie dallo spazio in fondo la parte che non serve più. */
export function trimSpacer() {
  resize(trimmedHeight, window.scrollY)
}

/** Accorcia lo spazio quando l'utente scorre o la pagina cambia altezza; restituisce la funzione che smette. */
export function watchSpacer(): () => void {
  const observer = new ResizeObserver(trimSpacer)
  observer.observe(document.body)
  window.addEventListener('scroll', trimSpacer)
  return () => {
    observer.disconnect()
    window.removeEventListener('scroll', trimSpacer)
  }
}
