import { isTauri } from '@tauri-apps/api/core'
import { useEffect, useLayoutEffect } from 'react'
import { GraphView } from './components/GraphView'
import { PageView } from './components/PageView'
import { Sidebar } from './components/Sidebar'
import { TagView } from './components/TagView'
import { UndoToast } from './components/UndoToast'
import { useStore } from './store'
import { ESCAPE_MENUS, escapeAction } from './escapeKey'
import { isUndoDeletionKey } from './undoKey'

export default function App() {
  // L'interfaccia usa i comandi dell'app desktop: in un browser normale non può leggere le note.
  if (!isTauri()) {
    return (
      <p className="loading">
        Questa interfaccia funziona solo dentro l'app desktop. Per avviarla durante lo sviluppo: npm run desktop.
      </p>
    )
  }
  return <NotesApp />
}

function NotesApp() {
  const currentId = useStore((s) => s.currentId)
  const loaded = useStore((s) => s.loaded)
  const error = useStore((s) => s.error)
  const notice = useStore((s) => s.notice)
  const view = useStore((s) => s.view)

  useEffect(() => {
    void useStore.getState().init()
  }, [])

  // Ctrl+Z fuori dagli editor e dalle caselle di testo annulla l'ultima eliminazione.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isUndoDeletionKey(e) || useStore.getState().undoStack.length === 0) return
      e.preventDefault()
      useStore.getState().undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Esc nel testo fa uscire il cursore dal testo; fuori dal testo torna alla schermata precedente.
  // Se Esc chiude un menu, non fa altro: i menu aperti si guardano prima che il tasto arrivi agli editor, che li chiudono.
  useEffect(() => {
    let menuOpen = false
    const before = () => {
      menuOpen = !!document.querySelector(ESCAPE_MENUS)
    }
    const onKey = (e: KeyboardEvent) => {
      const action = escapeAction(e, menuOpen)
      if (action === 'blur') (document.activeElement as HTMLElement | null)?.blur()
      else if (action === 'back' && useStore.getState().history.length > 0) {
        e.preventDefault()
        useStore.getState().back()
      }
    }
    window.addEventListener('keydown', before, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', before, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  // Il grafo e la vista di un tag si mostrano dall'inizio, o dove li si era lasciati tornando indietro con Esc.
  const openCount = useStore((s) => s.openCount)
  useLayoutEffect(() => {
    if (useStore.getState().view !== 'page') window.scrollTo(0, useStore.getState().restoreScroll ?? 0)
  }, [openCount])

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
      <UndoToast />
    </div>
  )
}
