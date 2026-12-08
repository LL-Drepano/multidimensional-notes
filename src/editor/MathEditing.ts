import { Extension, type Editor } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mathEditing: {
      /** Apre il riquadro per scrivere la formula vicina al cursore. */
      editMath: () => ReturnType
      /** Trasforma il testo selezionato in una formula nella riga e la apre. */
      selectionToMath: () => ReturnType
    }
  }

  interface Storage {
    mathEditing: { open?: (pos: number) => void }
  }
}

/** Collega il riquadro delle formule a un editor; restituisce la funzione che lo scollega. */
export function onMathEdit(editor: Editor, open: (pos: number) => void): () => void {
  editor.storage.mathEditing.open = open
  return () => {
    if (editor.storage.mathEditing.open === open) editor.storage.mathEditing.open = undefined
  }
}

export const isMath = (node: PMNode | null | undefined) => node?.type.name === 'inlineMath' || node?.type.name === 'blockMath'

/**
 * Modifica delle formule (passo 4.5), come in Notion: un clic su una formula
 * apre un riquadro in cui si scrive il LaTeX; Ctrl+Maiusc+E trasforma il
 * testo selezionato in una formula. Il riquadro è `MathPopover`, che
 * `RichEditor` collega a `storage.open`.
 */
export const MathEditing = Extension.create({
  name: 'mathEditing',

  addStorage() {
    return { open: undefined } as { open?: (pos: number) => void }
  },

  addCommands() {
    return {
      editMath:
        () =>
        ({ tr }) => {
          // La formula appena inserita è selezionata, subito prima del cursore o nel blocco precedente.
          const { selection, doc } = tr
          const { $from } = selection
          let pos: number | null = null
          if (isMath(doc.nodeAt(selection.from)) && selection.to - selection.from === doc.nodeAt(selection.from)?.nodeSize) pos = selection.from
          else if (isMath($from.nodeBefore)) pos = $from.pos - $from.nodeBefore!.nodeSize
          else if (isMath($from.nodeAfter)) pos = $from.pos
          else if ($from.depth > 0) {
            const index = $from.index($from.depth - 1)
            const previous = index > 0 ? $from.node($from.depth - 1).child(index - 1) : null
            if (isMath(previous)) pos = $from.before() - previous!.nodeSize
          }
          if (pos === null) return false
          const found = pos
          // Il riquadro si apre dopo che la modifica è stata applicata.
          requestAnimationFrame(() => this.storage.open?.(found))
          return true
        },
      selectionToMath:
        () =>
        ({ state, chain }) => {
          const { from, to } = state.selection
          const latex = state.doc.textBetween(from, to, ' ').trim()
          return chain()
            .insertContentAt({ from, to }, { type: 'inlineMath', attrs: { latex } })
            .editMath()
            .run()
        },
    }
  },

  addKeyboardShortcuts() {
    return { 'Mod-Shift-e': () => this.editor.commands.selectionToMath() }
  },

  addProseMirrorPlugins() {
    const storage = this.storage
    return [
      new Plugin({
        props: {
          handleClickOn: (view, _pos, node, nodePos) => {
            if (!view.editable || !isMath(node)) return false
            storage.open?.(nodePos)
            return true
          },
        },
      }),
    ]
  },
})
