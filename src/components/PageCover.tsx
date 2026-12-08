import { useEffect, useRef, useState } from 'react'
import { backend } from '../backend'
import { coverStyle, GRADIENTS } from '../covers'
import type { Block } from '../model'
import { useStore } from '../store'

/**
 * Copertina della pagina (passo 4.7), come in Notion: un'immagine o una
 * sfumatura in cima alla pagina, con «Cambia copertina» e «Rimuovi» al
 * passaggio del mouse.
 */
export function PageCover({ page }: { page: Block }) {
  const [menu, setMenu] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const store = useStore.getState()
  const { className, style } = coverStyle(page.cover)

  useEffect(() => {
    if (!menu) return
    const outside = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  }, [menu])

  const upload = async () => {
    setMenu(false)
    try {
      const src = await backend.pickImage()
      if (src) store.setCover(page.id, src)
    } catch (e) {
      useStore.setState({ error: `copertina non salvata: ${String(e)}` })
    }
  }

  return (
    <div className={className} style={style}>
      <div ref={box} className="cover__actions">
        <button type="button" className="cover__button" onClick={() => setMenu(!menu)}>
          Cambia copertina
        </button>
        <button type="button" className="cover__button" onClick={() => store.setCover(page.id, '')}>
          Rimuovi
        </button>
        {menu && (
          <div className="cover__menu">
            <p className="cover__label">Sfumature</p>
            <div className="cover__swatches">
              {Array.from({ length: GRADIENTS }, (_, i) => `gradient:${i + 1}`).map((g) => (
                <button
                  key={g}
                  type="button"
                  aria-label={`Sfumatura ${g.slice(9)}`}
                  className={`cover__swatch cover--${g.replace(':', '-')}`}
                  onClick={() => {
                    store.setCover(page.id, g)
                    setMenu(false)
                  }}
                />
              ))}
            </div>
            <button type="button" className="cover__upload" onClick={() => void upload()}>
              Scegli un'immagine…
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
