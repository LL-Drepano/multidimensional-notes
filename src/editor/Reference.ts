import { Mark, mergeAttributes } from '@tiptap/core'
import type { Mark as PmMark } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useStore } from '../store'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    reference: {
      /** Trasforma il testo selezionato in un riferimento al blocco `id`. */
      setReference: (id: string) => ReturnType
      /** Toglie il riferimento dal testo selezionato (o da quello che contiene il cursore). */
      unsetReference: () => ReturnType
    }
  }
}

/** Metadato di una transazione che chiede di ricontrollare i riferimenti (per esempio dopo un'eliminazione). */
export const referencesKey = new PluginKey<DecorationSet>('references')

/** Vero se il blocco `id` esiste ancora. */
const exists = (id: string) => !!useStore.getState().blocks[id]

/** Segni con cui un clic può aprire qualcosa: un riferimento o un link. */
function openableMark(view: EditorView, pos: number): PmMark | undefined {
  const $pos = view.state.doc.resolve(pos)
  const marks = [...$pos.marks(), ...($pos.nodeAfter?.marks ?? [])]
  return marks.find((m) => m.type.name === 'reference' || m.type.name === 'link')
}

/** Apre il blocco di un riferimento, o l'indirizzo di un link nel browser. */
export function openMark(mark: PmMark) {
  if (mark.type.name === 'reference') {
    const id = mark.attrs.id as string
    if (exists(id)) useStore.getState().show(id)
  } else if (mark.type.name === 'link' && mark.attrs.href) {
    openUrl(mark.attrs.href as string).catch((e: unknown) => useStore.setState({ error: `cannot open the link: ${String(e)}` }))
  }
}

/**
 * Riferimento a un blocco (di solito una pagina) dentro il testo: un segno,
 * come il grassetto, con l'identificativo del blocco. Non crea un
 * collegamento: il blocco con il riferimento non compare nella pagina a cui
 * rimanda, che invece lo elenca in «Mentioned in». Ctrl e un clic aprono il
 * blocco (e i link, nel browser); un riferimento a un blocco eliminato si
 * vede barrato.
 */
export const Reference = Mark.create({
  name: 'reference',
  // Scrivendo subito dopo un riferimento, il testo nuovo non ne fa parte.
  inclusive: false,
  excludes: 'link',

  addAttributes() {
    return {
      id: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-ref') ?? '',
        renderHTML: (attributes: { id: string }) => ({ 'data-ref': attributes.id }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'a[data-ref]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['a', mergeAttributes(HTMLAttributes, { class: 'ref' }), 0]
  },

  addCommands() {
    return {
      setReference:
        (id) =>
        ({ chain }) =>
          chain().unsetMark('link').setMark(this.name, { id }).run(),
      unsetReference:
        () =>
        ({ chain }) =>
          chain().extendMarkRange(this.name).unsetMark(this.name).run(),
    }
  },

  addProseMirrorPlugins() {
    const broken = (doc: Parameters<typeof DecorationSet.create>[0]) => {
      const decorations: Decoration[] = []
      doc.descendants((node, pos) => {
        const mark = node.isText ? node.marks.find((m) => m.type.name === 'reference') : undefined
        if (mark && !exists(mark.attrs.id as string))
          decorations.push(Decoration.inline(pos, pos + node.nodeSize, { class: 'ref--broken', title: 'Deleted block' }))
      })
      return DecorationSet.create(doc, decorations)
    }
    return [
      new Plugin({
        key: referencesKey,
        state: {
          init: (_, state) => broken(state.doc),
          apply: (tr, value, _, state) => (tr.docChanged || tr.getMeta(referencesKey) ? broken(state.doc) : value),
        },
        props: {
          decorations: (state) => referencesKey.getState(state),
          // Ctrl e un clic aprono il riferimento o il link; un clic semplice mette solo il cursore nel testo.
          handleClick: (view, pos, event) => {
            if (!(event.ctrlKey || event.metaKey)) return false
            const mark = openableMark(view, pos)
            if (!mark) return false
            openMark(mark)
            return true
          },
        },
      }),
    ]
  },
})
