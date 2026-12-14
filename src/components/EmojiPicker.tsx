import { useEffect, useRef, useState } from 'react'
import { randomEmoji, searchEmojis } from '../emoji'

interface Props {
  onPick: (emoji: string) => void
  /** «Image…»: sceglie un'immagine del disco al posto dell'emoji. */
  onImage?: () => void
  onRemove?: () => void
  onClose: () => void
}

/**
 * Scelta di un'emoji, per l'icona di una pagina (passo 4.7): ricerca per nome
 * inglese, griglia dei risultati, «Random», «Image…» (se c'è `onImage`) e
 * «Remove», come in Notion.
 */
export function EmojiPicker({ onPick, onImage, onRemove, onClose }: Props) {
  const [query, setQuery] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const results = searchEmojis(query, 160)

  // Un clic fuori dal riquadro o Esc lo chiudono.
  useEffect(() => {
    const outside = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) onClose()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // Esc chiude solo il riquadro: non deve anche tornare alla pagina precedente.
      e.preventDefault()
      onClose()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [onClose])

  return (
    <div ref={box} className="emoji-picker" role="dialog" aria-label="Choose an emoji">
      <div className="emoji-picker__bar">
        <input
          autoFocus
          className="emoji-picker__search"
          value={query}
          placeholder="Search by name, for example fire"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && results[0]) onPick(results[0].emoji)
          }}
        />
        <button type="button" className="emoji-picker__action" onClick={() => onPick(randomEmoji())}>
          Random
        </button>
        {onImage && (
          <button type="button" className="emoji-picker__action" onClick={onImage}>
            Image…
          </button>
        )}
        {onRemove && (
          <button type="button" className="emoji-picker__action" onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
      <div className="emoji-picker__grid">
        {results.map((e) => (
          <button key={e.emoji + e.name} type="button" className="emoji-picker__emoji" title={e.name} onClick={() => onPick(e.emoji)}>
            {e.emoji}
          </button>
        ))}
        {!results.length && <p className="emoji-picker__empty">No emoji with this name.</p>}
      </div>
    </div>
  )
}
