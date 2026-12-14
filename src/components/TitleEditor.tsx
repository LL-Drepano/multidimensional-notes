import { EditorContent, useEditor } from '@tiptap/react'
import { useEffect, useMemo } from 'react'
import { hasContent } from '../editorContent'
import { LinkPopover } from '../editor/LinkPopover'
import { referencesKey } from '../editor/Reference'
import { titleDocOf, type Block } from '../model'
import { useStore } from '../store'
import { oneLine, pastePlainIfEmpty, titleExtensions } from '../titleExtensions'
import { FormatMenu } from './FormatMenu'

interface Props {
  block: Block
  className: string
  placeholder: string
  /** Vero se il menu sulla selezione offre anche il tipo di riga (testo normale o titolo di livello 1, 2, 3). */
  levels: boolean
  /** Vero per mettere il cursore nel titolo appena l'editor è pronto (blocco appena creato). */
  focusNow?: boolean
  onFocused?: () => void
}

/**
 * Titolo di un blocco o di una pagina, formattabile come il testo: tipo di
 * riga (testo normale o titolo), grassetto, colori e gli altri segni del
 * menu sulla selezione, link e riferimenti a pagine (dal 14 dicembre 2026).
 * Si salva con il testo semplice ricavato dal titolo.
 */
export function TitleEditor({ block, className, placeholder, levels, focusNow = false, onFocused }: Props) {
  const content = useMemo(() => titleDocOf(block), [block])
  const id = block.id
  const editor = useEditor({
    extensions: titleExtensions(placeholder),
    content,
    editorProps: { transformPasted: oneLine, handlePaste: pastePlainIfEmpty },
    onUpdate: ({ editor }) => useStore.getState().setTitleDoc(id, editor.getJSON()),
  })

  // Il titolo cambiato altrove (in un'altra scheda dello stesso blocco o da mdnotes_for_AI) si riporta qui.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    if (!hasContent(editor.state.doc, editor.schema, content)) {
      editor.commands.setContent(content, { emitUpdate: false })
    }
  }, [editor, content])

  useEffect(() => {
    if (!editor || !focusNow) return
    editor.commands.focus('end')
    editor.view.dom.scrollIntoView({ block: 'nearest' })
    onFocused?.()
  }, [editor, focusNow, onFocused])

  // Un riferimento a un blocco eliminato (o ripristinato) cambia aspetto: quando cambia il numero dei blocchi si ricontrolla.
  const blockCount = useStore((s) => Object.keys(s.blocks).length)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    editor.view.dispatch(editor.state.tr.setMeta(referencesKey, true).setMeta('addToHistory', false))
  }, [editor, blockCount])

  return (
    <>
      {editor && <FormatMenu editor={editor} levels={levels} math={false} references />}
      {editor && <LinkPopover editor={editor} />}
      <EditorContent editor={editor} className={className} />
    </>
  )
}
