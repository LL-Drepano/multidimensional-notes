import { mergeAttributes, Node } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      /** Mette i paragrafi selezionati dentro un callout. */
      setCallout: () => ReturnType
    }
  }
}

/** Disegno del callout nell'editor: l'icona (un clic la cambia) e il contenuto modificabile. */
function CalloutView({ node, updateAttributes }: NodeViewProps) {
  return (
    <NodeViewWrapper className={`callout callout--${node.attrs.color as string}`}>
      <button
        type="button"
        contentEditable={false}
        className="callout__icon"
        title="Cambia l'icona"
        onClick={() => {
          const icon = prompt("Emoji dell'icona (per esempio 💡, ⚠️, 📌):", node.attrs.icon as string)
          if (icon?.trim()) updateAttributes({ icon: icon.trim() })
        }}
      >
        {node.attrs.icon as string}
      </button>
      <NodeViewContent className="callout__content" />
    </NodeViewWrapper>
  )
}

/**
 * Callout, come in Notion: un riquadro colorato con un'icona, che contiene
 * altri elementi. Tiptap non ha un'estensione ufficiale per il callout:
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
