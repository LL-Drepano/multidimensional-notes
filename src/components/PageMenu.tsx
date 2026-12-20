import { useEffect, useRef, useState } from 'react'
import { askConfirmation } from '../confirm'
import { blockLabel, EMPTY_RULE, type Block } from '../model'
import { linksOfTopic } from '../operations'
import { useStore } from '../store'
import { FONTS } from '../theme'
import { Switch } from './Switch'

/**
 * Menu «⋯» di una pagina: carattere, testo e grafo della pagina (richiesta
 * dell'utente del 10 dicembre 2026), barra laterale e pagina dinamica.
 * «Delete» (richiesta dell'utente del 20 dicembre 2026: prima una pagina si
 * eliminava solo dal menu di «⠿» in un'altra pagina, e una pagina che non
 * compariva in nessun'altra pagina non si eliminava) funziona come quello del
 * menu del blocco: conferma, Ctrl+Z, e non si può premere se la pagina
 * contiene altri blocchi. Lo store apre poi un'altra pagina fissata.
 */
export function PageMenu({ page }: { page: Block }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const store = useStore.getState()
  // Una pagina che contiene altri blocchi non si elimina (come in BlockMenu.tsx).
  const hasBlocks = linksOfTopic({ blocks: store.blocks, links: store.links, kinds: store.kinds }, page.id).length > 0

  // Un clic fuori dal menu lo chiude.
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  return (
    <div className="menu" ref={box}>
      <button type="button" className="icon-button" title="Page options" aria-expanded={open} onClick={() => setOpen(!open)}>
        ⋯
      </button>
      {open && (
        <div className="menu__panel" role="menu">
          <p className="menu__label">Font</p>
          <div className="menu__fonts">
            {FONTS.map((f) => (
              <button
                key={f.value}
                type="button"
                className={`menu__font font-${f.value || 'default'}${page.font === f.value ? ' menu__font--active' : ''}`}
                onClick={() => store.setFont(page.id, f.value)}
              >
                <span className="menu__font-sample">Ag</span>
                {f.label}
              </button>
            ))}
          </div>
          <Switch
            label="Has page text"
            title={
              page.showText && !page.showTitle
                ? 'The title of this block is hidden in the pages where it appears, so its text must stay visible'
                : 'Show the text of the page under its title; when hidden, the text stays saved'
            }
            on={page.showText}
            disabled={page.showText && !page.showTitle}
            onChange={(on) => store.setShowText(page.id, on)}
          />
          <Switch
            label="Show page graph"
            title="Show a small graph with the page, its blocks and the pages they are linked to"
            on={page.showGraph}
            onChange={(on) => store.setShowGraph(page.id, on)}
          />
          <Switch
            label="Pinned in the sidebar"
            title="Show the page in the sidebar"
            on={page.pinned}
            onChange={(on) => store.setPinned(page.id, on)}
          />
          {page.condition ? (
            <button
              type="button"
              className="menu__item"
              title="Remove the condition: the page will only show the blocks linked by hand"
              onClick={async () => {
                setOpen(false)
                const message =
                  'The condition will be lost; the blocks linked by hand stay. You can undo with Ctrl+Z.'
                if (await askConfirmation('Make the page normal?', message, 'Make normal'))
                  store.setCondition(page.id, null)
              }}
            >
              Make normal
            </button>
          ) : (
            <button
              type="button"
              className="menu__item"
              title="Show the blocks that match a condition, instead of the blocks linked by hand"
              onClick={() => {
                store.setCondition(page.id, { mode: 'all', rules: [EMPTY_RULE] })
                setOpen(false)
              }}
            >
              Make dynamic
            </button>
          )}
          <div className="block-menu__line" role="separator" />
          <button
            type="button"
            className="menu__item menu__delete block-menu__danger"
            title={hasBlocks ? 'A page that contains other blocks cannot be deleted' : 'Delete the page and remove it from every page'}
            disabled={hasBlocks}
            onClick={async () => {
              setOpen(false)
              const message = `Delete “${blockLabel(page)}” from every page? You can undo with Ctrl+Z.`
              if (await askConfirmation('Delete the page?', message, 'Delete')) store.deleteBlock(page.id)
            }}
          >
            Delete
            {hasBlocks && <span className="block-menu__note">Remove the blocks it contains first</span>}
          </button>
        </div>
      )}
    </div>
  )
}
