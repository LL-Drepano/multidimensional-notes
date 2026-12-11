import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { useEffect, useLayoutEffect, useRef } from 'react'

/** Voce del menu: il testo, la spiegazione che compare passandoci sopra e l'azione. */
export interface MenuItem {
  label: string
  title?: string
  run: () => void
}

/**
 * Menu aperto con il clic destro nel punto (`x`, `y`) della finestra, con lo
 * stesso aspetto del menu dei blocchi (`BlockMenu`). Va sotto il puntatore, o
 * sopra se sotto non c'è spazio; si chiude con un clic fuori, con Esc, quando
 * la pagina scorre o dopo una scelta.
 */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const element = menu.current
    if (!element) return
    const point = {
      getBoundingClientRect: () => ({ x, y, left: x, top: y, right: x, bottom: y, width: 0, height: 0 }),
    }
    void computePosition(point, element, {
      placement: 'bottom-start',
      strategy: 'fixed',
      middleware: [offset(2), flip(), shift({ padding: 8 })],
    }).then(({ x: left, y: top }) => Object.assign(element.style, { left: `${left}px`, top: `${top}px` }))
  }, [x, y])

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      if (!menu.current?.contains(e.target as Node)) onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', key)
    window.addEventListener('scroll', onClose, true)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', onClose, true)
    }
  }, [onClose])

  return (
    <div ref={menu} className="turn-into block-menu" role="menu" onContextMenu={(e) => e.preventDefault()}>
      {items.map((item) => (
        <button
          key={item.label}
          type="button"
          role="menuitem"
          title={item.title}
          className="slash-menu__item"
          onClick={() => {
            onClose()
            item.run()
          }}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
