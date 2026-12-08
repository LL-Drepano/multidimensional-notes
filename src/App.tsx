import { useEffect } from 'react'
import { GraphView } from './components/GraphView'
import { PageView } from './components/PageView'
import { Sidebar } from './components/Sidebar'
import { TagView } from './components/TagView'
import { useStore } from './store'

export default function App() {
  const currentId = useStore((s) => s.currentId)
  const loaded = useStore((s) => s.loaded)
  const error = useStore((s) => s.error)
  const notice = useStore((s) => s.notice)
  const view = useStore((s) => s.view)

  useEffect(() => {
    void useStore.getState().init()
  }, [])

  if (!loaded) return <p className="loading">Caricamento…</p>

  return (
    <div className="layout">
      <Sidebar />
      <div>
        {error && (
          <div className="error" role="alert">
            <span>Errore: {error}</span>
            <button type="button" onClick={() => useStore.getState().dismissError()}>
              Chiudi
            </button>
          </div>
        )}
        {notice && (
          <div className="notice" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => useStore.getState().dismissNotice()}>
              Chiudi
            </button>
          </div>
        )}
        {view === 'graph' ? (
          <GraphView />
        ) : view === 'tag' ? (
          <TagView />
        ) : currentId ? (
          <PageView key={currentId} id={currentId} />
        ) : (
          <main className="page">
            <p className="empty">Scegli una pagina nella barra laterale.</p>
          </main>
        )}
      </div>
    </div>
  )
}
