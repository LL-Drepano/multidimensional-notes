import type { Editor } from '@tiptap/core'
import { FileHandler } from '@tiptap/extension-file-handler'
import Image from '@tiptap/extension-image'
import { backend } from '../backend'
import { fileRef, fileUrl } from '../files'
import { useStore } from '../store'

/** Tipi di file che si possono incollare o trascinare nel testo come immagini. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/bmp', 'image/avif']

/**
 * Immagine nel testo (passo 4.7). L'attributo `src` contiene `files/<nome>`
 * per i file delle note, che nella pagina diventano indirizzi del protocollo
 * `mdfile`; si ridimensiona trascinando i bordi destro e sinistro.
 */
export const NoteImage = Image.extend({
  addAttributes() {
    const parent = this.parent?.() ?? {}
    return {
      ...parent,
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => fileRef(element.getAttribute('src')),
        renderHTML: (attributes: Record<string, unknown>) => ({ src: fileUrl(attributes.src as string | null) }),
      },
    }
  },
}).configure({
  resize: { enabled: true, directions: ['left', 'right'], minWidth: 80, minHeight: 40, alwaysPreserveAspectRatio: true },
})

/** Salva i file nella cartella dei file e li inserisce come immagini, nel punto `pos` o al cursore. */
export async function insertImages(editor: Editor, files: File[], pos?: number) {
  for (const file of files) {
    try {
      const src = await backend.saveFile(file)
      const image = { type: 'image', attrs: { src, alt: file.name.replace(/\.[^.]+$/, '') } }
      if (pos === undefined) editor.chain().focus().insertContent(image).run()
      else editor.chain().insertContentAt(pos, image).run()
    } catch (e) {
      useStore.setState({ error: `immagine non salvata: ${String(e)}` })
    }
  }
}

/** Chiede un'immagine sul disco e la inserisce al cursore. */
export async function insertImageFromDisk(editor: Editor) {
  try {
    const src = await backend.pickImage()
    if (src) editor.chain().focus().insertContent({ type: 'image', attrs: { src } }).run()
  } catch (e) {
    useStore.setState({ error: `immagine non salvata: ${String(e)}` })
  }
}

/** Immagini incollate o trascinate nel testo: si salvano nella cartella dei file. */
export const ImageFiles = FileHandler.configure({
  allowedMimeTypes: IMAGE_TYPES,
  onDrop: (editor, files, pos) => void insertImages(editor, files, pos),
  onPaste: (editor, files) => void insertImages(editor, files),
})
