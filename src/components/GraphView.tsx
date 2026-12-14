import { useMemo, useState } from 'react'
import { fullGraph, NO_KIND } from '../graph'
import { useStore } from '../store'
import { GraphCanvas } from './GraphCanvas'

/** Vista «Grafo»: tutti i blocchi e tutti i collegamenti, con un filtro per tipo. */
export function GraphView() {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const [hidden, setHidden] = useState<Set<string>>(new Set())

  // Tipi da mostrare nel filtro: quelli dell'elenco più quelli usati e «senza tipo».
  const filterKinds = useMemo(() => {
    const used = new Set(Object.values(links).map((l) => l.kind || NO_KIND))
    return [...new Set([...kinds, ...used])].filter((k) => used.has(k) || kinds.includes(k))
  }, [kinds, links])

  const graph = useMemo(() => fullGraph({ blocks, links, kinds }, hidden), [blocks, links, kinds, hidden])

  const toggle = (kind: string) =>
    setHidden((h) => {
      const next = new Set(h)
      if (next.has(kind)) next.delete(kind)
      else next.add(kind)
      return next
    })

  return (
    <main className="page page--wide">
      <header className="page__header">
        <h1 className="graph-view__title">Graph</h1>
      </header>
      <p className="graph-view__help">
        Pages are the large dots. Click a dot to open its block as a page; the mouse wheel zooms.
      </p>
      <fieldset className="graph-view__filter">
        <legend>Links to show</legend>
        {filterKinds.map((k) => (
          <label key={k}>
            <input type="checkbox" checked={!hidden.has(k)} onChange={() => toggle(k)} /> {k}
          </label>
        ))}
      </fieldset>
      {/* Un clic su un nodo apre il blocco come pagina, non la pagina che lo contiene (richiesta dell'utente del 14 dicembre 2026). */}
      <GraphCanvas graph={graph} onOpen={(id) => useStore.getState().open(id)} className="graph graph--full" />
    </main>
  )
}
