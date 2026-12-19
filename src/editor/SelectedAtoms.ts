import { Extension } from '@tiptap/core'
import type { Node as PmNode, ResolvedPos } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey, Selection, TextSelection, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'

/**
 * Elementi senza testo dentro una selezione (segnalazioni dell'utente del 19
 * dicembre 2026).
 *
 * 1. Selezionando dal testo fino a un'immagine, il testo diventava blu ma
 *    l'immagine restava uguale: il browser non colora gli elementi che non
 *    sono testo (immagini, formule, linee di separazione). Qui gli elementi
 *    «atomici» tutti dentro la selezione ricevono la classe `in-selection`,
 *    che index.css colora. Un elemento selezionato da solo, con un clic, ha
 *    già il suo contorno (`image--selected` e `ProseMirror-selectednode`).
 * 2. Trascinando il puntatore dal testo sopra un'immagine, il browser non
 *    porta la selezione dentro l'immagine, che non è modificabile: la
 *    selezione si fermava alla fine del testo, e l'immagine non era né
 *    colorata né copiata. Qui, mentre il tasto del mouse è premuto sopra un
 *    elemento atomico su una riga propria, la selezione arriva fino al primo
 *    punto in cui si può scrivere dopo l'elemento (prima, se si trascina verso
 *    l'alto): così comprende l'elemento. In una colonna, se dopo l'immagine
 *    non c'è testo, il primo punto è dopo le colonne, e la selezione comprende
 *    anche le colonne seguenti.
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

/**
 * Selezione da `anchor` che comprende l'elemento atomico su una riga propria
 * `node`, in `pos`: arriva al primo punto di testo dopo l'elemento, o prima
 * se l'elemento sta prima di `anchor`. Se prima (o dopo) non c'è testo, per
 * esempio con un'immagine all'inizio del testo, arriva all'inizio (o alla
 * fine) del testo (segnalazione dell'utente del 20 dicembre 2026: nella pagina
 * «Test», trascinando dal paragrafo fino all'immagine in cima, l'immagine non
 * si selezionava).
 */
export function selectionThrough(doc: PmNode, anchor: number, pos: number, node: PmNode): TextSelection {
  const forward = pos >= anchor
  const edge: ResolvedPos = doc.resolve(forward ? pos + node.nodeSize : pos)
  const near = Selection.findFrom(edge, forward ? 1 : -1, true)
  return TextSelection.create(doc, anchor, near ? near.head : forward ? doc.content.size : 0)
}

/**
 * Vero nei browser basati su Chromium (WebView2 su Windows): lì la selezione
 * si allunga mentre si trascina. Su Linux, in WebKitGTK, cambiare la
 * selezione durante il trascinamento faceva sparire il colore del testo già
 * selezionato (segnalazione dell'utente del 20 dicembre 2026): lì la
 * selezione si allunga solo quando si rilascia il tasto.
 */
const LIVE = typeof navigator !== 'undefined' && /\bChrome\//.test(navigator.userAgent)

/** Puntatore del mouse, mentre il tasto è premuto in un testo. */
interface Pointer {
  x: number
  y: number
}

/** Elemento atomico su una riga propria (immagine, formula, linea di separazione) sotto il puntatore. */
function atomAt(view: EditorView, { x, y }: Pointer): { pos: number; node: PmNode } | null {
  const hit = view.posAtCoords({ left: x, top: y })
  if (!hit || hit.inside < 0) return null
  const node = view.state.doc.nodeAt(hit.inside)
  return node && node.isAtom && node.isBlock ? { pos: hit.inside, node } : null
}

export const SelectedAtoms = Extension.create({
  name: 'selectedAtoms',

  addProseMirrorPlugins() {
    let pointer: Pointer | null = null

    // Con il tasto premuto sopra un elemento atomico, la selezione lo comprende (vedi sopra).
    const through = (view: EditorView, anchor: number): TextSelection | null => {
      if (!pointer) return null
      const atom = atomAt(view, pointer)
      return atom ? selectionThrough(view.state.doc, anchor, atom.pos, atom.node) : null
    }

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
          // La selezione letta dal browser durante il trascinamento: con il puntatore sopra un'immagine, comprende l'immagine.
          createSelectionBetween: (view, $anchor) => (LIVE ? through(view, $anchor.pos) : null),
          handleDOMEvents: {
            mousedown: (_view, event) => {
              // Non dai comandi delle immagini o delle colonne (barrette, menu), che non sono testo.
              const onControl = event.target instanceof Element && !!event.target.closest('[contenteditable="false"]')
              pointer = event.button === 0 && !onControl ? { x: event.clientX, y: event.clientY } : null
              return false
            },
          },
        },
        view: (view) => {
          const move = (event: MouseEvent) => {
            if (!pointer) return
            if (!(event.buttons & 1)) {
              pointer = null
              return
            }
            pointer = { x: event.clientX, y: event.clientY }
            const { selection } = view.state
            if (!LIVE || selection instanceof NodeSelection) return
            const next = through(view, selection.anchor)
            if (next && !next.eq(selection)) view.dispatch(view.state.tr.setSelection(next))
          }
          // Il rilascio chiude il trascinamento dopo che l'editor ha letto l'ultima selezione; fuori da Chromium è il
          // momento in cui la selezione si allunga fino all'elemento sotto il puntatore.
          const up = () =>
            setTimeout(() => {
              const { selection } = view.state
              if (!LIVE && pointer && !view.isDestroyed && !selection.empty && !(selection instanceof NodeSelection)) {
                const next = through(view, selection.anchor)
                if (next && !next.eq(selection)) view.dispatch(view.state.tr.setSelection(next))
              }
              pointer = null
            }, 0)
          window.addEventListener('mousemove', move)
          window.addEventListener('mouseup', up)
          return {
            destroy: () => {
              window.removeEventListener('mousemove', move)
              window.removeEventListener('mouseup', up)
            },
          }
        },
      }),
    ]
  },
})
