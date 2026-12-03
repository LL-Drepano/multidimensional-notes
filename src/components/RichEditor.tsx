import { EditorContent, useEditor, type JSONContent } from '@tiptap/react'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef } from 'react'

interface Props {
  content: JSONContent
  onChange: (content: JSONContent) => void
  placeholder?: string
}

/**
 * Editor del testo principale di un blocco. Il testo vive nello store:
 * l'editor scrive nello store a ogni modifica e si riallinea quando il
 * testo nello store cambia per altre vie (per esempio un'altra pagina).
 */
export function RichEditor({ content, onChange, placeholder = 'Scrivi qui…' }: Props) {
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  }, [onChange])

  const editor = useEditor({
    extensions: [StarterKit, Placeholder.configure({ placeholder })],
    content,
    onUpdate: ({ editor }) => onChangeRef.current(editor.getJSON()),
  })

  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    if (JSON.stringify(editor.getJSON()) !== JSON.stringify(content)) {
      editor.commands.setContent(content, { emitUpdate: false })
    }
  }, [editor, content])

  return <EditorContent editor={editor} className="rich-editor" />
}
