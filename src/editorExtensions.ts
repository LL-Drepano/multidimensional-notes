import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { TableKit } from '@tiptap/extension-table'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style'
import { Extension } from '@tiptap/core'
import { Placeholder } from '@tiptap/extensions'
import StarterKit from '@tiptap/starter-kit'
import { InlineCode } from './editor/InlineCode'
import { Callout } from './editor/Callout'
import { CodeBlock } from './editor/CodeBlock'
import { ColumnsKit } from './editor/Columns'
import { EmojiSuggestion } from './editor/EmojiSuggestion'
import { ImageFiles, NoDuplicatePastedImages, NoteImage } from './editor/Image'
import { MathEditing } from './editor/MathEditing'
import { PersistImages } from './editor/persistImages'
import { SelectedAtoms } from './editor/SelectedAtoms'
import { ClipboardImages } from './editor/clipboardImages'
import { Reference } from './editor/Reference'
import { ReferenceSuggestion } from './editor/ReferenceSuggestion'
import { SlashCommand } from './editor/SlashCommand'
import { PerspectiveHighlights } from './highlights'
import { PastedColors } from './pastedColors'

/**
 * Estensioni dell'editor, cioè i tipi di elemento e di formattazione che il
 * testo dei blocchi può contenere (lo schema dell'editor). Ogni tipo nuovo va
 * riconosciuto anche dalla libreria Rust (`doc_to_plain_text` per la ricerca
 * e `export.rs` per l'esportazione in Markdown).
 */
export function editorExtensions(placeholder: string) {
  return [
    StarterKit.configure({
      // Titoli di quattro livelli (passo 4.3).
      heading: { levels: [1, 2, 3, 4] },
      // Un clic su un link serve a modificare il testo; il link si apre dal menu.
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
      // Il blocco di codice con linguaggio e colori della sintassi è in editor/CodeBlock.tsx (passo 4.4).
      codeBlock: false,
      // Il documento accetta anche le colonne (editor/Columns.ts).
      document: false,
      // Il codice nel testo si unisce agli altri segni (editor/InlineCode.ts).
      code: false,
    }),
    InlineCode,
    // Colonne, come in Notion (19 dicembre 2026).
    ColumnsKit,
    CodeBlock,
    // Colore del testo e colore di sfondo (passo 4.2): si salvano come attributi del segno «textStyle».
    TextStyle,
    Color,
    BackgroundColor,
    // I colori del testo incollato diventano colori dell'app, o si tolgono (12 dicembre 2026).
    PastedColors,
    // Elementi del passo 4.3: cose da fare, toggle, callout e menu «/».
    TaskList,
    TaskItem.configure({ nested: true }),
    // Con «persist» lo stato aperto o chiuso del toggle si salva nel testo.
    Details.configure({ persist: true, HTMLAttributes: { class: 'details' } }),
    DetailsSummary,
    DetailsContent,
    ToggleEnter,
    Callout,
    // Formule LaTeX mostrate con KaTeX (passo 4.5); un errore nella formula la mostra in rosso.
    // La formula su una riga propria usa la modalità «display», con frazioni e somme grandi.
    BlockMath.configure({ katexOptions: { displayMode: true, throwOnError: false } }),
    InlineMath.configure({ katexOptions: { throwOnError: false } }),
    MathEditing,
    // Immagini incollate, trascinate o scelte dal disco, ed emoji con «:» (passo 4.7).
    NoteImage,
    ImageFiles,
    NoDuplicatePastedImages,
    // Le immagini con un indirizzo temporaneo (`blob:`, `data:`) si salvano nella cartella dei file (19 dicembre 2026).
    PersistImages,
    // Immagini, formule e linee di separazione dentro una selezione si colorano come il testo selezionato.
    SelectedAtoms,
    // Le immagini copiate vanno negli appunti come indirizzi `data:`, che Word e Google Docs leggono.
    ClipboardImages,
    EmojiSuggestion,
    // Tabelle (passo 4.6): le colonne si allargano trascinando il bordo destro di una cella.
    TableKit.configure({ table: { resizable: true, cellMinWidth: 60 } }),
    SlashCommand,
    // Riferimenti a pagine e blocchi dentro il testo: «↗ Page» nel menu sulla selezione o «[[».
    Reference,
    ReferenceSuggestion,
    // Il suggerimento compare in tutte le righe vuote del testo con il cursore, non solo in quella del cursore (richiesta
    // dell'utente del 19 dicembre 2026: le righe e le colonne vuote non si vedevano). `is-current` segna la riga del
    // cursore: nelle celle delle tabelle il suggerimento compare solo lì (index.css).
    Placeholder.configure({
      placeholder: ({ node }) => (node.type.name === 'detailsSummary' ? 'Toggle title' : placeholder),
      includeChildren: true,
      showOnlyCurrent: false,
      emptyNodeClass: ({ hasAnchor }) => (hasAnchor ? 'is-empty is-current' : 'is-empty'),
    }),
    PerspectiveHighlights,
  ]
}

/**
 * Invio nel titolo di un toggle aperto che contiene solo un paragrafo vuoto
 * (come un toggle appena creato) porta il cursore in quel paragrafo. Senza
 * questa regola l'estensione dei toggle aggiunge un altro paragrafo e quello
 * vuoto resta in fondo.
 */
const ToggleEnter = Extension.create({
  name: 'toggleEnter',
  priority: 1000,
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $head, empty } = editor.state.selection
        if (!empty || $head.parent.type.name !== 'detailsSummary') return false
        const details = $head.node(-1)
        const content = details.lastChild
        if (!details.attrs.open || content?.childCount !== 1 || content.firstChild?.content.size !== 0) return false
        // Dopo il titolo comincia il contenuto del toggle: +1 entra nel contenuto, +1 nel paragrafo.
        return editor.commands.setTextSelection($head.after() + 2)
      },
    }
  },
})
