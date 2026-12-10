import { Extension, Node } from '@tiptap/core'
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style'
import { Placeholder } from '@tiptap/extensions'
import { Fragment, Slice, type Node as PmNode } from '@tiptap/pm/model'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useMemo } from 'react'
import { titleDocOf, type Block } from '../model'
import { useStore } from '../store'
import { FormatMenu } from './FormatMenu'

/** Documento di un titolo: un solo elemento, un paragrafo (testo normale) o un titolo di livello da 1 a 3. */
const TitleDocument = Node.create({ name: 'doc', topNode: true, content: '(paragraph | heading)' })

/** Un titolo è una riga sola: Invio non va a capo. */
const SingleLine = Extension.create({
  name: 'singleLine',
  addKeyboardShortcuts() {
    return { Enter: () => true, 'Shift-Enter': () => true, 'Mod-Enter': () => true }
  },
})

/**
 * Testo incollato nel titolo: più paragrafi (o elenchi, tabelle…) diventano
 * una riga sola, con uno spazio fra un pezzo e l'altro e la formattazione
 * del testo.
 */
function oneLine(slice: Slice): Slice {
  if (slice.content.childCount <= 1 && slice.content.firstChild?.isTextblock !== false) return slice
  const inline: PmNode[] = []
  slice.content.descendants((node) => {
    if (!node.isTextblock) return true
    if (inline.length > 0 && node.content.size > 0) inline.push(node.type.schema.text(' '))
    node.content.forEach((child) => inline.push(child))
    return false
  })
  const paragraph = slice.content.firstChild?.type.schema.nodes.paragraph
  if (!paragraph) return slice
  return new Slice(Fragment.from(paragraph.create(null, inline)), 1, 1)
}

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
 * menu sulla selezione. Si salva con il testo semplice ricavato dal titolo.
 */
export function TitleEditor({ block, className, placeholder, levels, focusNow = false, onFocused }: Props) {
  const content = useMemo(() => titleDocOf(block), [block])
  const id = block.id
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        document: false,
        blockquote: false,
        bulletList: false,
        orderedList: false,
        listItem: false,
        listKeymap: false,
        codeBlock: false,
        horizontalRule: false,
        hardBreak: false,
        dropcursor: false,
        gapcursor: false,
        trailingNode: false,
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      }),
      TitleDocument,
      TextStyle,
      Color,
      BackgroundColor,
      SingleLine,
      Placeholder.configure({ placeholder, showOnlyCurrent: false }),
    ],
    content,
    editorProps: { transformPasted: oneLine },
    onUpdate: ({ editor }) => useStore.getState().setTitleDoc(id, editor.getJSON()),
  })

  // Il titolo cambiato altrove (in un'altra scheda dello stesso blocco o da mdnotes_for_AI) si riporta qui.
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) {
      editor.commands.setContent(content, { emitUpdate: false })
    }
  }, [editor, content])

  useEffect(() => {
    if (!editor || !focusNow) return
    editor.commands.focus('end')
    editor.view.dom.scrollIntoView({ block: 'nearest' })
    onFocused?.()
  }, [editor, focusNow, onFocused])

  return (
    <>
      {editor && <FormatMenu editor={editor} levels={levels} math={false} />}
      <EditorContent editor={editor} className={className} />
    </>
  )
}
