import { getBundleType } from '@tauri-apps/api/app'
import { openUrl } from '@tauri-apps/plugin-opener'
import { check, type Update } from '@tauri-apps/plugin-updater'
import { useEffect, useState } from 'react'

/** Pagina dell'ultima release su GitHub, da cui si scarica la versione nuova. */
const RELEASES_PAGE = 'https://github.com/LL-Drepano/multidimensional-notes/releases/latest'

type State =
  | { kind: 'available'; update: Update; compiled: boolean }
  | { kind: 'downloading'; update: Update; percent: number | null }
  | { kind: 'installed'; update: Update }
  | { kind: 'failed'; message: string }

/**
 * Aggiornamento automatico (14 dicembre 2026): all'avvio l'app chiede al plugin
 * degli aggiornamenti di Tauri se l'ultima release di GitHub ha una versione più
 * nuova (file `latest.json`). Se c'è, un messaggio in fondo alla finestra offre
 * «Install» e «Later»; «Install» scarica il programma di installazione, il
 * plugin ne controlla la firma con la chiave pubblica della configurazione e
 * lo esegue. Su Windows l'app si chiude durante l'installazione. Il controllo
 * si fa solo nell'app compilata per l'uso, non con `npm run desktop`; se non
 * riesce (niente rete, nessuna release, plugin non configurato) non si mostra
 * niente.
 *
 * Una copia compilata da chi la usa, senza programma di installazione (per
 * esempio `target/release/multidimensional-notes`), non ha un tipo di
 * pacchetto (`getBundleType` dà null): «Install» non la aggiornerebbe (su
 * Linux metterebbe l'AppImage al posto del programma compilato, su Windows
 * installerebbe una seconda copia), quindi il messaggio ha «Download page»,
 * che apre la pagina della release su GitHub (19 dicembre 2026, dopo la
 * segnalazione di un utente di Linux che compila l'app da sé).
 */
export function UpdateNotice() {
  const [state, setState] = useState<State | null>(null)

  useEffect(() => {
    if (!import.meta.env.PROD) return
    let cancelled = false
    Promise.all([check(), getBundleType().catch(() => null)])
      .then(([update, bundle]) => {
        if (update && !cancelled) setState({ kind: 'available', update, compiled: !bundle })
      })
      .catch((e: unknown) => console.warn('update check failed:', e))
    return () => {
      cancelled = true
    }
  }, [])

  if (!state) return null

  const install = async (update: Update) => {
    let total = 0
    let received = 0
    setState({ kind: 'downloading', update, percent: null })
    try {
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') total = event.data.contentLength ?? 0
        else if (event.event === 'Progress') {
          received += event.data.chunkLength
          if (total > 0) setState({ kind: 'downloading', update, percent: Math.min(100, Math.round((received * 100) / total)) })
        }
      })
      // Su Windows l'app si chiude prima di arrivare qui; sugli altri sistemi la versione nuova parte alla prossima apertura.
      setState({ kind: 'installed', update })
    } catch (e) {
      setState({ kind: 'failed', message: String(e) })
    }
  }

  const close = (
    <button type="button" className="toast__close" aria-label="Close the message" onClick={() => setState(null)}>
      ×
    </button>
  )

  return (
    <div className="toast update-notice" role="status">
      {state.kind === 'available' && (
        <>
          <span>
            Version {state.update.version} is available (you have {state.update.currentVersion}).
          </span>
          {state.compiled ? (
            <button
              type="button"
              className="toast__undo"
              title="This copy was compiled from the source code: open the page of the new version on GitHub"
              onClick={() => void openUrl(RELEASES_PAGE).catch((e: unknown) => setState({ kind: 'failed', message: String(e) }))}
            >
              Download page
            </button>
          ) : (
            <button
              type="button"
              className="toast__undo"
              title="Download and install the new version: the app closes during the installation"
              onClick={() => void install(state.update)}
            >
              Install
            </button>
          )}
          <button type="button" className="update-notice__later" onClick={() => setState(null)}>
            Later
          </button>
        </>
      )}
      {state.kind === 'downloading' && (
        <span>
          Downloading version {state.update.version}
          {state.percent === null ? '…' : `… ${state.percent}%`}
        </span>
      )}
      {state.kind === 'installed' && (
        <>
          <span>Version {state.update.version} is installed: it starts the next time you open the app.</span>
          {close}
        </>
      )}
      {state.kind === 'failed' && (
        <>
          <span>The update failed: {state.message}</span>
          {close}
        </>
      )}
    </div>
  )
}
