import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { askConfirmation } from '../confirm'
import { blockLabel, type Block, type Id, type Link } from '../model'
import { useStore } from '../store'
import { Switch } from './Switch'

/**
 * Menu di un blocco, aperto con un clic sulla maniglia «⠿» a sinistra del
 * titolo, come in Notion (richiesta dell'utente del 10 dicembre 2026): apre
 * il blocco come pagina, lo trasforma in gruppo o in blocco normale, lo toglie
 * dalla pagina, lo elimina. Si chiude con un clic fuori, con Esc o dopo una
 * scelta. «Remove from this page» toglie il blocco dalla pagina e dai gruppi
 * della pagina che lo contengono (`outer`), perché un blocco dentro un
 * gruppo è collegato anche alla pagina del gruppo. Gli interruttori «Has
 * title» e «Has page text» (richiesta dell'utente del 12 dicembre 2026)
 * nascondono il titolo o il testo del blocco; almeno uno dei due resta
 * acceso, e i gruppi mostrano sempre il titolo. «Add icon», o «Edit icon» se
 * il blocco ha già un'icona (richiesta dell'utente del 14 dicembre 2026), apre
 * la scelta dell'icona sotto il titolo; c'è solo se il titolo si vede (`onIcon`).
 */
export function BlockMenu({
  anchor,
  block,
  pageLink,
  outer,
  group,
  onIcon,
  onClose,
}: {
  anchor: RefObject<HTMLElement | null>
  block: Block
  pageLink?: Link
  /** Pagina e gruppi che contengono la scheda, dalla pagina al gruppo più interno. */
  outer: Id[]
  group: boolean
  /** Apre la scelta dell'icona del blocco. */
  onIcon?: () => void
  onClose: () => void
}) {
  const menu = useRef<HTMLDivElement>(null)
  const store = useStore.getState()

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

  const item = (label: string, title: string, run: () => void, className = '') => (
    <button
      type="button"
      role="menuitem"
      title={title}
      className={`slash-menu__item ${className}`}
      onClick={() => {
        onClose()
        run()
      }}
    >
      {label}
    </button>
  )

  return (
    <div ref={menu} className="turn-into block-menu" role="menu">
      {item('Open as a page', 'Open the block as a page', () => store.open(block.id))}
      {item(
        group ? 'Turn into normal block' : 'Turn into group',
        group
          ? 'The blocks of the group stay linked to it and to this page, where they then appear one by one'
          : 'The block becomes a group: it shows its blocks inside it and collapses to its title',
        () => store.setGroup(block.id, !group),
      )}
      {onIcon &&
        item(
          block.icon ? 'Edit icon' : 'Add icon',
          'Choose the icon shown before the title of the block and on its page',
          onIcon,
        )}
      <div className="block-menu__line" role="separator" />
      {!group && (
        <Switch
          label="Has title"
          title={
            block.showTitle && !block.showText
              ? 'The text of this block is hidden, so its title must stay visible'
              : 'When off, the block shows only its text, always open, like the text of a page; the title stays saved and is still the name of the block'
          }
          on={block.showTitle}
          disabled={block.showTitle && !block.showText}
          onChange={(on) => store.setShowTitle(block.id, on)}
        />
      )}
      <Switch
        label="Has page text"
        title={
          block.showText && !block.showTitle
            ? 'The title of this block is hidden, so its text must stay visible'
            : 'Show the text of the block under its title; when hidden, the text stays saved'
        }
        on={block.showText}
        disabled={block.showText && !block.showTitle && !group}
        onChange={(on) => store.setShowText(block.id, on)}
      />
      <div className="block-menu__line" role="separator" />
      {pageLink &&
        item('Remove from this page', 'The block stays on its other pages', () =>
          store.removeFromPage(block.id, [...new Set([...outer, pageLink.topicId])]),
        )}
      {item(
        'Delete',
        'Delete the block from every page',
        async () => {
          const inside = group ? ' The blocks of the group are not deleted: they stay on the pages of the group.' : ''
          const message = `Delete “${blockLabel(block)}” from every page?${inside} You can undo with Ctrl+Z.`
          if (await askConfirmation(group ? 'Delete the group?' : 'Delete the block?', message, 'Delete'))
            store.deleteBlock(block.id)
        },
        'block-menu__danger',
      )}
    </div>
  )
}
