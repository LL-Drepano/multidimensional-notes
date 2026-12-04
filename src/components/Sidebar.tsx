import { useMemo, useState } from 'react'
import { blockLabel } from '../model'
import { useStore } from '../store'
import { Search } from './Search'

export function Sidebar() {
  const blocks = useStore((s) => s.blocks)
  const currentId = useStore((s) => s.currentId)
  const location = useStore((s) => s.location)
  const exportLocation = useStore((s) => s.exportLocation)
  const view = useStore((s) => s.view)
  const store = useStore.getState()
  const [newTitle, setNewTitle] = useState('')

  const all = useMemo(
    () => Object.values(blocks).sort((a, b) => blockLabel(a).localeCompare(blockLabel(b))),
    [blocks],
  )
  const pinned = all.filter((b) => b.pinned)

  const item = (b: (typeof all)[number]) => (
    <li key={b.id}>
      <button
        type="button"
        className={view === 'page' && b.id === currentId ? 'nav-item nav-item--active' : 'nav-item'}
        onClick={() => store.open(b.id)}
      >
        {blockLabel(b)}
      </button>
    </li>
  )

  return (
    <nav className="sidebar">
      <h1 className="sidebar__brand">Multidimensional Notes</h1>

      <Search />

      <button
        type="button"
        className={view === 'graph' ? 'nav-item nav-item--active' : 'nav-item'}
        onClick={() => store.showGraph()}
      >
        Grafo di tutti i blocchi
      </button>

      <h2>Fissati</h2>
      <ul>{pinned.length ? pinned.map(item) : <li className="empty">Nessun blocco fissato.</li>}</ul>

      <form
        className="sidebar__new"
        onSubmit={(e) => {
          e.preventDefault()
          if (!newTitle.trim()) return
          store.createPage(newTitle.trim())
          setNewTitle('')
        }}
      >
        <input value={newTitle} placeholder="Nuova pagina…" onChange={(e) => setNewTitle(e.target.value)} />
        <button type="submit">Crea</button>
      </form>

      <details className="sidebar__all">
        <summary>Tutti i blocchi ({all.length})</summary>
        <ul>{all.map(item)}</ul>
      </details>

      <button
        type="button"
        className="sidebar__reset"
        onClick={() => {
          if (confirm('Ripristinare i dati di esempio? Le modifiche fatte andranno perse.')) store.resetDemo()
        }}
      >
        Ripristina i dati di esempio
      </button>
      <p className="sidebar__location" title={location}>
        Dati salvati in: {location}
      </p>
      {exportLocation && (
        <p className="sidebar__location" title={exportLocation}>
          Copia in Markdown e JSON in: {exportLocation}
        </p>
      )}
    </nav>
  )
}
