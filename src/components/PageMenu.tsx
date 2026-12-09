import { useEffect, useRef, useState } from 'react'
import { askConfirmation } from '../backend'
import { EMPTY_RULE, type Block } from '../model'
import { useStore } from '../store'
import { FONTS } from '../theme'

/** Menu «⋯» di una pagina: barra laterale, carattere della pagina e pagina dinamica. */
export function PageMenu({ page }: { page: Block }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const store = useStore.getState()

  // Un clic fuori dal menu lo chiude.
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  return (
    <div className="menu" ref={box}>
      <button type="button" className="icon-button" title="Opzioni della pagina" aria-expanded={open} onClick={() => setOpen(!open)}>
        ⋯
      </button>
      {open && (
        <div className="menu__panel" role="menu">
          <p className="menu__label">Carattere</p>
          <div className="menu__fonts">
            {FONTS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`menu__font font-${f.value || 'default'}${page.font === f.value ? ' menu__font--active' : ''}`}
                onClick={() => store.setFont(page.id, f.value)}
              >
                <span className="menu__font-sample">Ag</span>
                {f.label}
              </button>
            ))}
          </div>
          <label className="menu__item">
            <input type="checkbox" checked={page.pinned} onChange={(e) => store.setPinned(page.id, e.target.checked)} />
            Fissata nella barra laterale
          </label>
          {page.condition ? (
            <button
              type="button"
              className="menu__item"
              title="Togli la condizione: la pagina mostrerà solo i blocchi collegati a mano"
              onClick={async () => {
                setOpen(false)
                const message =
                  'La condizione andrà persa; i blocchi collegati a mano restano. Potrai annullare con Ctrl+Z.'
                if (await askConfirmation('Rendere normale la pagina?', message, 'Rendi normale'))
                  store.setCondition(page.id, null)
              }}
            >
              Rendi normale
            </button>
          ) : (
            <button
              type="button"
              className="menu__item"
              title="Mostra i blocchi che soddisfano una condizione, invece dei blocchi collegati a mano"
              onClick={() => {
                store.setCondition(page.id, { mode: 'all', rules: [EMPTY_RULE] })
                setOpen(false)
              }}
            >
              Rendi dinamica
            </button>
          )}
        </div>
      )}
    </div>
  )
}
