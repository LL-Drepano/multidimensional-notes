import { useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useState, type ReactNode } from 'react'
import { backgroundColor, COLORS, textColor } from '../colors'
import { activeBlockType, BLOCK_TYPES } from '../editor/blockTypes'
import { blockLabel } from '../model'
import { referenceTargets } from '../operations'
import { useStore } from '../store'

/** Tipi di riga di un titolo: testo normale (0) o titolo di livello da 1 a 3. */
const LEVELS: { level: 0 | 1 | 2 | 3; label: string; icon: string }[] = [
  { level: 0, label: 'Text', icon: 'T' },
  { level: 1, label: 'Heading 1', icon: 'H1' },
  { level: 2, label: 'Heading 2', icon: 'H2' },
  { level: 3, label: 'Heading 3', icon: 'H3' },
]

/** Riquadri che si aprono dai pulsanti del menu: uno alla volta. */
type Panel = 'types' | 'colors' | 'pages' | null

/** «Clear formatting»: una T con una piccola x accanto, a metà altezza (richiesta dell'utente). */
function ClearIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 3h8M6.5 3v10" />
      <path d="M10 6l4 4M14 6l-4 4" />
    </svg>
  )
}

/** Link a un indirizzo web: due anelli di una catena. */
function LinkIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M6.8 9.2a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4l-.8.8" />
      <path d="M9.2 6.8a2.8 2.8 0 0 0-4 0l-2 2a2.8 2.8 0 0 0 4 4l.8-.8" />
    </svg>
  )
}

/**
 * Menu che compare sopra il testo selezionato, come in Notion, su due righe
 * (richiesta dell'utente del 10 dicembre 2026). Prima riga: il tipo
 * dell'elemento («Text», un titolo, un elenco, una citazione, un callout, una
 * tabella…), che si cambia con un clic, poi grassetto, corsivo, sottolineato e
 * barrato. Seconda riga: colori del testo e dello sfondo, codice, formula,
 * link, riferimento a una pagina e «Clear formatting». Con `levels` (titoli
 * dei blocchi) i tipi sono solo il testo normale e i titoli di livello da 1 a
 * 3; con `math` falso non offre le formule; con `references` offre «Page»,
 * che trasforma il testo selezionato in un riferimento a una pagina (vedi
 * editor/Reference.ts).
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
  const [panel, setPanel] = useState<Panel>(null)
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
      type: activeBlockType(e).id,
      color: (e.getAttributes('textStyle').color as string | undefined) ?? '',
      background: (e.getAttributes('textStyle').backgroundColor as string | undefined) ?? '',
    }),
  })

  const chain = () => editor.chain().focus()
  const toggle = (which: Exclude<Panel, null>) => setPanel(panel === which ? null : which)
  const button = (label: ReactNode, title: string, active: boolean, run: () => void, className = '') => (
    <button
      type="button"
      title={title}
      aria-label={title}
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
    setPanel(null)
    const previous = (editor.getAttributes('link').href as string | undefined) ?? ''
    const href = prompt('Link address (empty to remove the link):', previous)
    if (href === null) return
    if (!href.trim()) chain().extendMarkRange('link').unsetLink().run()
    else chain().extendMarkRange('link').setLink({ href: href.trim() }).run()
  }

  const types = levels
    ? LEVELS.map((l) => ({
        id: l.level === 0 ? 'text' : `h${l.level}`,
        label: l.label,
        icon: l.icon,
        run: () => (l.level === 0 ? chain().setParagraph().run() : chain().setHeading({ level: l.level as 1 | 2 | 3 }).run()),
      }))
    : BLOCK_TYPES.filter((t) => t.turnInto).map((t) => ({
        id: t.id,
        label: t.label,
        icon: t.icon,
        run: () => (t.turn ?? t.apply)(chain()),
      }))
  const current = levels ? (state.level === 0 ? 'text' : `h${state.level}`) : state.type
  const currentLabel = types.find((t) => t.id === current)?.label ?? 'Text'

  return (
    <BubbleMenu editor={editor} className="format-menu" options={{ placement: 'top', offset: 8 }}>
      <div className="format-menu__row">
        <span className="format-menu__colors">
          {button(
            <>
              {currentLabel} <span className="format-menu__chevron">▾</span>
            </>,
            'Turn into another type of element',
            panel === 'types',
            () => toggle('types'),
            'format-menu__type',
          )}
          {panel === 'types' && (
            <div className="format-menu__palette" role="menu" onMouseDown={(e) => e.preventDefault()}>
              <p className="format-menu__label">Turn into</p>
              {types.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="menuitem"
                  className={t.id === current ? 'format-menu__swatch format-menu__swatch--active' : 'format-menu__swatch'}
                  onClick={() => {
                    t.run()
                    setPanel(null)
                  }}
                >
                  <span className="format-menu__sample">{t.icon}</span> {t.label}
                </button>
              ))}
            </div>
          )}
        </span>
        {button('B', 'Bold (Ctrl+B)', state.bold, () => chain().toggleBold().run(), 'format-menu__bold')}
        {button('i', 'Italic (Ctrl+I)', state.italic, () => chain().toggleItalic().run(), 'format-menu__italic')}
        {button('U', 'Underline (Ctrl+U)', state.underline, () => chain().toggleUnderline().run(), 'format-menu__underline')}
        {button('S', 'Strikethrough (Ctrl+Shift+S)', state.strike, () => chain().toggleStrike().run(), 'format-menu__strike')}
      </div>
      <div className="format-menu__row">
        <span className="format-menu__colors">
          {button(
            <>
              <span className="format-menu__a">A</span> <span className="format-menu__chevron">▾</span>
            </>,
            'Text and background color',
            panel === 'colors',
            () => toggle('colors'),
            'format-menu__color',
          )}
          {panel === 'colors' && (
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
        {button('<>', 'Mark as code (Ctrl+E)', state.code, () => chain().toggleCode().run(), 'format-menu__code')}
        {math && button('√x', 'Mark as equation (Ctrl+Shift+E)', false, () => chain().selectionToMath().run(), 'format-menu__math')}
        {button(<LinkIcon />, 'Add a link to a web address', state.link, editLink)}
        {references && (
          <span className="format-menu__colors">
            {button('↗', 'Refer to a page or a block of the notes', state.reference || panel === 'pages', () => {
              toggle('pages')
              setQuery('')
            })}
            {panel === 'pages' && (
              <PagePicker
                query={query}
                onQuery={setQuery}
                referenced={state.reference}
                onPick={(id) => {
                  chain().setReference(id).run()
                  setPanel(null)
                }}
                onRemove={() => {
                  chain().unsetReference().run()
                  setPanel(null)
                }}
              />
            )}
          </span>
        )}
        {button(<ClearIcon />, 'Clear formatting', false, () => chain().unsetAllMarks().run())}
      </div>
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
