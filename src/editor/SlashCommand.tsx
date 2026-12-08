import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { Extension } from '@tiptap/core'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { forwardRef, useImperativeHandle, useState } from 'react'
import { filterBlockTypes, type BlockType } from './blockTypes'

interface ListHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean
}

/** Elenco dei tipi di elemento che compare scrivendo «/». */
const SlashList = forwardRef<ListHandle, SuggestionProps<BlockType>>(function SlashList(props, ref) {
  const [selected, setSelected] = useState(0)
  const [query, setQuery] = useState(props.query)
  // Quando cambia il testo scritto dopo «/», torna in cima all'elenco.
  if (query !== props.query) {
    setQuery(props.query)
    setSelected(0)
  }
  const choose = (i: number) => {
    const item = props.items[i]
    if (item) props.command(item)
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (!props.items.length) return false
      if (event.key === 'ArrowDown') {
        setSelected((selected + 1) % props.items.length)
        return true
      }
      if (event.key === 'ArrowUp') {
        setSelected((selected + props.items.length - 1) % props.items.length)
        return true
      }
      if (event.key === 'Enter') {
        choose(selected)
        return true
      }
      return false
    },
  }))

  if (!props.items.length) return <div className="slash-menu slash-menu--empty">Nessun elemento</div>
  return (
    <div className="slash-menu" role="listbox">
      <p className="slash-menu__label">Elementi</p>
      {props.items.map((item, i) => (
        <button
          key={item.id}
          type="button"
          role="option"
          aria-selected={i === selected}
          className={i === selected ? 'slash-menu__item slash-menu__item--selected' : 'slash-menu__item'}
          onMouseEnter={() => setSelected(i)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => choose(i)}
        >
          <span className="slash-menu__icon">{item.icon}</span>
          {item.label}
        </button>
      ))}
    </div>
  )
})

/** Mette l'elenco sotto il cursore; se sotto non c'è spazio, sopra. */
export function place(element: HTMLElement, rect: DOMRect | null | undefined) {
  if (!rect) return
  const anchor = { getBoundingClientRect: () => rect }
  void computePosition(anchor, element, {
    placement: 'bottom-start',
    strategy: 'fixed',
    middleware: [offset(6), flip(), shift({ padding: 8 })],
  }).then(({ x, y }) => Object.assign(element.style, { left: `${x}px`, top: `${y}px` }))
}

/**
 * Menu «/», come in Notion: scrivendo «/» compare l'elenco dei tipi di
 * elemento; il testo scritto dopo «/» filtra l'elenco; Invio o un clic
 * trasformano il paragrafo, oppure inseriscono l'elemento.
 */
export const SlashCommand = Extension.create({
  name: 'slashCommand',

  addProseMirrorPlugins() {
    return [
      Suggestion<BlockType>({
        editor: this.editor,
        char: '/',
        // Come in Notion il menu resta aperto anche dopo uno spazio («/formula nella riga»),
        // finché il testo scritto dopo «/» corrisponde a qualche elemento.
        allowSpaces: true,
        allow: ({ state, range }) => {
          const query = state.doc.textBetween(range.from + 1, range.to)
          return !query.includes(' ') || filterBlockTypes(query).length > 0
        },
        items: ({ query }) => filterBlockTypes(query),
        command: ({ editor, range, props }) => {
          props.apply(editor.chain().focus().deleteRange(range))
        },
        render: () => {
          let renderer: ReactRenderer<ListHandle, SuggestionProps<BlockType>> | null = null
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(SlashList, { props, editor: props.editor })
              const element = renderer.element as HTMLElement
              element.style.position = 'fixed'
              element.style.zIndex = '50'
              document.body.appendChild(element)
              place(element, props.clientRect?.())
            },
            onUpdate: (props) => {
              renderer?.updateProps(props)
              if (renderer) place(renderer.element as HTMLElement, props.clientRect?.())
            },
            onKeyDown: (props) => {
              if (props.event.key === 'Escape') {
                renderer?.destroy()
                renderer?.element.remove()
                renderer = null
                return true
              }
              return renderer?.ref?.onKeyDown(props) ?? false
            },
            onExit: () => {
              renderer?.element.remove()
              renderer?.destroy()
              renderer = null
            },
          }
        },
      }),
    ]
  },
})
