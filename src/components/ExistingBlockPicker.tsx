import { useMemo, useRef, useState } from 'react'
import { blockLabel, type Block, type Id } from '../model'
import { bestMatches } from '../operations'
import { useStore } from '../store'
import { BlockIcon } from './BlockIcon'

/** Quanti blocchi propone al massimo la ricerca (richiesta dell'utente del 10 dicembre 2026). */
const MAX_RESULTS = 5

/** Altezza, in pixel, che serve sotto la casella per i blocchi proposti; se manca, l'elenco si apre sopra. */
const RESULTS_HEIGHT = 260

/**
 * «Add an existing block»: una casella di ricerca che, dalla prima lettera
 * scritta, propone al massimo MAX_RESULTS blocchi fra `candidates`, dal più
 * pertinente (`bestMatches`). Un clic o Invio collega il blocco alla pagina;
 * le frecce cambiano il blocco scelto. In fondo alla finestra l'elenco si
 * apre sopra la casella.
 */
export function ExistingBlockPicker({ topicId, candidates }: { topicId: Id; candidates: Block[] }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(false)
  const [above, setAbove] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const results = useMemo(() => bestMatches(candidates, query, MAX_RESULTS), [candidates, query])
  const open = focused && query.trim() !== ''

  const pick = (block: Block) => {
    useStore.getState().link(block.id, topicId)
    setQuery('')
    setActive(0)
  }

  return (
    <div ref={box} className="existing">
      <input
        className="existing__input"
        value={query}
        placeholder="+ Add an existing block…"
        aria-label="Add an existing block"
        aria-expanded={open}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          const r = box.current?.getBoundingClientRect()
          setAbove(!!r && r.bottom + RESULTS_HEIGHT > window.innerHeight && r.top > RESULTS_HEIGHT)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && results.length > 0) {
            e.preventDefault()
            setActive((active + 1) % results.length)
          } else if (e.key === 'ArrowUp' && results.length > 0) {
            e.preventDefault()
            setActive((active - 1 + results.length) % results.length)
          } else if (e.key === 'Enter' && results[active]) {
            e.preventDefault()
            pick(results[active])
          } else if (e.key === 'Escape') {
            setQuery('')
          }
        }}
      />
      {open && (
        <ul className={above ? 'existing__results existing__results--above' : 'existing__results'} role="listbox">
          {results.length === 0 && <li className="existing__none">No blocks with this name</li>}
          {results.map((b, i) => (
            <li key={b.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                className={i === active ? 'existing__result existing__result--active' : 'existing__result'}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(b)}
              >
                {b.icon && <BlockIcon icon={b.icon} className="existing__icon" />}
                {blockLabel(b)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
