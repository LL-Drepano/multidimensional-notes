import { PageView } from './components/PageView'
import { Sidebar } from './components/Sidebar'
import { useStore } from './store'

export default function App() {
  const currentId = useStore((s) => s.currentId)
  return (
    <div className="layout">
      <Sidebar />
      {currentId ? (
        <PageView key={currentId} id={currentId} />
      ) : (
        <main className="page">
          <p className="empty">Scegli una pagina nella barra laterale.</p>
        </main>
      )}
    </div>
  )
}
