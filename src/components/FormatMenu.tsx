import { useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useState } from 'react'
import { backgroundColor, COLORS, textColor } from '../colors'
import { blockLabel } from '../model'
import { referenceTargets } from '../operations'
import { useStore } from '../store'

/** Tipi di riga di un titolo: testo normale (0) o titolo di livello da 1 a 3. */
const LEVELS: [number, string, string][] = [
  [0, 'Text', 'Normal text'],
  [1, 'H1', 'Heading 1 (the largest)'],
  [2, 'H2', 'Heading 2'],
  [3, 'H3', 'Heading 3'],
]

/**
 * Menu che compare sopra il testo selezionato, come in Notion: grassetto,
 * corsivo, sottolineato, barrato, codice, link, colori e «togli la
 * formattazione». Con `levels` offre anche il tipo di riga (testo normale o
 * titolo, per i titoli dei blocchi); con `math` falso non offre le formule;
 * con `references` offre «Page», che trasforma il testo selezionato in un
 * riferimento a una pagina (vedi editor/Reference.ts).
 */
export function FormatMenu({
  editor,
  levels = false,
  math = true,
  references = false,
}: {
  editor: Editor
  levels?: boolean
  math?: boolean
  references?: boolean
}) {
  const [colorsOpen, setColorsOpen] = useState(false)
  const [pagesOpen, setPagesOpen] = useState(false)
  const [query, setQuery] = useState('')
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
      reference: e.isActive('reference'),
      level: [1, 2, 3].find((level) => e.isActive('heading', { level })) ?? 0,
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
    const href = prompt('Link address (empty to remove the link):', previous)
    if (href === null) return
    if (!href.trim()) chain().extendMarkRange('link').unsetLink().run()
    else chain().extendMarkRange('link').setLink({ href: href.trim() }).run()
  }

  return (
    <BubbleMenu editor={editor} className="format-menu" options={{ placement: 'top', offset: 8 }}>
      {levels &&
        LEVELS.map(([level, label, title]) =>
          button(
            label,
            title,
            state.level === level,
            () => (level === 0 ? chain().setParagraph().run() : chain().setHeading({ level: level as 1 | 2 | 3 }).run()),
            level === 3 ? 'format-menu__level format-menu__level--last' : 'format-menu__level',
          ),
        )}
      {button('B', 'Bold (Ctrl+B)', state.bold, () => chain().toggleBold().run(), 'format-menu__bold')}
      {button('i', 'Italic (Ctrl+I)', state.italic, () => chain().toggleItalic().run(), 'format-menu__italic')}
      {button('U', 'Underline (Ctrl+U)', state.underline, () => chain().toggleUnderline().run(), 'format-menu__underline')}
      {button('S', 'Strikethrough (Ctrl+Shift+S)', state.strike, () => chain().toggleStrike().run(), 'format-menu__strike')}
      {button('<>', 'Inline code (Ctrl+E)', state.code, () => chain().toggleCode().run(), 'format-menu__code')}
      {button('Link', 'Link to a web address', state.link, editLink)}
      {references && (
        <span className="format-menu__colors">
          {button(
            '↗ Page',
            'Refer to a page or a block of the notes',
            state.reference || pagesOpen,
            () => {
              setPagesOpen(!pagesOpen)
              setColorsOpen(false)
              setQuery('')
            },
          )}
          {pagesOpen && (
            <PagePicker
              query={query}
              onQuery={setQuery}
              referenced={state.reference}
              onPick={(id) => {
                chain().setReference(id).run()
                setPagesOpen(false)
              }}
              onRemove={() => {
                chain().unsetReference().run()
                setPagesOpen(false)
              }}
            />
          )}
        </span>
      )}
      {math &&
        button('√x', 'Turn into formula (Ctrl+Shift+E)', false, () => chain().selectionToMath().run(), 'format-menu__math')}
      <span className="format-menu__colors">
        {button(
          'A',
          'Text and background color',
          colorsOpen,
          () => {
            setColorsOpen(!colorsOpen)
            setPagesOpen(false)
          },
          'format-menu__color',
        )}
        {colorsOpen && (
          <div className="format-menu__palette" onMouseDown={(e) => e.preventDefault()}>
            <p className="format-menu__label">Text color</p>
            <button
              type="button"
              className={!state.color ? 'format-menu__swatch format-menu__swatch--active' : 'format-menu__swatch'}
              onClick={() => chain().unsetColor().run()}
            >
              <span className="format-menu__sample">A</span> Default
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
            <p className="format-menu__label">Background color</p>
            <button
              type="button"
              className={!state.background ? 'format-menu__swatch format-menu__swatch--active' : 'format-menu__swatch'}
              onClick={() => chain().unsetBackgroundColor().run()}
            >
              <span className="format-menu__sample">A</span> Default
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
                {c.label} background
              </button>
            ))}
          </div>
        )}
      </span>
      {button('✕', 'Remove formatting', false, () => chain().unsetAllMarks().run())}
    </BubbleMenu>
  )
}

/** Elenco delle pagine e dei blocchi con un titolo, con una casella per cercarli per titolo. */
function PagePicker({
  query,
  onQuery,
  referenced,
  onPick,
  onRemove,
}: {
  query: string
  onQuery: (query: string) => void
  referenced: boolean
  onPick: (id: string) => void
  onRemove: () => void
}) {
  const blocks = useStore((s) => s.blocks)
  const targets = referenceTargets({ blocks, links: {}, kinds: [] }, query)
  return (
    <div className="format-menu__palette format-menu__pages">
      <input
        className="format-menu__search"
        value={query}
        autoFocus
        placeholder="Search a page by title…"
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && targets[0]) {
            e.preventDefault()
            onPick(targets[0].id)
          }
        }}
      />
      {targets.length === 0 && <p className="format-menu__label">No pages with this title</p>}
      {targets.map((b) => (
        <button key={b.id} type="button" className="format-menu__swatch" onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(b.id)}>
          <span className="format-menu__sample">{b.icon || '↗'}</span> {blockLabel(b)}
        </button>
      ))}
      {referenced && (
        <button type="button" className="format-menu__swatch" onMouseDown={(e) => e.preventDefault()} onClick={onRemove}>
          <span className="format-menu__sample">✕</span> Remove the reference
        </button>
      )}
    </div>
  )
}
