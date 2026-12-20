import { isTauri } from '@tauri-apps/api/core'
import { useEffect, useLayoutEffect } from 'react'
import { GraphView } from './components/GraphView'
import { PageView } from './components/PageView'
import { Sidebar } from './components/Sidebar'
import { ConfirmDialog } from './components/ConfirmDialog'
import { useConfirm } from './confirm'
import { UndoToast } from './components/UndoToast'
import { UpdateNotice } from './components/UpdateNotice'
import { useStore } from './store'
import { ESCAPE_MENUS, escapeAction } from './escapeKey'
import { listenFileDrops } from './fileDrop'
import { clearSelectionAcrossTexts, listenPageSelection } from './pageSelection'
import { isUndoDeletionKey } from './undoKey'

export default function App() {
  // L'interfaccia usa i comandi dell'app desktop: in un browser normale non può leggere le note.
  if (!isTauri()) {
    return (
      <p className="loading">
        This interface only works inside the desktop app. To start it during development: npm run desktop.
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

  // Immagini trascinate da Esplora file: le riceve la finestra di Tauri, non la pagina (src/fileDrop.ts).
  useEffect(() => {
    const stop = listenFileDrops()
    return () => void stop.then((unlisten) => unlisten())
  }, [])

  // Ctrl+A fuori dai testi seleziona la pagina aperta, e la sua copia passa testo per testo (src/pageSelection.ts).
  useEffect(() => listenPageSelection(), [])

  // Ctrl+Z fuori dagli editor e dalle caselle di testo annulla l'ultima eliminazione.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isUndoDeletionKey(e) || useStore.getState().undoStack.length === 0) return
      // Con la finestra di conferma aperta, Ctrl+Z non annulla nulla.
      if (useConfirm.getState().request) return
      e.preventDefault()
      useStore.getState().undo()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Esc nel testo fa uscire il cursore dal testo; fuori dal testo toglie la selezione della pagina, se c'è, o torna
  // alla schermata precedente.
  // Se Esc chiude un menu, non fa altro: i menu aperti si guardano prima che il tasto arrivi agli editor, che li chiudono.
  useEffect(() => {
    let menuOpen = false
    const before = () => {
      menuOpen = !!document.querySelector(ESCAPE_MENUS)
    }
    const onKey = (e: KeyboardEvent) => {
      const action = escapeAction(e, menuOpen)
      if (action === 'blur') (document.activeElement as HTMLElement | null)?.blur()
      // Con la pagina selezionata (per esempio con Ctrl+A), Esc toglie prima la selezione.
      else if (action === 'back' && clearSelectionAcrossTexts()) e.preventDefault()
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

  // Il grafo si mostra dall'inizio, o dove lo si era lasciato tornando indietro con Esc.
  const openCount = useStore((s) => s.openCount)
  useLayoutEffect(() => {
    if (useStore.getState().view !== 'page') window.scrollTo(0, useStore.getState().restoreScroll ?? 0)
  }, [openCount])

  if (!loaded) return <p className="loading">Loading…</p>

  return (
    <div className="layout">
      <Sidebar />
      <div>
        {error && (
          <div className="error" role="alert">
            <span>Error: {error}</span>
            <button type="button" onClick={() => useStore.getState().dismissError()}>
              Close
            </button>
          </div>
        )}
        {notice && (
          <div className="notice" role="status">
            <span>{notice}</span>
            <button type="button" onClick={() => useStore.getState().dismissNotice()}>
              Close
            </button>
          </div>
        )}
        {view === 'graph' ? (
          <GraphView />
        ) : currentId ? (
          <PageView key={currentId} id={currentId} />
        ) : (
          <main className="page">
            <p className="empty">Choose a page in the sidebar.</p>
          </main>
        )}
      </div>
      <UndoToast />
      <UpdateNotice />
      <ConfirmDialog />
    </div>
  )
}
