import { describe, expect, it } from 'vitest'
import { grownHeight, trimmedHeight } from './pageSpacer'

// Finestra alta 800 pixel; pagina alta 3000 pixel, quindi scorsa fino in fondo a 2200.

describe('spazio vuoto in fondo alla pagina', () => {
  it('si allunga quanto manca perché la finestra possa scorrere fino al punto voluto', () => {
    // Un blocco compresso ha accorciato la pagina di 500 pixel: la finestra deve poter tornare a 2200.
    expect(grownHeight(0, 2200, 800, 2500)).toBe(500)
    expect(grownHeight(120, 2200, 800, 2500)).toBe(620)
    expect(grownHeight(0, 2200, 800, 2499.4)).toBe(501)
  })

  it('non cambia se la pagina è già abbastanza alta', () => {
    expect(grownHeight(0, 1000, 800, 3000)).toBe(0)
    expect(grownHeight(300, 2200, 800, 3000)).toBe(300)
  })

  it("si accorcia quando l'utente risale, e resta solo la parte che la finestra mostra", () => {
    // Contenuto alto 2500 pixel più 500 di spazio; la finestra risale da 2200 a 2000.
    expect(trimmedHeight(500, 2000, 800, 3000)).toBe(300)
    expect(trimmedHeight(500, 1500, 800, 3000)).toBe(0)
  })

  it('non cambia finché la finestra lo mostra tutto, nemmeno per differenze sotto un pixel', () => {
    expect(trimmedHeight(500, 2200, 800, 3000)).toBe(500)
    expect(trimmedHeight(500, 2199.4, 800, 3000)).toBe(500)
  })

  it('sparisce quando il contenuto torna ad allungarsi', () => {
    // Il blocco si riapre: il contenuto torna alto 3000 pixel e lo spazio non serve più.
    expect(trimmedHeight(500, 2200, 800, 3500)).toBe(0)
  })
})
