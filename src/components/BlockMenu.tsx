import { computePosition, flip, offset, shift } from '@floating-ui/dom'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { askConfirmation } from '../confirm'
import { blockLabel, type Block, type Link } from '../model'
import { useStore } from '../store'

/**
 * Menu di un blocco, aperto con un clic sulla maniglia «⠿» a sinistra del
 * titolo, come in Notion (richiesta dell'utente del 10 dicembre 2026): apre
 * il blocco come pagina, lo trasforma in gruppo o in blocco normale, lo toglie
 * dalla pagina, lo elimina. Si chiude con un clic fuori, con Esc o dopo una
 * scelta.
 */
export function BlockMenu({
  anchor,
  block,
  pageLink,
  group,
  onClose,
}: {
  anchor: RefObject<HTMLElement | null>
  block: Block
  pageLink?: Link
  group: boolean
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
          ? 'The blocks of the group stay linked to it, but are no longer shown here: open it as a page to see them'
          : 'The block becomes a group: it shows its blocks inside it and collapses to its title',
        () => store.setGroup(block.id, !group),
      )}
      {pageLink && item('Remove from this page', 'The block stays on its other pages', () => store.unlink(pageLink.id))}
      {item(
        'Delete',
        'Delete the block from every page',
        async () => {
          const inside = group ? ' The blocks of the group are not deleted.' : ''
          const message = `Delete “${blockLabel(block)}” from every page?${inside} You can undo with Ctrl+Z.`
          if (await askConfirmation(group ? 'Delete the group?' : 'Delete the block?', message, 'Delete'))
            store.deleteBlock(block.id)
        },
        'block-menu__danger',
      )}
    </div>
  )
}
