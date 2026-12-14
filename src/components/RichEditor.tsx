import { EditorContent, useEditor, type Editor, type JSONContent } from '@tiptap/react'
import { useEffect, useRef } from 'react'
import { editorExtensions } from '../editorExtensions'
import { hasContent } from '../editorContent'
import { highlightsAtCursor, highlightsKey, type HighlightSpec } from '../highlights'
import { LinkPopover } from '../editor/LinkPopover'
import { referencesKey } from '../editor/Reference'
import { useStore } from '../store'
import { BlockHandle } from '../editor/BlockHandle'
import { MathPopover } from '../editor/MathPopover'
import { TableMenu } from '../editor/TableMenu'
import { FormatMenu } from './FormatMenu'

/** Testo selezionato e prospettive il cui passaggio evidenziato contiene il cursore. */
export interface SelectionInfo {
  text: string
  insideHighlights: string[]
}

interface Props {
  content: JSONContent
  onChange: (content: JSONContent) => void
  placeholder?: string
  /** Passaggi da evidenziare nel testo. */
  highlights?: HighlightSpec[]
  onSelection?: (info: SelectionInfo) => void
}

const NO_HIGHLIGHTS: HighlightSpec[] = []

function selectionInfo(editor: Editor): SelectionInfo {
  const { from, to } = editor.state.selection
  return {
    text: editor.state.doc.textBetween(from, to, '\n'),
    insideHighlights: highlightsAtCursor(editor.state),
  }
}

/**
 * Editor del testo principale di un blocco. Il testo vive nello store:
 * l'editor scrive nello store a ogni modifica e si riallinea quando il
 * testo nello store cambia per altre vie (per esempio un'altra pagina).
 */
export function RichEditor({
  content,
  onChange,
  placeholder = 'Write, or press “/” to insert an element',
  highlights = NO_HIGHLIGHTS,
  onSelection,
}: Props) {
  const onChangeRef = useRef(onChange)
  const onSelectionRef = useRef(onSelection)
  useEffect(() => {
    onChangeRef.current = onChange
    onSelectionRef.current = onSelection
  }, [onChange, onSelection])

  const editor = useEditor({
    extensions: editorExtensions(placeholder),
    content,
    onUpdate: ({ editor }) => {
      onChangeRef.current(editor.getJSON())
      onSelectionRef.current?.(selectionInfo(editor))
    },
    onSelectionUpdate: ({ editor }) => onSelectionRef.current?.(selectionInfo(editor)),
  })

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    if (!hasContent(editor.state.doc, editor.schema, content)) {
      editor.commands.setContent(content, { emitUpdate: false })
    }
  }, [editor, content])

  const highlightsKeyString = JSON.stringify(highlights)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const tr = editor.state.tr.setMeta(highlightsKey, JSON.parse(highlightsKeyString)).setMeta('addToHistory', false)
    editor.view.dispatch(tr)
  }, [editor, highlightsKeyString])

  // Un riferimento a un blocco eliminato (o ripristinato) cambia aspetto: quando cambia il numero dei blocchi si ricontrolla.
  const blockCount = useStore((s) => Object.keys(s.blocks).length)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.view.dispatch(editor.state.tr.setMeta(referencesKey, true).setMeta('addToHistory', false))
  }, [editor, blockCount])

  return (
    <>
      {editor && <FormatMenu editor={editor} references />}
      {editor && <LinkPopover editor={editor} />}
      {editor && <BlockHandle editor={editor} />}
      {editor && <MathPopover editor={editor} />}
      {editor && <TableMenu editor={editor} />}
      <EditorContent editor={editor} className="rich-editor" />
    </>
  )
}
