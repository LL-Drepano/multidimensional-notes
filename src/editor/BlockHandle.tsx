import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import type { Editor } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { BLOCK_TYPES } from './blockTypes'

/**
 * Maniglia a sinistra dell'elemento sotto il mouse (paragrafo, titolo,
 * elenco…): trascinandola si sposta l'elemento, con un clic si apre il menu
 * «Trasforma in», come «Turn into» in Notion. Accanto a un'immagine la
 * maniglia non compare: un'immagine non si trasforma in un altro elemento, e
 * il menu non cambiava nulla (segnalazione dell'utente del 13 dicembre 2026);
 * l'immagine ha un menu suo (Image.tsx).
 */
export function BlockHandle({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const position = useRef<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const grip = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  // Il menu va sotto la maniglia, o sopra se sotto non c'è spazio nella finestra.
  useLayoutEffect(() => {
    if (!open || !grip.current || !menu.current) return
    const element = menu.current
    void computePosition(grip.current, element, {
      placement: 'bottom-start',
      strategy: 'fixed',
      middleware: [offset(4), flip(), shift({ padding: 8 })],
    }).then(({ x, y }) => Object.assign(element.style, { left: `${x}px`, top: `${y}px` }))
  }, [open])

  // Mentre il menu è aperto la maniglia resta ferma; un clic fuori lo chiude.
  useEffect(() => {
    if (!open) return
    // Il componente React della maniglia non ha i comandi «lockDragHandle»: legge solo questo segnale.
    editor.commands.setMeta('lockDragHandle', true)
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      if (!editor.isDestroyed) editor.commands.setMeta('lockDragHandle', false)
    }
  }, [open, editor])

  return (
    <DragHandle
      editor={editor}
      className="drag-handle"
      onNodeChange={({ node, pos }) => {
        if (open) return
        position.current = pos
        // Subito, prima che l'estensione mostri la maniglia: con uno stato di React la classe arrivava al disegno
        // successivo, e accanto a un'immagine la maniglia compariva per un attimo (segnalazione del 13 dicembre 2026).
        box.current?.classList.toggle('drag-handle__box--none', node?.type.name === 'image')
      }}
    >
      <div ref={box} className="drag-handle__box">
        <button ref={grip} type="button" className="drag-handle__grip" title="Drag to move; click to turn into another element" onClick={() => setOpen(!open)}>
          ⠿
        </button>
        {open && (
          <div ref={menu} className="turn-into" role="menu">
            <p className="slash-menu__label">Turn into</p>
            {BLOCK_TYPES.filter((t) => t.turnInto).map((t) => (
              <button
                key={t.id}
                type="button"
                className="slash-menu__item"
                onClick={() => {
                  if (position.current !== null) (t.turn ?? t.apply)(editor.chain().focus().setTextSelection(position.current + 1))
                  setOpen(false)
                }}
              >
                <span className="slash-menu__icon">{t.icon}</span>
                {t.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </DragHandle>
  )
}
