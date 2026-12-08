import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom'
import type { EditorState } from '@tiptap/pm/state'
import { useEditorState, type Editor } from '@tiptap/react'
import { useLayoutEffect, useRef } from 'react'

/** Posizione della tabella che contiene il cursore, o `null`. */
function tableAt(state: EditorState): number | null {
  const { $from } = state.selection
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'table') return $from.before(depth)
  }
  return null
}

/** Porta il cursore nella cella `column` della riga `row` (contando da 0; -1 è l'ultima). */
function cellPosition(editor: Editor, tablePos: number, row: number, column: number): number | null {
  const table = editor.state.doc.nodeAt(tablePos)
  if (!table) return null
  const rowIndex = row < 0 ? table.childCount + row : row
  let pos = tablePos + 1
  for (let r = 0; r < rowIndex; r++) pos += table.child(r).nodeSize
  const rowNode = table.child(rowIndex)
  const columnIndex = column < 0 ? rowNode.childCount + column : column
  pos += 1
  for (let c = 0; c < columnIndex; c++) pos += rowNode.child(c).nodeSize
  // +1 entra nella cella, +1 nel suo primo paragrafo.
  return pos + 2
}

/**
 * Comandi della tabella in cui si trova il cursore (passo 4.6): una barra
 * sopra la tabella per aggiungere e togliere righe e colonne, l'intestazione
 * e l'eliminazione, e due barre «+» sotto e a destra della tabella, come in
 * Notion, per aggiungere una riga in fondo o una colonna a destra.
 */
export function TableMenu({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const pos = e.isFocused ? tableAt(e.state) : null
      const table = pos === null ? null : e.state.doc.nodeAt(pos)
      return {
        pos,
        header: table?.firstChild?.firstChild?.type.name === 'tableHeader',
        canMerge: e.can().mergeCells(),
        canSplit: e.can().splitCell(),
      }
    },
  })
  const toolbar = useRef<HTMLDivElement>(null)
  const below = useRef<HTMLButtonElement>(null)
  const right = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    if (state.pos === null || !toolbar.current || !below.current || !right.current) return
    const wrapper = editor.view.nodeDOM(state.pos)
    if (!(wrapper instanceof HTMLElement)) return
    const table = wrapper.querySelector('table') ?? wrapper
    const bar = toolbar.current
    const bottom = below.current
    const side = right.current
    return autoUpdate(table, bar, () => {
      void computePosition(table, bar, {
        placement: 'top-start',
        strategy: 'fixed',
        middleware: [offset(6), flip(), shift({ padding: 8 })],
      }).then(({ x, y }) => Object.assign(bar.style, { left: `${x}px`, top: `${y}px` }))
      // La tabella può essere più larga dello spazio visibile: le barre «+» seguono la parte visibile.
      const r = table.getBoundingClientRect()
      const visible = wrapper.getBoundingClientRect()
      const width = Math.min(r.right, visible.right) - r.left
      Object.assign(bottom.style, { left: `${r.left}px`, top: `${r.bottom + 2}px`, width: `${width}px` })
      Object.assign(side.style, { left: `${Math.min(r.right, visible.right) + 2}px`, top: `${r.top}px`, height: `${r.height}px` })
    })
  }, [editor, state.pos])

  if (state.pos === null) return null
  const tablePos = state.pos
  const chain = () => editor.chain().focus()
  const button = (label: string, title: string, run: () => void, options: { active?: boolean; danger?: boolean; disabled?: boolean } = {}) => (
    <button
      type="button"
      title={title}
      disabled={options.disabled}
      aria-pressed={options.active}
      className={`table-menu__button${options.active ? ' table-menu__button--active' : ''}${options.danger ? ' table-menu__button--danger' : ''}`}
      // Il clic non deve togliere il cursore dalla tabella.
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {label}
    </button>
  )
  const appendRow = () => {
    const at = cellPosition(editor, tablePos, -1, 0)
    if (at !== null) chain().setTextSelection(at).addRowAfter().run()
  }
  const appendColumn = () => {
    const at = cellPosition(editor, tablePos, 0, -1)
    if (at !== null) chain().setTextSelection(at).addColumnAfter().run()
  }

  return (
    <>
      <div ref={toolbar} className="table-menu" role="toolbar" aria-label="Tabella">
        {button('+ Riga sopra', 'Aggiungi una riga sopra', () => chain().addRowBefore().run())}
        {button('+ Riga sotto', 'Aggiungi una riga sotto', () => chain().addRowAfter().run())}
        {button('− Riga', 'Togli la riga', () => chain().deleteRow().run())}
        <span className="table-menu__separator" />
        {button('+ Colonna a sinistra', 'Aggiungi una colonna a sinistra', () => chain().addColumnBefore().run())}
        {button('+ Colonna a destra', 'Aggiungi una colonna a destra', () => chain().addColumnAfter().run())}
        {button('− Colonna', 'Togli la colonna', () => chain().deleteColumn().run())}
        <span className="table-menu__separator" />
        {button('Intestazione', 'Prima riga come intestazione', () => chain().toggleHeaderRow().run(), { active: state.header })}
        {state.canMerge && button('Unisci celle', 'Unisci le celle selezionate', () => chain().mergeCells().run())}
        {state.canSplit && button('Dividi cella', 'Dividi la cella unita', () => chain().splitCell().run())}
        {button('Elimina tabella', 'Elimina la tabella', () => chain().deleteTable().run(), { danger: true })}
      </div>
      <button
        ref={below}
        type="button"
        className="table-add table-add--row"
        title="Aggiungi una riga in fondo"
        onMouseDown={(e) => e.preventDefault()}
        onClick={appendRow}
      >
        +
      </button>
      <button
        ref={right}
        type="button"
        className="table-add table-add--column"
        title="Aggiungi una colonna a destra"
        onMouseDown={(e) => e.preventDefault()}
        onClick={appendColumn}
      >
        +
      </button>
    </>
  )
}
