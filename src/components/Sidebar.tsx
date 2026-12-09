import { useMemo, useState } from 'react'
import { askConfirmation } from '../backend'
import { blockLabel } from '../model'
import { allTags } from '../operations'
import { useStore } from '../store'
import { THEMES, type Theme } from '../theme'
import { Search } from './Search'

export function Sidebar() {
  const blocks = useStore((s) => s.blocks)
  const currentId = useStore((s) => s.currentId)
  const location = useStore((s) => s.location)
  const exportLocation = useStore((s) => s.exportLocation)
  const view = useStore((s) => s.view)
  const currentTag = useStore((s) => s.currentTag)
  const theme = useStore((s) => s.theme)
  const store = useStore.getState()
  const [newTitle, setNewTitle] = useState('')

  const all = useMemo(
    () => Object.values(blocks).sort((a, b) => blockLabel(a).localeCompare(blockLabel(b))),
    [blocks],
  )
  const pinned = all.filter((b) => b.pinned)
  const tags = useMemo(() => allTags({ blocks, links: {}, kinds: [] }), [blocks])

  const item = (b: (typeof all)[number]) => (
    <li key={b.id}>
      <button
        type="button"
        className={view === 'page' && b.id === currentId ? 'nav-item nav-item--active' : 'nav-item'}
        onClick={() => store.show(b.id)}
      >
        {b.icon && <span className="nav-item__icon">{b.icon}</span>}
        {blockLabel(b)}
        {b.condition && <span className="sidebar__count"> · dinamica</span>}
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
      <button
        type="button"
        className="nav-item"
        title="Ogni file diventa una pagina e ogni sezione un blocco della pagina"
        onClick={() => store.importMarkdown()}
      >
        Importa da Markdown…
      </button>

      {tags.length > 0 && (
        <>
          <h2>Tag</h2>
          <ul className="sidebar__tags">
            {tags.map(([t, n]) => (
              <li key={t}>
                <button
                  type="button"
                  className={view === 'tag' && currentTag === t ? 'nav-item nav-item--active' : 'nav-item'}
                  onClick={() => store.showTag(t)}
                >
                  #{t} <span className="sidebar__count">{n}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <details className="sidebar__all">
        <summary>Tutti i blocchi ({all.length})</summary>
        <ul>{all.map(item)}</ul>
      </details>

      <footer className="sidebar__footer">
        <label className="sidebar__theme">
          Tema
          <select value={theme} onChange={(e) => store.setTheme(e.target.value as Theme)}>
            {THEMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <details className="sidebar__data">
          <summary>Dati</summary>
          <p className="sidebar__location" title={location}>
            Note salvate in: {location}
          </p>
          {exportLocation && (
            <p className="sidebar__location" title={exportLocation}>
              Copia in Markdown e JSON in: {exportLocation}
            </p>
          )}
          <button
            type="button"
            className="sidebar__reset danger"
            onClick={async () => {
              const message = 'Le note attuali andranno perse e non si potrà annullare.'
              if (await askConfirmation('Cancellare tutte le note e rimettere i dati di esempio?', message, 'Cancella tutto'))
                store.resetDemo()
            }}
          >
            Ripristina i dati di esempio
          </button>
        </details>
      </footer>
    </nav>
  )
}
