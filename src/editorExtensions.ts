import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { PerspectiveHighlights } from './highlights'

/**
 * Estensioni dell'editor, cioè i tipi di elemento e di formattazione che il
 * testo dei blocchi può contenere (lo schema dell'editor). Ogni tipo nuovo va
 * riconosciuto anche dalla libreria Rust (`doc_to_plain_text` per la ricerca
 * e `export.rs` per l'esportazione in Markdown).
 */
export function editorExtensions(placeholder: string) {
  return [
    StarterKit.configure({
      // Un clic su un link serve a modificare il testo; il link si apre dal menu.
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
    }),
    // Colore del testo e colore di sfondo (passo 4.2): si salvano come attributi del segno «textStyle».
    TextStyle,
    Color,
    BackgroundColor,
    Placeholder.configure({ placeholder }),
    PerspectiveHighlights,
  ]
}
