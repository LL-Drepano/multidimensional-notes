import { Extension } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { forwardRef, useImperativeHandle, useState } from 'react'
import { blockLabel, type Block } from '../model'
import { referenceTargets } from '../operations'
import { useStore } from '../store'
import { BlockIcon } from '../components/BlockIcon'
import { place } from './SlashCommand'

interface ListHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean
}

/** Elenco delle pagine e dei blocchi con un titolo che compare scrivendo «[[». */
const ReferenceList = forwardRef<ListHandle, SuggestionProps<Block>>(function ReferenceList(props, ref) {
  const [selected, setSelected] = useState(0)
  const [query, setQuery] = useState(props.query)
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
      if (event.key === 'Enter' || event.key === 'Tab') {
        choose(selected)
        return true
      }
      return false
    },
  }))

  if (!props.items.length) return <div className="slash-menu slash-menu--empty">No pages with this title</div>
  return (
    <div className="slash-menu" role="listbox">
      <p className="slash-menu__label">Refer to a page</p>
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
          <BlockIcon icon={item.icon || '↗'} className="slash-menu__icon" />
          {blockLabel(item)}
        </button>
      ))}
    </div>
  )
})

/**
 * «[[» seguito da una parte del titolo apre l'elenco delle pagine e dei
 * blocchi con un titolo; la scelta inserisce il titolo come riferimento a
 * quel blocco (vedi Reference.ts), che poi si può riscrivere.
 */
export const ReferenceSuggestion = Extension.create({
  name: 'referenceSuggestion',

  addProseMirrorPlugins() {
    return [
      Suggestion<Block>({
        pluginKey: new PluginKey('referenceSuggestion'),
        editor: this.editor,
        char: '[[',
        allowSpaces: true,
        items: ({ query }) => referenceTargets(useStore.getState(), query),
        command: ({ editor, range, props }) => {
          editor
            .chain()
            .focus()
            .deleteRange(range)
            .insertContent([
              { type: 'text', text: blockLabel(props), marks: [{ type: 'reference', attrs: { id: props.id } }] },
              { type: 'text', text: ' ' },
            ])
            .run()
        },
        render: () => {
          let renderer: ReactRenderer<ListHandle, SuggestionProps<Block>> | null = null
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(ReferenceList, { props, editor: props.editor })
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
