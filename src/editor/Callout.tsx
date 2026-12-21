import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { useState } from 'react'
import { EmojiPicker } from '../components/EmojiPicker'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      /** Mette i paragrafi selezionati dentro un callout. */
      setCallout: () => ReturnType
    }
  }
}

/**
 * Disegno del callout nell'editor: l'icona e il contenuto modificabile. Un
 * clic sull'icona apre la scelta delle emoji dell'app, con «Remove» per
 * togliere l'icona; senza icona, al passaggio del mouse compare «Add icon»
 * (segnalazione dell'utente del 21 dicembre 2026: l'icona si cambiava con la
 * finestra «Icon emoji» del sistema, dove non si capiva come scrivere
 * un'emoji, e non si poteva togliere).
 */
function CalloutView({ node, updateAttributes }: NodeViewProps) {
  const [picking, setPicking] = useState(false)
  const icon = node.attrs.icon as string
  return (
    <NodeViewWrapper className={`callout callout--${node.attrs.color as string}${icon ? '' : ' callout--no-icon'}`}>
      <span className="callout__icon-box" contentEditable={false}>
        <button
          type="button"
          className={icon ? 'callout__icon' : 'callout__add-icon'}
          title={icon ? 'Change the icon' : 'Add an icon'}
          onClick={() => setPicking(true)}
        >
          {icon || 'Add icon'}
        </button>
        {picking && (
          <EmojiPicker
            onPick={(emoji) => {
              updateAttributes({ icon: emoji })
              setPicking(false)
            }}
            onRemove={
              icon
                ? () => {
                    updateAttributes({ icon: '' })
                    setPicking(false)
                  }
                : undefined
            }
            onClose={() => setPicking(false)}
          />
        )}
      </span>
      <NodeViewContent className="callout__content" />
    </NodeViewWrapper>
  )
}

/**
 * Callout, come in Notion: un riquadro colorato con un'icona (facoltativa),
 * che contiene altri elementi. Tiptap non ha un'estensione ufficiale per il callout:
 * questo è un elemento nuovo dello schema, con gli attributi `icon` ed
 * `color`.
 */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      icon: { default: '💡' },
      color: { default: 'gray' },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-type': 'callout' }), 0]
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView)
  },

  addCommands() {
    return {
      setCallout:
        () =>
        ({ commands }) =>
          commands.wrapIn(this.name),
    }
  },
})
