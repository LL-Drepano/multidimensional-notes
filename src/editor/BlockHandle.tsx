import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { DragHandle } from '@tiptap/extension-drag-handle-react'
import type { EditorView } from '@tiptap/pm/view'
import type { Editor } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { BLOCK_TYPES } from './blockTypes'
import { startElementDrag } from './elementDrag'

/**
 * Maniglia a sinistra dell'elemento sotto il mouse (paragrafo, titolo,
 * elenco, immagine…): trascinandola si sposta l'elemento, anche accanto a un
 * altro elemento per fare delle colonne (editor/elementDrag.ts); con un clic
 * si apre il menu «Trasforma in», come «Turn into» in Notion. Un'immagine e
 * delle colonne non si trasformano in un altro elemento: per loro il clic non
 * apre il menu (l'immagine ha un menu suo, Image.tsx). Fino al 19 dicembre
 * 2026 la maniglia non compariva accanto alle immagini (segnalazione
 * dell'utente del 13 dicembre 2026: il menu non cambiava nulla); ora serve a
 * trascinarle.
 *
 * La maniglia compare per gli elementi del testo e per quelli delle colonne
 * (`nested`, con la regola `ELEMENTS`), non per le voci degli elenchi o le
 * celle delle tabelle.
 */
const ELEMENTS = {
  defaultRules: false,
  edgeDetection: 'none' as const,
  rules: [
    {
      id: 'textOrColumnElements',
      evaluate: ({ parent }: { parent: { type: { name: string } } | null }) =>
        parent && (parent.type.name === 'doc' || parent.type.name === 'column') ? 0 : 1000,
    },
  ],
}

/**
 * Sopra un'immagine o una formula su una riga propria (nodi «atomici»)
 * `posAtCoords` dà la posizione dopo il nodo, e l'estensione della maniglia,
 * che cerca il nodo dopo la posizione, mostrava la maniglia dell'elemento
 * seguente, o quella delle colonne intere per un'immagine in una colonna.
 * Qui la posizione sopra questi nodi diventa quella prima del nodo. Per i clic
 * l'editor usa `inside`, che resta uguale.
 */
function pointBeforeBlockAtoms(view: EditorView) {
  const original = view.posAtCoords.bind(view)
  view.posAtCoords = (coords) => {
    const result = original(coords)
    if (!result || result.inside < 0) return result
    const node = view.state.doc.nodeAt(result.inside)
    if (node?.isAtom && node.isBlock && result.pos === result.inside + node.nodeSize) return { ...result, pos: result.inside }
    return result
  }
  return () => {
    view.posAtCoords = original
  }
}

/** Elementi che il menu «Turn into» non trasforma. */
const NOT_TURNABLE = ['image', 'columns']

/** Pixel di cui deve muoversi il puntatore, con il tasto premuto sulla maniglia, perché cominci il trascinamento. */
const DRAG_THRESHOLD = 4

export function BlockHandle({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false)
  const position = useRef<number | null>(null)
  const turnable = useRef(true)
  // Vero subito dopo un trascinamento: il clic che lo chiude non apre il menu.
  const dragged = useRef(false)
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

  useEffect(() => (editor.isDestroyed ? undefined : pointBeforeBlockAtoms(editor.view)), [editor])

  // Pressione sulla maniglia: se il puntatore si muove di almeno DRAG_THRESHOLD pixel comincia il trascinamento.
  const press = (e: ReactPointerEvent) => {
    const from = position.current
    if (e.button !== 0 || from === null || open) return
    // Niente trascinamento HTML (intercettato da Tauri su Windows) e niente selezione del testo.
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
    }
    const move = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < DRAG_THRESHOLD) return
      stop()
      dragged.current = true
      editor.commands.setMeta('lockDragHandle', true)
      startElementDrag(editor.view, from, { x: ev.clientX, y: ev.clientY }, () => {
        if (!editor.isDestroyed) editor.commands.setMeta('lockDragHandle', false)
        // Il clic arriva subito dopo il rilascio, se arriva: dopo, la maniglia torna a rispondere ai clic.
        setTimeout(() => (dragged.current = false), 0)
      })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
  }

  return (
    <DragHandle
      editor={editor}
      className="drag-handle"
      nested={ELEMENTS}
      onNodeChange={({ node, pos }) => {
        if (open) return
        position.current = pos
        turnable.current = !NOT_TURNABLE.includes(node?.type.name ?? '')
        // Dalla seconda colonna la maniglia sta nello spazio fra due colonne: lo spazio vuoto a destra è più stretto. Nella
        // prima colonna sta dove sta per gli altri elementi, fuori dallo sfondo grigio del blocco.
        const $pos = pos >= 0 && pos <= editor.state.doc.content.size ? editor.state.doc.resolve(pos) : null
        const betweenColumns = !!$pos && $pos.parent.type.name === 'column' && $pos.index($pos.depth - 1) > 0
        box.current?.classList.toggle('drag-handle__box--column', betweenColumns)
      }}
    >
      <div ref={box} className="drag-handle__box">
        <button
          ref={grip}
          type="button"
          className="drag-handle__grip"
          title="Drag to move, also next to another element to make columns; click to turn into another element"
          draggable={false}
          onMouseDown={(e) => e.preventDefault()}
          onPointerDown={press}
          onClick={() => {
            if (dragged.current) dragged.current = false
            else if (turnable.current) setOpen(!open)
          }}
        >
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
