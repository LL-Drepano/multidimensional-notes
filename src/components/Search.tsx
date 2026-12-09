import { useEffect, useState } from 'react'
import { backend } from '../backend'
import { blockLabel, MARK_END, MARK_START, type SearchHit } from '../model'
import { useStore } from '../store'

/** Estratto di testo con le parole trovate evidenziate. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(MARK_START)
  return (
    <span className="search__snippet">
      {parts.map((part, i) => {
        if (i === 0) return <span key={i}>{part}</span>
        const [found, rest = ''] = part.split(MARK_END)
        return (
          <span key={i}>
            <mark>{found}</mark>
            {rest}
          </span>
        )
      })}
    </span>
  )
}

/** Ricerca nei titoli, nei testi principali e nelle prospettive di tutti i blocchi. */
export function Search() {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  // Cambia quando cambiano i dati, così i risultati restano aggiornati.
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)

  useEffect(() => {
    if (!query.trim()) return
    let current = true
    const timer = setTimeout(() => {
      backend
        .search(query)
        .then((h) => current && setHits(h))
        .catch((e) => useStore.setState({ error: String(e) }))
    }, 150)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [query, blocks, links])

  const shown = query.trim() ? hits : null

  return (
    <div className="search">
      <input
        type="search"
        value={query}
        placeholder="Cerca…"
        aria-label="Cerca nelle note"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
      />
      {shown && (
        <ul className="search__results">
          {shown.length === 0 && <li className="empty">Nessun risultato.</li>}
          {shown.map((h) => (
            <li key={h.block.id}>
              <button type="button" className="search__hit" onClick={() => useStore.getState().show(h.block.id)}>
                <span className="search__label">{blockLabel(h.block)}</span>
                <Snippet text={h.snippet} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
