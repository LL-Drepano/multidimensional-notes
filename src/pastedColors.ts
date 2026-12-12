import { Extension } from '@tiptap/core'
import { Fragment, Slice, type Mark, type Node as PmNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { themeColorFor } from './colors'

/** Segno «textStyle» con i soli colori dell'app (vedi `themeColorFor`); null se non resta nessun colore. */
function withThemeColors(mark: Mark): Mark | null {
  if (mark.type.name !== 'textStyle') return mark
  const attrs: Record<string, unknown> = { ...mark.attrs }
  if ('color' in attrs) attrs.color = themeColorFor(attrs.color, 'text')
  if ('backgroundColor' in attrs) attrs.backgroundColor = themeColorFor(attrs.backgroundColor, 'background')
  if (Object.values(attrs).every((v) => v === null || v === '')) return null
  return mark.type.create(attrs)
}

function cleanFragment(fragment: Fragment): Fragment {
  const nodes: PmNode[] = []
  fragment.forEach((node) => {
    const copy = node.isText ? node : node.copy(cleanFragment(node.content))
    nodes.push(copy.mark(copy.marks.map(withThemeColors).filter((m): m is Mark => m !== null)))
  })
  return Fragment.from(nodes)
}

/**
 * Testo incollato: i colori del testo e dello sfondo diventano colori
 * dell'app (il più vicino), oppure si tolgono. Il testo copiato da Notion
 * porta con sé i colori di Notion come valori RGB, anche quello normale del
 * testo, che nel tema scuro dell'app era grigio scuro su sfondo scuro.
 */
export function withThemeColorsOnly(slice: Slice): Slice {
  return new Slice(cleanFragment(slice.content), slice.openStart, slice.openEnd)
}

/** Estensione dell'editor che applica `withThemeColorsOnly` a ogni testo incollato. */
export const PastedColors = Extension.create({
  name: 'pastedColors',
  addProseMirrorPlugins() {
    return [new Plugin({ key: new PluginKey('pastedColors'), props: { transformPasted: withThemeColorsOnly } })]
  },
})
