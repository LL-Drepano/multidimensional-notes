/**
 * Grandezza delle formule allineata ai pixel dello schermo.
 *
 * Nei caratteri di KaTeX le linee orizzontali di «=» (e di «≡», «⇒», «⇐», «≅», «≐», «≦»…) distano
 * 0,194 em. Il browser non sposta queste linee sulla griglia dei pixel, come fa invece con i caratteri
 * di Windows: se la loro distanza non è un numero intero di pixel dello schermo, una linea cade su una
 * sola riga di pixel e si vede netta, l'altra si divide fra due righe e si vede più chiara. Con una
 * grandezza delle formule multipla di 1 / (0,194 × devicePixelRatio) pixel CSS la distanza è un numero
 * intero di pixel dello schermo e le linee si vedono uguali: il CSS arrotonda la grandezza delle formule
 * a questo passo, che legge dalla variabile `--math-step`.
 */
export const BAR_GAP_EM = 0.194

/** Passo, in pixel CSS, della grandezza delle formule per uno schermo con questo `devicePixelRatio`. */
export function mathStep(pixelRatio: number): number {
  return 1 / (BAR_GAP_EM * pixelRatio)
}

/**
 * Scrive `--math-step` nell'elemento `root` e lo aggiorna quando cambia `devicePixelRatio`,
 * per esempio quando la finestra passa a uno schermo con un altro ridimensionamento.
 */
export function watchMathStep(root: HTMLElement = document.documentElement): void {
  const update = () => {
    const ratio = window.devicePixelRatio
    root.style.setProperty('--math-step', `${mathStep(ratio)}px`)
    // La condizione smette di essere vera, e avvisa, quando devicePixelRatio cambia.
    window.matchMedia(`(resolution: ${ratio}dppx)`).addEventListener('change', update, { once: true })
  }
  update()
}
