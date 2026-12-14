import { isTextSelection } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { backgroundColor, COLORS, textColor } from '../colors'
import { activeBlockType, BLOCK_TYPES } from '../editor/blockTypes'
import { selectsImage } from '../editor/Image'
import { blockLabel } from '../model'
import { referenceTargets } from '../operations'
import { useStore } from '../store'
import { BlockIcon } from './BlockIcon'

/** Tipi di riga di un titolo: testo normale (0) o titolo di livello da 1 a 3. */
const LEVELS: { level: 0 | 1 | 2 | 3; label: string; icon: string }[] = [
  { level: 0, label: 'Normal text', icon: 'T' },
  { level: 1, label: 'Heading 1', icon: 'H1' },
  { level: 2, label: 'Heading 2', icon: 'H2' },
  { level: 3, label: 'Heading 3', icon: 'H3' },
]

/** Riquadri che si aprono dai pulsanti del menu: uno alla volta. */
type Panel = 'types' | 'colors' | 'pages' | null

/** Attributi comuni delle icone: tratto sottile con le estremità arrotondate, come in Notion. */
const ICON = {
  width: 16,
  height: 16,
  viewBox: '0 0 16 16',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.3,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

/** «Clear formatting»: una T con una piccola x accanto, nella metà bassa (come in Notion). */
function ClearIcon() {
  return (
    <svg {...ICON}>
      <path d="M2.5 3.5h8M6.5 3.5v9" />
      <path d="M10.5 9.5l3 3M13.5 9.5l-3 3" />
    </svg>
  )
}

/** Link a un indirizzo web: due anelli di una catena. */
function LinkIcon() {
  return (
    <svg {...ICON}>
      <path d="M6.8 9.2a2.8 2.8 0 0 0 4 0l2-2a2.8 2.8 0 0 0-4-4l-.8.8" />
      <path d="M9.2 6.8a2.8 2.8 0 0 0-4 0l-2 2a2.8 2.8 0 0 0 4 4l.8-.8" />
    </svg>
  )
}

/** Codice: «</>». */
function CodeIcon() {
  return (
    <svg {...ICON}>
      <path d="M5 4.5L1.8 8 5 11.5M11 4.5L14.2 8 11 11.5M9.2 3.5l-2.4 9" />
    </svg>
  )
}

/** Formula: una radice quadrata con una x. */
function MathIcon() {
  return (
    <svg {...ICON}>
      <path d="M1.5 9l1.6-.8 2.2 4.8L8.2 2.5h6" />
      <path d="M9.5 7.5l3.5 4M13 7.5l-3.5 4" />
    </svg>
  )
}

/** Riferimento a una pagina o a un blocco: una freccia verso l'alto a destra. */
function PageIcon() {
  return (
    <svg {...ICON}>
      <path d="M5 11l6-6M6 5h5v5" />
      <path d="M8.5 2.5h-5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-5" opacity="0.55" />
    </svg>
  )
}

/** Freccia «›» della riga del tipo, che apre l'elenco dei tipi. */
function ChevronIcon() {
  return (
    <svg {...ICON} width={14} height={14}>
      <path d="M6 3.5L10.5 8 6 12.5" />
    </svg>
  )
}

/**
 * Menu che compare sopra il testo selezionato, uguale a quello di Notion
 * (richieste dell'utente del 10 dicembre 2026, con un'immagine di Notion come
 * riferimento). In alto, su una riga larga quanto il menu, il tipo
 * dell'elemento con la sua icona («Normal text», un titolo, un elenco, una
 * citazione, un callout, una tabella…): un clic apre l'elenco dei tipi a
 * destra. Sotto una linea sottile, due righe di icone: colori del testo e
 * dello sfondo, grassetto, corsivo, sottolineato, «Clear formatting»; link,
 * barrato, codice, formula e riferimento a una pagina. Le icone si dividono
 * in due righe (richiesta dell'utente dell'11 dicembre 2026): 5 e 5 nel
 * testo; nei titoli, che non hanno la formula, 5 e 4 dal 14 dicembre 2026,
 * quando vi si sono aggiunti i riferimenti (prima 4 e 4), così ogni icona
 * sta nello stesso posto nei due menu. Con `levels` (titoli dei blocchi) i tipi sono
 * solo il testo normale e i titoli di livello da 1 a 3; con `math` falso non
 * offre le formule; con `references` offre il riferimento a una pagina (vedi
 * editor/Reference.ts).
 *
 * Il menu si chiude quando si clicca fuori dal menu e dall'editor, o quando il
 * cursore esce dall'editor senza entrare nel menu. Il menu di Tiptap da solo
 * non basta: dopo un clic su un pulsante del menu ignora l'uscita successiva
 * dall'editor, e i menu restavano aperti uno sopra l'altro.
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
  const menu = useRef<HTMLDivElement>(null)
  const pluginKey = useMemo(() => new PluginKey('formatMenu'), [])

  // Chiusura del menu con un clic fuori o quando il cursore esce dall'editor (vedi sopra).
  useEffect(() => {
    const hide = () => {
      setPanel(null)
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(pluginKey, 'hide'))
    }
    const visible = () => !!menu.current?.isConnected && !editor.isDestroyed
    const outside = (e: MouseEvent) => {
      const target = e.target as Node
      if (visible() && !menu.current?.contains(target) && !editor.view.dom.contains(target)) hide()
    }
    const blur = () =>
      setTimeout(() => {
        if (visible() && !editor.view.hasFocus() && !menu.current?.contains(document.activeElement)) hide()
      })
    document.addEventListener('mousedown', outside, true)
    editor.on('blur', blur)
    return () => {
      document.removeEventListener('mousedown', outside, true)
      editor.off('blur', blur)
    }
  }, [editor, pluginKey])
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
  const currentType = types.find((t) => t.id === current) ?? types[0]
  const currentLabel = currentType.label
  const currentIcon = currentType.icon
  // Icone della griglia: le otto fisse, più formula e riferimento se ci sono.
  const columns = Math.ceil((8 + (math ? 1 : 0) + (references ? 1 : 0)) / 2)

  return (
    <BubbleMenu
      ref={menu}
      editor={editor}
      pluginKey={pluginKey}
      // Come il controllo predefinito di Tiptap, ma senza le immagini selezionate.
      shouldShow={({ editor: e, element, view, state, from, to }) => {
        const { selection } = state
        const emptyText = !state.doc.textBetween(from, to).length && isTextSelection(selection)
        const focused = view.hasFocus() || element.contains(document.activeElement)
        return focused && !selection.empty && !emptyText && e.isEditable && !selectsImage(state)
      }}
      className="format-menu"
      options={{ placement: 'top', offset: 8, onHide: () => setPanel(null) }}
    >
      <div className="format-menu__colors format-menu__type-box">
        <button
          type="button"
          title="Turn into another type of element"
          aria-label="Turn into another type of element"
          aria-expanded={panel === 'types'}
          className={`format-menu__type${panel === 'types' ? ' format-menu__type--open' : ''}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggle('types')}
        >
          <span className="format-menu__type-icon">{currentIcon}</span>
          <span className="format-menu__type-label">{currentLabel}</span>
          <ChevronIcon />
        </button>
        {panel === 'types' && (
          <div className="format-menu__palette format-menu__palette--side" role="menu" onMouseDown={(e) => e.preventDefault()}>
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
      </div>
      <div className="format-menu__grid" style={{ gridTemplateColumns: `repeat(${columns}, 2.1rem)` }}>
        <span className="format-menu__colors">
          {button(<span className="format-menu__a">A</span>, 'Text and background color', panel === 'colors', () => toggle('colors'))}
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
        {button('B', 'Bold (Ctrl+B)', state.bold, () => chain().toggleBold().run(), 'format-menu__bold')}
        {button('I', 'Italic (Ctrl+I)', state.italic, () => chain().toggleItalic().run(), 'format-menu__italic')}
        {button('U', 'Underline (Ctrl+U)', state.underline, () => chain().toggleUnderline().run(), 'format-menu__underline')}
        {button(<ClearIcon />, 'Clear formatting', false, () => chain().unsetAllMarks().run())}
        {button(<LinkIcon />, 'Add a link to a web address', state.link, editLink)}
        {button('S', 'Strikethrough (Ctrl+Shift+S)', state.strike, () => chain().toggleStrike().run(), 'format-menu__strike')}
        {button(<CodeIcon />, 'Mark as code (Ctrl+E)', state.code, () => chain().toggleCode().run())}
        {math && button(<MathIcon />, 'Mark as equation (Ctrl+Shift+E)', false, () => chain().selectionToMath().run())}
        {references && (
          <span className="format-menu__colors">
            {button(<PageIcon />, 'Refer to a page or a block of the notes', state.reference || panel === 'pages', () => {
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
          <BlockIcon icon={b.icon || '↗'} className="format-menu__sample" /> {blockLabel(b)}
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
