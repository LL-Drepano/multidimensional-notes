import { Extension } from '@tiptap/core'
import { NodeSelection, Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

/**
 * Elementi senza testo dentro una selezione (segnalazione dell'utente del 19
 * dicembre 2026): selezionando con il mouse dal testo fino a un'immagine, il
 * testo diventava blu ma l'immagine restava uguale, anche se veniva copiata.
 * Il browser non colora gli elementi che l'editor disegna da sé (immagini,
 * formule, linee di separazione), quindi qui gli elementi «atomici» tutti
 * dentro la selezione ricevono la classe `in-selection`, che index.css
 * colora. Un elemento selezionato da solo, con un clic, ha già il suo
 * contorno (`image--selected` e `ProseMirror-selectednode`).
 */
/** Posizioni degli elementi «atomici» tutti dentro la selezione; nessuna per una selezione vuota o di un elemento solo. */
export function atomsInSelection({ doc, selection }: EditorState): number[] {
  if (selection.empty || selection instanceof NodeSelection) return []
  const { from, to } = selection
  const found: number[] = []
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.isAtom && !node.isText && node.type.name !== 'hardBreak' && pos >= from && pos + node.nodeSize <= to) found.push(pos)
  })
  return found
}

export const SelectedAtoms = Extension.create({
  name: 'selectedAtoms',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('selectedAtoms'),
        props: {
          decorations: (state) => {
            const found = atomsInSelection(state).map((pos) =>
              Decoration.node(pos, pos + state.doc.nodeAt(pos)!.nodeSize, { class: 'in-selection' }),
            )
            return found.length > 0 ? DecorationSet.create(state.doc, found) : null
          },
        },
      }),
    ]
  },
})
