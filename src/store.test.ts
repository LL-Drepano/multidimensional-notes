import { beforeEach, describe, expect, it, vi } from 'vitest'
import { collapseKey } from './collapsed'
import { useStore } from './store'
import { demoData, withBlock, withLink } from './testData'

describe('apertura delle pagine', () => {
  beforeEach(() => {
    // `open` ricorda la posizione della finestra; nei test non c'è una finestra.
    vi.stubGlobal('window', { scrollY: 0 })
    // Hardware contiene il gruppo Drive, che contiene l'HDD (collegato anche a Hardware, come fa la libreria Rust).
    let data = withLink(withBlock(demoData(), { id: 'hardware' }), 'hardware', 'python')
    data = withLink(withBlock(data, { id: 'drive', isGroup: true }), 'drive', 'hardware')
    data = withLink(withLink(withBlock(data, { id: 'hdd' }), 'hdd', 'drive'), 'hdd', 'hardware')
    useStore.setState({ blocks: data.blocks, links: data.links, view: 'page', currentId: 'python', collapsed: [] })
    useStore.getState().setCollapsed([['hardware', 'drive']], true)
  })

  it('un collegamento a un gruppo apre il gruppo come pagina, non la pagina che lo contiene', () => {
    useStore.getState().reveal('hdd', 'drive')
    expect(useStore.getState()).toMatchObject({ currentId: 'drive', focusId: 'hdd' })
    // Il gruppo resta compresso nella pagina che lo contiene.
    expect(useStore.getState().collapsed).toContain(collapseKey('hardware', 'drive'))
  })

  it('un collegamento a una pagina la apre con espansi i gruppi che contengono il blocco', () => {
    useStore.getState().reveal('hdd', 'hardware')
    expect(useStore.getState()).toMatchObject({ currentId: 'hardware', focusId: 'hdd' })
    expect(useStore.getState().collapsed).not.toContain(collapseKey('hardware', 'drive'))
  })
})
