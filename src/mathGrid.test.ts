import { describe, expect, it } from 'vitest'
import { BAR_GAP_EM, MEASURED_SIZES, equalBarsSize, mathSize } from './mathGrid'
import css from './index.css?raw'

describe('grandezza delle formule con le linee di «=» uguali', () => {
  it('sceglie la grandezza misurata più vicina', () => {
    // Testo normale (16 pixel CSS): 19,36 pixel dello schermo al 100%, 29,04 al 150%.
    expect(equalBarsSize(19.36)).toBe(20)
    expect(equalBarsSize(29.04)).toBe(31)
    expect(equalBarsSize(24.2)).toBe(26)
    expect(equalBarsSize(33.88)).toBe(36)
    expect(equalBarsSize(38.72)).toBe(41)
    for (const size of MEASURED_SIZES) expect(equalBarsSize(size)).toBe(size)
  })

  it('oltre le grandezze misurate tiene le linee a un numero intero di pixel, sotto non cambia', () => {
    // Titolo di primo livello (28 pixel CSS) al 200%: 67,76 pixel dello schermo.
    const size = equalBarsSize(67.76)
    expect(size).toBe(67)
    expect(Math.abs(size * BAR_GAP_EM - Math.round(size * BAR_GAP_EM))).toBeLessThan(0.1)
    expect(equalBarsSize(9.7)).toBe(10)
  })

  it('nel testo normale la formula cambia di poco a ogni ingrandimento comune', () => {
    const before = 16 * 1.21
    for (const ratio of [1, 1.25, 1.5, 1.75, 2]) {
      const size = mathSize(16, ratio)
      // Grandezza intera in pixel dello schermo, al massimo un decimo più grande o più piccola di prima.
      expect(Number.isInteger(Math.round(size * ratio * 1e9) / 1e9)).toBe(true)
      expect(Math.abs(size - before) / before).toBeLessThan(0.1)
    }
    expect(mathSize(16, 1)).toBe(20)
    expect(mathSize(16, 1.5)).toBeCloseTo(31 / 1.5, 9)
  })

  it('la grandezza delle formule non è più nel CSS', () => {
    expect(css).not.toContain('--math-step')
  })
})
