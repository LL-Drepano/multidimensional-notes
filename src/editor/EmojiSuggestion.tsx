import { Extension, InputRule } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { ReactRenderer } from '@tiptap/react'
import Suggestion, { type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { forwardRef, useImperativeHandle, useState } from 'react'
import { emojiOf, searchEmojis, type EmojiItem } from '../emoji'
import { place } from './SlashCommand'

interface ListHandle {
  onKeyDown: (props: SuggestionKeyDownProps) => boolean
}

/** Elenco delle emoji che compare scrivendo «:» e almeno due lettere. */
const EmojiList = forwardRef<ListHandle, SuggestionProps<EmojiItem>>(function EmojiList(props, ref) {
  const [selected, setSelected] = useState(0)
  const [query, setQuery] = useState(props.query)
  if (query !== props.query) {
    setQuery(props.query)
    setSelected(0)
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
        props.command(props.items[selected])
        return true
      }
      return false
    },
  }))

  if (!props.items.length) return null
  return (
    <div className="slash-menu emoji-menu" role="listbox">
      {props.items.map((item, i) => (
        <button
          key={item.emoji + item.name}
          type="button"
          role="option"
          aria-selected={i === selected}
          className={i === selected ? 'slash-menu__item slash-menu__item--selected' : 'slash-menu__item'}
          onMouseEnter={() => setSelected(i)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => props.command(item)}
        >
          <span className="emoji-menu__emoji">{item.emoji}</span>
          {item.shortcodes[0] ?? item.name}
        </button>
      ))}
    </div>
  )
})

/**
 * Emoji come in Notion (passo 4.7): scrivendo «:» e il nome inglese
 * dell'emoji, per esempio «:fire», compare l'elenco delle emoji che
 * corrispondono; scrivendo il nome intero fra due «:», per esempio
 * «:fire:», l'emoji compare subito. L'emoji entra nel testo come carattere.
 */
export const EmojiSuggestion = Extension.create({
  name: 'emojiSuggestion',

  addInputRules() {
    return [
      new InputRule({
        find: /:([a-z0-9_+-]+):$/,
        handler: ({ state, range, match }) => {
          const emoji = emojiOf(match[1])
          if (!emoji) return null
          state.tr.insertText(emoji, range.from, range.to)
        },
      }),
    ]
  },

  addProseMirrorPlugins() {
    return [
      Suggestion<EmojiItem>({
        editor: this.editor,
        pluginKey: new PluginKey('emojiSuggestion'),
        char: ':',
        // «10:30» e «nota:» non aprono l'elenco: prima dei due punti ci vuole uno spazio, e dopo due lettere.
        items: ({ query }) => (query.length < 2 ? [] : searchEmojis(query)),
        command: ({ editor, range, props }) => {
          editor.chain().focus().deleteRange(range).insertContent(props.emoji).run()
        },
        render: () => {
          let renderer: ReactRenderer<ListHandle, SuggestionProps<EmojiItem>> | null = null
          return {
            onStart: (props) => {
              renderer = new ReactRenderer(EmojiList, { props, editor: props.editor })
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
