import { useMemo, useRef, useState } from 'react'
import { blockLabel, type Block, type Id } from '../model'
import { bestMatches } from '../operations'
import { useStore } from '../store'
import { BlockIcon } from './BlockIcon'

/** Quanti blocchi propone al massimo la ricerca (richiesta dell'utente del 10 dicembre 2026). */
const MAX_RESULTS = 5

/** Altezza, in pixel, che serve sotto la casella per i blocchi proposti; se manca, l'elenco si apre sopra. */
const RESULTS_HEIGHT = 260

/** Una voce dell'elenco sotto la casella: un blocco trovato o «Create block “…”». */
type Choice = { block: Block } | { create: string }

interface PickerProps {
  candidates: Block[]
  onPick: (block: Block) => void
  placeholder: string
  label: string
  /** Se c'è, in fondo all'elenco compare «Create block “…”» con il testo scritto, quando `canCreate` lo accetta. */
  onCreate?: (title: string) => void
  canCreate?: (title: string) => boolean
  /** Testo da mostrare quando la ricerca non trova nulla; quello predefinito è «No blocks with this name». */
  emptyText?: (title: string) => string
  /** Chiamata dopo una scelta e quando il cursore esce dalla casella. */
  onDone?: () => void
  autoFocus?: boolean
  className?: string
}

/**
 * Casella di ricerca dei blocchi: dalla prima lettera scritta propone al
 * massimo MAX_RESULTS blocchi fra `candidates`, dal più pertinente
 * (`bestMatches`), ed eventualmente «Create block “…”». Un clic o Invio
 * sceglie la voce; le frecce cambiano la voce scelta. In fondo alla finestra
 * l'elenco si apre sopra la casella.
 */
export function BlockPicker({
  candidates,
  onPick,
  placeholder,
  label,
  onCreate,
  canCreate,
  emptyText,
  onDone,
  autoFocus,
  className = 'existing',
}: PickerProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [focused, setFocused] = useState(!!autoFocus)
  const [above, setAbove] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const title = query.trim()
  const choices = useMemo<Choice[]>(() => {
    const found: Choice[] = bestMatches(candidates, query, MAX_RESULTS).map((block) => ({ block }))
    if (onCreate && title && (canCreate?.(title) ?? true)) found.push({ create: title })
    return found
  }, [candidates, query, title, onCreate, canCreate])
  const open = focused && title !== ''

  const choose = (choice: Choice) => {
    if ('block' in choice) onPick(choice.block)
    else onCreate?.(choice.create)
    setQuery('')
    setActive(0)
    onDone?.()
  }

  return (
    <div ref={box} className={className}>
      <input
        className="existing__input"
        value={query}
        placeholder={placeholder}
        aria-label={label}
        aria-expanded={open}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          onDone?.()
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setActive(0)
          const r = box.current?.getBoundingClientRect()
          setAbove(!!r && r.bottom + RESULTS_HEIGHT > window.innerHeight && r.top > RESULTS_HEIGHT)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && choices.length > 0) {
            e.preventDefault()
            setActive((active + 1) % choices.length)
          } else if (e.key === 'ArrowUp' && choices.length > 0) {
            e.preventDefault()
            setActive((active - 1 + choices.length) % choices.length)
          } else if (e.key === 'Enter' && choices[active]) {
            e.preventDefault()
            choose(choices[active])
          } else if (e.key === 'Escape') {
            setQuery('')
          }
        }}
      />
      {open && (
        <ul className={above ? 'existing__results existing__results--above' : 'existing__results'} role="listbox">
          {choices.length === 0 && (
            <li className="existing__none">{emptyText?.(title) ?? 'No blocks with this name'}</li>
          )}
          {choices.map((c, i) => (
            <li key={'block' in c ? c.block.id : 'create'} role="option" aria-selected={i === active}>
              <button
                type="button"
                className={i === active ? 'existing__result existing__result--active' : 'existing__result'}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(c)}
              >
                {'block' in c ? (
                  <>
                    {c.block.icon && <BlockIcon icon={c.block.icon} className="existing__icon" />}
                    {blockLabel(c.block)}
                  </>
                ) : (
                  <span className="existing__create">
                    Create block <strong>“{c.create}”</strong>
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** «Add an existing block» in fondo alla pagina: il blocco scelto si collega alla pagina. */
export function ExistingBlockPicker({ topicId, candidates }: { topicId: Id; candidates: Block[] }) {
  return (
    <BlockPicker
      candidates={candidates}
      onPick={(block) => useStore.getState().link(block.id, topicId)}
      placeholder="+ Add an existing block…"
      label="Add an existing block"
    />
  )
}
