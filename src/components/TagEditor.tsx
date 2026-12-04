import { useState } from 'react'
import { normalizeTag, type Block } from '../model'
import { useStore } from '../store'

/** Tag di un blocco: un clic su un tag mostra i blocchi che lo hanno, «×» lo toglie. */
export function TagEditor({ block }: { block: Block }) {
  const [draft, setDraft] = useState('')
  const store = useStore.getState()

  const add = () => {
    for (const t of draft.split(',')) if (normalizeTag(t)) store.addTag(block.id, t)
    setDraft('')
  }

  return (
    <div className="tags">
      {block.tags.map((t) => (
        <span key={t} className="tag">
          <button type="button" className="tag__name" title={`Mostra i blocchi con #${t}`} onClick={() => store.showTag(t)}>
            #{t}
          </button>
          <button
            type="button"
            className="tag__remove"
            title={`Togli il tag #${t}`}
            aria-label={`Togli il tag ${t}`}
            onClick={() => store.removeTag(block.id, t)}
          >
            ×
          </button>
        </span>
      ))}
      <input
        className="tags__input"
        value={draft}
        placeholder="+ tag"
        aria-label="Aggiungi un tag"
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add()
          }
        }}
        onBlur={() => draft.trim() && add()}
      />
    </div>
  )
}
