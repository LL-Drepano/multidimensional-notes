import { afterEach, describe, expect, it, vi } from 'vitest'
import { BAR_GAP_EM, mathStep, watchMathStep } from './mathGrid'
import css from './index.css?raw'

/** Distanza, in pixel dello schermo, fra le due linee di «=» in una formula grande `size` pixel CSS. */
const gap = (size: number, ratio: number) => BAR_GAP_EM * size * ratio

/** Grandezza che il CSS dà alla formula: `round(nearest, 1.21em, var(--math-step))`. */
const snapped = (size: number, ratio: number) => Math.round(size / mathStep(ratio)) * mathStep(ratio)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('grandezza delle formule allineata ai pixel', () => {
  it('con ogni multiplo del passo le linee di «=» distano un numero intero di pixel dello schermo', () => {
    for (const ratio of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) {
      for (const k of [3, 4, 5, 6, 7, 10]) {
        expect(gap(k * mathStep(ratio), ratio)).toBeCloseTo(k, 9)
      }
    }
  })

  it('nel testo normale, a 16 pixel, la formula passa da 19,36 a circa 20,62 pixel a ogni ridimensionamento comune', () => {
    const size = 16 * 1.21
    // Prima: con lo schermo al 150% le linee distavano 5,63 pixel, quindi una era netta e l'altra sfumata.
    expect(gap(size, 1.5)).toBeCloseTo(5.63, 2)
    for (const ratio of [1, 1.25, 1.5, 1.75, 2]) {
      // Le linee distano 4 pixel CSS: 4, 5, 6, 7 e 8 pixel dello schermo.
      expect(snapped(size, ratio)).toBeCloseTo(4 / BAR_GAP_EM, 6)
      expect(gap(snapped(size, ratio), ratio)).toBeCloseTo(4 * ratio, 6)
    }
  })

  it('nei titoli del testo la formula cambia di poco', () => {
    // Titolo di primo livello (1.75rem, 28 pixel), schermo al 150%: 33,88 pixel diventano 34,36.
    expect(snapped(28 * 1.21, 1.5)).toBeCloseTo(34.36, 2)
  })

  it('il CSS arrotonda la grandezza delle formule al passo di --math-step', () => {
    expect(css).toContain('font-size: round(nearest, 1.21em, var(--math-step, 0.01px));')
  })

  it('aggiorna il passo quando la finestra passa a uno schermo con un altro ridimensionamento', () => {
    // Condizioni create, con la funzione che le ascolta e l'opzione `once`.
    const queries: { query: string; listener: () => void; once: boolean }[] = []
    vi.stubGlobal('window', {
      devicePixelRatio: 1.5,
      matchMedia: (query: string) => ({
        addEventListener: (_: string, listener: () => void, options: { once: boolean }) =>
          queries.push({ query, listener, once: options.once }),
      }),
    })
    const values: string[] = []
    const root = { style: { setProperty: (_: string, value: string) => values.push(value) } } as unknown as HTMLElement
    watchMathStep(root)
    expect(values).toEqual([`${mathStep(1.5)}px`])
    expect(queries.map((q) => q.query)).toEqual(['(resolution: 1.5dppx)'])
    ;(window as { devicePixelRatio: number }).devicePixelRatio = 1.25
    queries[0].listener()
    expect(values.at(-1)).toBe(`${mathStep(1.25)}px`)
    expect(queries.map((q) => q.query)).toEqual(['(resolution: 1.5dppx)', '(resolution: 1.25dppx)'])
    // Ogni condizione avvisa una volta sola: poi ascolta quella nuova.
    expect(queries.every((q) => q.once)).toBe(true)
  })
})
