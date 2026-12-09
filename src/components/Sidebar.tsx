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
        {b.condition && <span className="sidebar__count"> · dynamic</span>}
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
        Graph of all blocks
      </button>

      <h2>Pinned</h2>
      <ul>{pinned.length ? pinned.map(item) : <li className="empty">No pinned blocks.</li>}</ul>

      <form
        className="sidebar__new"
        onSubmit={(e) => {
          e.preventDefault()
          if (!newTitle.trim()) return
          store.createPage(newTitle.trim())
          setNewTitle('')
        }}
      >
        <input value={newTitle} placeholder="New page…" onChange={(e) => setNewTitle(e.target.value)} />
        <button type="submit">Create</button>
      </form>
      <button
        type="button"
        className="nav-item"
        title="Each file becomes a page and each section a block of the page"
        onClick={() => store.importMarkdown()}
      >
        Import from Markdown…
      </button>

      {tags.length > 0 && (
        <>
          <h2>Tags</h2>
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
        <summary>All blocks ({all.length})</summary>
        <ul>{all.map(item)}</ul>
      </details>

      <footer className="sidebar__footer">
        <label className="sidebar__theme">
          Theme
          <select value={theme} onChange={(e) => store.setTheme(e.target.value as Theme)}>
            {THEMES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <details className="sidebar__data">
          <summary>Data</summary>
          <p className="sidebar__location" title={location}>
            Notes saved in: {location}
          </p>
          {exportLocation && (
            <p className="sidebar__location" title={exportLocation}>
              Markdown and JSON copy in: {exportLocation}
            </p>
          )}
          <button
            type="button"
            className="sidebar__reset danger"
            onClick={async () => {
              const message = 'The current notes will be lost, and this cannot be undone.'
              if (await askConfirmation('Delete all notes and restore the sample data?', message, 'Delete everything'))
                store.resetDemo()
            }}
          >
            Restore the sample data
          </button>
        </details>
      </footer>
    </nav>
  )
}
