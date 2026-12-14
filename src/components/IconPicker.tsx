import { backend } from '../backend'
import type { Block } from '../model'
import { useStore } from '../store'
import { EmojiPicker } from './EmojiPicker'

/**
 * Scelta dell'icona di un blocco: un'emoji oppure, con «Image…», un'immagine
 * del disco, che si copia nella cartella dei file. Si apre dalla testata della
 * pagina e, dal 14 dicembre 2026, con un clic sull'icona davanti al titolo del
 * blocco nelle altre pagine.
 */
export function IconPicker({ block, onClose }: { block: Block; onClose: () => void }) {
  const store = useStore.getState()

  const image = async () => {
    onClose()
    try {
      const src = await backend.pickImage()
      if (src) store.setIcon(block.id, src)
    } catch (e) {
      useStore.setState({ error: `icon not saved: ${String(e)}` })
    }
  }

  return (
    <EmojiPicker
      onPick={(emoji) => {
        store.setIcon(block.id, emoji)
        onClose()
      }}
      onImage={() => void image()}
      onRemove={
        block.icon
          ? () => {
              store.setIcon(block.id, '')
              onClose()
            }
          : undefined
      }
      onClose={onClose}
    />
  )
}
