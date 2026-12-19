import { useMemo, useState } from 'react'
import { blockLabel } from '../model'
import { useStore } from '../store'
import { THEMES, type Theme } from '../theme'
import { BlockIcon } from './BlockIcon'
import { Search } from './Search'
import { SettingsDialog } from './SettingsDialog'

export function Sidebar() {
  const blocks = useStore((s) => s.blocks)
  const currentId = useStore((s) => s.currentId)
  const view = useStore((s) => s.view)
  const theme = useStore((s) => s.theme)
  const store = useStore.getState()
  const [newTitle, setNewTitle] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)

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
        {b.icon && <BlockIcon icon={b.icon} className="nav-item__icon" />}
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
        <button type="button" className="nav-item sidebar__settings" onClick={() => setSettingsOpen(true)}>
          ⚙ Settings
        </button>
      </footer>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </nav>
  )
}
