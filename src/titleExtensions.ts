import { Extension, Node } from '@tiptap/core'
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style'
import { Placeholder } from '@tiptap/extensions'
import { Fragment, Slice, type Node as PmNode } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import StarterKit from '@tiptap/starter-kit'
import { InlineCode } from './editor/InlineCode'
import { Reference } from './editor/Reference'
import { ReferenceSuggestion } from './editor/ReferenceSuggestion'
import { PastedColors } from './pastedColors'

/** Documento di un titolo: un solo elemento, un paragrafo (testo normale) o un titolo di livello da 1 a 3. */
const TitleDocument = Node.create({ name: 'doc', topNode: true, content: '(paragraph | heading)' })

/** Un titolo è una riga sola: Invio non va a capo. */
const SingleLine = Extension.create({
  name: 'singleLine',
  addKeyboardShortcuts() {
    return { Enter: () => true, 'Shift-Enter': () => true, 'Mod-Enter': () => true }
  },
})

/** Estensioni dell'editor dei titoli (`TitleEditor.tsx`). */
export function titleExtensions(placeholder: string) {
  return [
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
      // Il codice si unisce agli altri segni, come nel testo (editor/InlineCode.ts).
      code: false,
    }),
    InlineCode,
    TitleDocument,
    TextStyle,
    Color,
    BackgroundColor,
    PastedColors,
    SingleLine,
    // Riferimenti a pagine e blocchi, come nel testo (richiesta dell'utente del 14 dicembre 2026). Vengono
    // dopo SingleLine perché Invio, con l'elenco di «[[» aperto, deve scegliere la pagina.
    Reference,
    ReferenceSuggestion,
    Placeholder.configure({ placeholder, showOnlyCurrent: false }),
  ]
}

/**
 * Testo incollato nel titolo: diventa un pezzo di riga, che si inserisce nel
 * titolo dove sta il cursore e ne mantiene il tipo di riga. Più paragrafi (o
 * elenchi, tabelle…) diventano una riga sola, con uno spazio fra un pezzo e
 * l'altro; la formattazione del testo resta.
 *
 * Fino al 12 dicembre 2026 questa funzione cercava solo i paragrafi, e un
 * testo incollato senza paragrafo intorno (solo pezzi di riga) si perdeva:
 * il titolo non cambiava. È la causa più probabile del testo copiato da
 * Notion che non si incollava nei titoli (segnalazione dell'utente del 12
 * dicembre 2026); il testo copiato dall'editor dell'app arriva invece dentro
 * un paragrafo, e per questo si incollava.
 */
export function oneLine(slice: Slice): Slice {
  const schema = slice.content.firstChild?.type.schema
  if (!schema) return slice
  const inline: PmNode[] = []
  slice.content.descendants((node) => {
    if (node.isInline) {
      inline.push(node)
      return false
    }
    if (!node.isTextblock) return true
    if (inline.length > 0 && node.content.size > 0) inline.push(schema.text(' '))
    node.content.forEach((child) => inline.push(child))
    return false
  })
  if (inline.length === 0) return Slice.empty
  // Aperto da entrambe le parti: il contenuto entra nel paragrafo o nel titolo in cui sta il cursore.
  return new Slice(Fragment.from(schema.nodes.paragraph.create(null, inline)), 1, 1)
}

/**
 * Ultima possibilità per un testo incollato nel titolo: se dal contenuto
 * formattato degli appunti non resta nulla da inserire, si incolla il testo
 * semplice, su una riga sola.
 */
export function pastePlainIfEmpty(view: EditorView, event: ClipboardEvent, slice: Slice): boolean {
  if (slice.content.textBetween(0, slice.content.size).trim()) return false
  const text = event.clipboardData?.getData('text/plain').replace(/\s*[\r\n]+\s*/g, ' ').trim()
  if (!text) return false
  view.dispatch(view.state.tr.insertText(text).scrollIntoView())
  return true
}
