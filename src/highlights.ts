import { Extension } from '@tiptap/react'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

/** Un passaggio da evidenziare nel testo principale di un blocco. */
export interface HighlightSpec {
  /** Testo del passaggio, come è stato scelto. */
  text: string
  /** Vero per il passaggio della prospettiva scelta, che ha lo sfondo colorato. */
  active: boolean
  /** Nome dell'argomento della prospettiva, per l'avviso durante la scrittura. */
  label: string
}

export const highlightsKey = new PluginKey<HighlightSpec[]>('perspectiveHighlights')

/**
 * Testo del documento con «\n» tra un paragrafo e l'altro, e per ogni
 * carattere la sua posizione nel documento (-1 per gli «\n» aggiunti).
 */
function textIndex(doc: PMNode): { text: string; pos: number[] } {
  let text = ''
  const pos: number[] = []
  let first = true
  doc.descendants((node, p) => {
    if (node.isTextblock) {
      if (!first) {
        text += '\n'
        pos.push(-1)
      }
      first = false
    }
    if (node.isText && node.text) {
      for (let i = 0; i < node.text.length; i++) {
        text += node.text[i]
        pos.push(p + i)
      }
    }
    return true
  })
  return { text, pos }
}

/** Posizioni del passaggio nel documento, o null se il testo non lo contiene. */
function findRange(doc: PMNode, passage: string): { from: number; to: number } | null {
  if (!passage) return null
  const { text, pos } = textIndex(doc)
  const at = text.indexOf(passage)
  if (at < 0) return null
  const from = pos[at]
  const last = pos[at + passage.length - 1]
  if (from < 0 || last < 0) return null
  return { from, to: last + 1 }
}

/** Argomenti delle prospettive il cui passaggio evidenziato contiene il cursore. */
export function highlightsAtCursor(state: EditorState): string[] {
  const specs = highlightsKey.getState(state) ?? []
  const { from, to } = state.selection
  return specs
    .filter((s) => {
      const r = findRange(state.doc, s.text)
      return r !== null && from <= r.to && to >= r.from
    })
    .map((s) => s.label)
}

/**
 * Estensione Tiptap che mostra i passaggi evidenziati: tutti con una
 * sottolineatura leggera, quello della prospettiva scelta con lo sfondo.
 * I passaggi si impostano con una transazione che ha il metadato
 * `highlightsKey`.
 */
export const PerspectiveHighlights = Extension.create({
  name: 'perspectiveHighlights',
  addProseMirrorPlugins() {
    return [
      new Plugin<HighlightSpec[]>({
        key: highlightsKey,
        state: {
          init: () => [],
          apply: (tr, value) => (tr.getMeta(highlightsKey) as HighlightSpec[] | undefined) ?? value,
        },
        props: {
          decorations(state) {
            const specs = highlightsKey.getState(state) ?? []
            const decorations: Decoration[] = []
            for (const s of specs) {
              const r = findRange(state.doc, s.text)
              if (r) decorations.push(Decoration.inline(r.from, r.to, { class: s.active ? 'hl hl--active' : 'hl' }))
            }
            return DecorationSet.create(state.doc, decorations)
          },
        },
      }),
    ]
  },
})
