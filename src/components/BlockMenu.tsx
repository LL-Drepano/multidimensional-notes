import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { askConfirmation } from '../confirm'
import { blockLabel, type Block, type Id, type Link } from '../model'
import { linksOfTopic, showsBlocksSomewhere } from '../operations'
import { useStore } from '../store'
import { Switch } from './Switch'

/**
 * Menu di un blocco, aperto con un clic sulla maniglia «⠿» a sinistra del
 * titolo, come in Notion (richiesta dell'utente del 10 dicembre 2026): apre
 * il blocco come pagina, lo toglie dalla pagina, lo elimina. Si chiude con un
 * clic fuori, con Esc o dopo una scelta. «Remove from this page» toglie il
 * blocco dalla pagina e dai blocchi della pagina che lo contengono (`outer`),
 * perché un blocco mostrato dentro un altro è collegato anche alla pagina;
 * la libreria Rust toglie dalla pagina anche i blocchi che il blocco vi
 * mostrava dentro di sé. «Delete» non si può premere se il blocco contiene
 * altri blocchi (richiesta dell'utente del 16 dicembre 2026). Gli
 * interruttori «Has title» e «Has page text» (richiesta dell'utente del 12
 * dicembre 2026) nascondono il titolo o il testo del blocco; almeno uno dei
 * due resta acceso, e un blocco che mostra i suoi blocchi in una pagina
 * mostra sempre il titolo. L'interruttore «Show its blocks here» (richiesta
 * dell'utente del 16 dicembre 2026, al posto di «Turn into group») vale solo
 * nella pagina aperta: è quello del collegamento del blocco alla pagina
 * (`placeLink`). «Add icon», o «Edit icon» se il blocco ha già un'icona
 * (richiesta dell'utente del 14 dicembre 2026), apre la scelta dell'icona
 * sotto il titolo; c'è solo se il titolo si vede (`onIcon`).
 */
export function BlockMenu({
  anchor,
  block,
  pageLink,
  placeLink,
  outer,
  onIcon,
  onClose,
}: {
  anchor: RefObject<HTMLElement | null>
  block: Block
  pageLink?: Link
  /** Collegamento del blocco alla pagina aperta, che contiene il suo interruttore «Show its blocks here». */
  placeLink?: Link
  /** Pagina e blocchi che contengono la scheda, dalla pagina al blocco più interno. */
  outer: Id[]
  /** Apre la scelta dell'icona del blocco. */
  onIcon?: () => void
  onClose: () => void
}) {
  const menu = useRef<HTMLDivElement>(null)
  const store = useStore.getState()
  const data = { blocks: store.blocks, links: store.links, kinds: store.kinds }
  const showsBlocks = !!placeLink?.showBlocks
  // Un blocco che mostra i suoi blocchi in una pagina mostra sempre il titolo.
  const titleNeeded = showsBlocksSomewhere(data, block.id)
  // Un blocco che contiene altri blocchi non si elimina (16 dicembre 2026).
  const hasBlocks = linksOfTopic(data, block.id).length > 0

  // Il menu va sotto la maniglia, o sopra se sotto non c'è spazio nella finestra.
  useLayoutEffect(() => {
    if (!anchor.current || !menu.current) return
    const element = menu.current
    void computePosition(anchor.current, element, {
      placement: 'bottom-start',
      strategy: 'fixed',
      middleware: [offset(4), flip(), shift({ padding: 8 })],
    }).then(({ x, y }) => Object.assign(element.style, { left: `${x}px`, top: `${y}px` }))
  }, [anchor])

  useEffect(() => {
    const outside = (e: MouseEvent) => {
      const target = e.target as Node
      if (!menu.current?.contains(target) && !anchor.current?.contains(target)) onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', outside)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [anchor, onClose])

  const item = (label: string, title: string, run: () => void, className = '', note = '') => (
    <button
      type="button"
      role="menuitem"
      title={title}
      disabled={!!note}
      className={`slash-menu__item ${className}`}
      onClick={() => {
        onClose()
        run()
      }}
    >
      {label}
      {note && <span className="block-menu__note">{note}</span>}
    </button>
  )

  return (
    <div ref={menu} className="turn-into block-menu" role="menu">
      {item('Open as a page', 'Open the block as a page', () => store.open(block.id))}
      {onIcon &&
        item(
          block.icon ? 'Edit icon' : 'Add icon',
          'Choose the icon shown before the title of the block and on its page',
          onIcon,
        )}
      <div className="block-menu__line" role="separator" />
      <Switch
        label="Has title"
        title={
          block.showTitle && titleNeeded
            ? 'This block shows its blocks on a page, so its title must stay visible'
            : block.showTitle && !block.showText
              ? 'The text of this block is hidden, so its title must stay visible'
              : 'When off, the block shows only its text, always open, like the text of a page; the title stays saved and is still the name of the block'
        }
        on={block.showTitle}
        disabled={block.showTitle && (titleNeeded || !block.showText)}
        onChange={(on) => store.setShowTitle(block.id, on)}
      />
      <Switch
        label="Has page text"
        title={
          block.showText && !block.showTitle
            ? 'The title of this block is hidden, so its text must stay visible'
            : 'Show the text of the block under its title; when hidden, the text stays saved'
        }
        on={block.showText}
        disabled={block.showText && !block.showTitle}
        onChange={(on) => store.setShowText(block.id, on)}
      />
      {placeLink && (
        <Switch
          label="Show its blocks here"
          title={
            !block.showTitle && !showsBlocks
              ? 'Turn on “Has title” first: a block that shows its blocks must show its title'
              : showsBlocks
                ? 'Only on this page: when off, the block shows only its title and text here, and the blocks it shows inside itself leave this page'
                : 'Only on this page: show inside the block, indented, the blocks it contains, like a group'
          }
          on={showsBlocks}
          disabled={!block.showTitle && !showsBlocks}
          onChange={(on) => store.setShowBlocks(placeLink.id, on)}
        />
      )}
      <div className="block-menu__line" role="separator" />
      {pageLink &&
        item(
          'Remove from this page',
          'The block stays on its other pages; the blocks it shows inside itself here leave this page too',
          () => store.removeFromPage(block.id, [...new Set([...outer, pageLink.topicId])]),
        )}
      {item(
        'Delete',
        hasBlocks ? 'A block that contains other blocks cannot be deleted' : 'Delete the block from every page',
        async () => {
          const message = `Delete “${blockLabel(block)}” from every page? You can undo with Ctrl+Z.`
          if (await askConfirmation('Delete the block?', message, 'Delete')) store.deleteBlock(block.id)
        },
        'block-menu__danger',
        hasBlocks ? 'Remove the blocks it contains first' : '',
      )}
    </div>
  )
}
