/**
 * Grandezza delle formule scelta perché le linee di «=» si vedano uguali.
 *
 * Nei caratteri di KaTeX le linee orizzontali di «=» (e di «≡», «⇒», «⇐», «≅», «≐», «≦»…) distano
 * 0,194 em. Su Windows il browser disegna un carattere con una grandezza intera di pixel dello schermo
 * (la grandezza in pixel CSS per devicePixelRatio, arrotondata), e il modo in cui le due linee cadono
 * sulle righe di pixel dipende solo da questa grandezza: con alcune grandezze una linea cade su una sola
 * riga di pixel e si vede netta, l'altra si divide fra due righe e si vede più sfumata. Con KaTeX la
 * formula è grande 1.21 volte il testo intorno; l'app usa invece la grandezza più vicina fra quelle con
 * le due linee uguali, e la scrive nello stile di ogni formula.
 */
export const BAR_GAP_EM = 0.194

/** Grandezza delle formule di KaTeX rispetto al testo intorno. */
export const KATEX_SCALE = 1.21

/**
 * Grandezze, in pixel dello schermo, con cui le due linee di «=» si vedono uguali (o quasi: 26, 46 e 57),
 * misurate il 16 dicembre 2026 su Windows, uguali con gli ingrandimenti 100%, 125% e 150%.
 */
export const MEASURED_SIZES = [12, 15, 16, 20, 22, 26, 31, 36, 41, 46, 52, 56, 57, 62]

/**
 * Grandezza, in pixel dello schermo, più vicina a `target` fra quelle con le linee uguali. Oltre l'ultima
 * grandezza misurata, quella con le linee a un numero intero di pixel l'una dall'altra; sotto la prima,
 * `target` arrotondato.
 */
export function equalBarsSize(target: number): number {
  const last = MEASURED_SIZES[MEASURED_SIZES.length - 1]
  if (target < MEASURED_SIZES[0] - 1) return Math.round(target)
  if (target > last + 2) return Math.round(Math.round(target * BAR_GAP_EM) / BAR_GAP_EM)
  return MEASURED_SIZES.reduce((best, size) => (Math.abs(size - target) < Math.abs(best - target) ? size : best))
}

/** Grandezza, in pixel CSS, di una formula nel testo grande `base` pixel CSS, con questo `devicePixelRatio`. */
export function mathSize(base: number, ratio: number): number {
  return equalBarsSize(KATEX_SCALE * base * ratio) / ratio
}

/** Dà la grandezza giusta a una formula disegnata da KaTeX (elemento `.katex`). */
function fit(katex: HTMLElement): void {
  const parent = katex.parentElement
  if (!parent) return
  katex.style.fontSize = `${mathSize(parseFloat(getComputedStyle(parent).fontSize), window.devicePixelRatio)}px`
}

/**
 * Dà la grandezza giusta a ogni formula che compare in `root`, e di nuovo a tutte quando cambia
 * `devicePixelRatio` (per esempio quando la finestra passa a uno schermo con un altro ingrandimento).
 * Solo su Windows, dove le grandezze sono state misurate.
 */
export function watchMathSizes(root: HTMLElement = document.body): void {
  if (!navigator.userAgent.includes('Windows')) return
  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof HTMLElement)) continue
        if (node.classList.contains('katex')) fit(node)
        node.querySelectorAll<HTMLElement>('.katex').forEach(fit)
      }
    }
  }).observe(root, { childList: true, subtree: true })
  const refit = () => {
    root.querySelectorAll<HTMLElement>('.katex').forEach(fit)
    // La condizione smette di essere vera, e avvisa, quando devicePixelRatio cambia.
    window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', refit, { once: true })
  }
  refit()
}
