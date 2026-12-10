import { describe, expect, it } from 'vitest'
import { answerConfirmation, askConfirmation, useConfirm } from './confirm'

describe('finestra di conferma', () => {
  it('mostra la domanda e restituisce la risposta', async () => {
    const answer = askConfirmation('Delete the block?', 'Testo', 'Delete')
    expect(useConfirm.getState().request).toEqual({ title: 'Delete the block?', message: 'Testo', okLabel: 'Delete' })
    answerConfirmation(true)
    expect(await answer).toBe(true)
    expect(useConfirm.getState().request).toBeNull()
  })

  it('«Cancel» risponde no', async () => {
    const answer = askConfirmation('Delete the block?', 'Testo', 'Delete')
    answerConfirmation(false)
    expect(await answer).toBe(false)
  })

  it('una domanda nuova risponde no a quella ancora aperta', async () => {
    const first = askConfirmation('Prima?', '', 'Ok')
    const second = askConfirmation('Seconda?', '', 'Ok')
    expect(await first).toBe(false)
    expect(useConfirm.getState().request?.title).toBe('Seconda?')
    answerConfirmation(true)
    expect(await second).toBe(true)
  })
})
