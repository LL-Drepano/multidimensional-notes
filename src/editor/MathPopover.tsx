import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import type { Editor } from '@tiptap/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isMath, onMathEdit } from './MathEditing'

/**
 * Riquadro in cui si scrive il LaTeX di una formula, sotto la formula, come
 * in Notion. La formula si aggiorna mentre si scrive; Invio o Esc chiudono il
 * riquadro (Maiusc+Invio va a capo); una formula lasciata vuota si cancella.
 */
export function MathPopover({ editor }: { editor: Editor }) {
  const [pos, setPos] = useState<number | null>(null)
  const [latex, setLatex] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(
    () =>
      onMathEdit(editor, (at) => {
        const node = editor.state.doc.nodeAt(at)
        if (!isMath(node)) return
        setLatex((node!.attrs.latex as string) ?? '')
        setPos(at)
      }),
    [editor],
  )

  const node = pos === null ? null : editor.state.doc.nodeAt(pos)
  const block = node?.type.name === 'blockMath'

  // Il riquadro sta sotto la formula, o sopra se sotto non c'è spazio.
  useLayoutEffect(() => {
    if (pos === null || !box.current) return
    const dom = editor.view.nodeDOM(pos)
    if (!(dom instanceof HTMLElement)) return
    const element = box.current
    void computePosition(dom, element, {
      placement: 'bottom-start',
      strategy: 'fixed',
      middleware: [offset(6), flip(), shift({ padding: 8 })],
    }).then(({ x, y }) => Object.assign(element.style, { left: `${x}px`, top: `${y}px` }))
  }, [editor, pos, latex])

  useEffect(() => {
    if (pos !== null) input.current?.focus()
  }, [pos])

  const close = () => {
    if (pos === null) return
    const current = editor.state.doc.nodeAt(pos)
    setPos(null)
    if (!isMath(current)) return
    if (!latex.trim()) {
      editor.chain().focus().deleteRange({ from: pos, to: pos + current!.nodeSize }).run()
    } else {
      editor.chain().focus().setTextSelection(pos + current!.nodeSize).run()
    }
  }

  // Un clic fuori dal riquadro lo chiude.
  useEffect(() => {
    if (pos === null) return
    const outside = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', outside)
    return () => document.removeEventListener('mousedown', outside)
  })

  if (pos === null || !isMath(node)) return null

  const change = (value: string) => {
    setLatex(value)
    if (block) editor.commands.updateBlockMath({ pos, latex: value })
    else editor.commands.updateInlineMath({ pos, latex: value })
  }

  return (
    <div ref={box} className="math-popover">
      <textarea
        ref={input}
        className="math-popover__input"
        value={latex}
        rows={block ? 3 : 1}
        spellCheck={false}
        placeholder={block ? 'Formula LaTeX, per esempio \\frac{a}{b}' : 'LaTeX, per esempio x^2'}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
            e.preventDefault()
            close()
          }
        }}
      />
      <div className="math-popover__bar">
        <span className="math-popover__hint">Invio per confermare</span>
        <button type="button" className="math-popover__done" onClick={close}>
          Fatto
        </button>
      </div>
    </div>
  )
}
