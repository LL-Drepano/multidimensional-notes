import { useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useState } from 'react'
import { backgroundColor, COLORS, textColor } from '../colors'

/**
 * Menu che compare sopra il testo selezionato, come in Notion: grassetto,
 * corsivo, sottolineato, barrato, codice, link, colori e «togli la
 * formattazione».
 */
export function FormatMenu({ editor }: { editor: Editor }) {
  const [colorsOpen, setColorsOpen] = useState(false)
  // Lo stato dei pulsanti si aggiorna quando cambia la selezione.
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      color: (e.getAttributes('textStyle').color as string | undefined) ?? '',
      background: (e.getAttributes('textStyle').backgroundColor as string | undefined) ?? '',
    }),
  })

  const chain = () => editor.chain().focus()
  const button = (label: string, title: string, active: boolean, run: () => void, className = '') => (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      className={`format-menu__button ${className}${active ? ' format-menu__button--active' : ''}`}
      // Il clic non deve togliere la selezione dall'editor.
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
    >
      {label}
    </button>
  )

  const editLink = () => {
    const previous = (editor.getAttributes('link').href as string | undefined) ?? ''
    const href = prompt('Indirizzo del link (vuoto per togliere il link):', previous)
    if (href === null) return
    if (!href.trim()) chain().extendMarkRange('link').unsetLink().run()
    else chain().extendMarkRange('link').setLink({ href: href.trim() }).run()
  }

  return (
    <BubbleMenu editor={editor} className="format-menu" options={{ placement: 'top', offset: 8 }}>
      {button('B', 'Grassetto (Ctrl+B)', state.bold, () => chain().toggleBold().run(), 'format-menu__bold')}
      {button('i', 'Corsivo (Ctrl+I)', state.italic, () => chain().toggleItalic().run(), 'format-menu__italic')}
      {button('U', 'Sottolineato (Ctrl+U)', state.underline, () => chain().toggleUnderline().run(), 'format-menu__underline')}
      {button('S', 'Barrato (Ctrl+Maiusc+S)', state.strike, () => chain().toggleStrike().run(), 'format-menu__strike')}
      {button('<>', 'Codice dentro la riga (Ctrl+E)', state.code, () => chain().toggleCode().run(), 'format-menu__code')}
      {button('Link', 'Link', state.link, editLink)}
      {button('√x', 'Trasforma in formula (Ctrl+Maiusc+E)', false, () => chain().selectionToMath().run(), 'format-menu__math')}
      <span className="format-menu__colors">
        {button('A', 'Colore del testo e dello sfondo', colorsOpen, () => setColorsOpen(!colorsOpen), 'format-menu__color')}
        {colorsOpen && (
          <div className="format-menu__palette" onMouseDown={(e) => e.preventDefault()}>
            <p className="format-menu__label">Colore del testo</p>
            <button
              type="button"
              className={!state.color ? 'format-menu__swatch format-menu__swatch--active' : 'format-menu__swatch'}
              onClick={() => chain().unsetColor().run()}
            >
              <span className="format-menu__sample">A</span> Predefinito
            </button>
            {COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                className={state.color === textColor(c.name) ? 'format-menu__swatch format-menu__swatch--active' : 'format-menu__swatch'}
                onClick={() => chain().setColor(textColor(c.name)).run()}
              >
                <span className="format-menu__sample" style={{ color: textColor(c.name) }}>
                  A
                </span>{' '}
                {c.label}
              </button>
            ))}
            <p className="format-menu__label">Colore di sfondo</p>
            <button
              type="button"
              className={!state.background ? 'format-menu__swatch format-menu__swatch--active' : 'format-menu__swatch'}
              onClick={() => chain().unsetBackgroundColor().run()}
            >
              <span className="format-menu__sample">A</span> Predefinito
            </button>
            {COLORS.map((c) => (
              <button
                key={c.name}
                type="button"
                className={
                  state.background === backgroundColor(c.name) ? 'format-menu__swatch format-menu__swatch--active' : 'format-menu__swatch'
                }
                onClick={() => chain().setBackgroundColor(backgroundColor(c.name)).run()}
              >
                <span className="format-menu__sample" style={{ background: backgroundColor(c.name) }}>
                  A
                </span>{' '}
                Sfondo {c.label.toLowerCase()}
              </button>
            ))}
          </div>
        )}
      </span>
      {button('✕', 'Togli la formattazione', false, () => chain().unsetAllMarks().run())}
    </BubbleMenu>
  )
}
