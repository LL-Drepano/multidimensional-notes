import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { blockLabel, type Id } from '../model'
import { cardsOf, linksOfBlock, linksOfTopic, mentionsOf, visibleLinksOfTopic } from '../operations'
import { useStore } from '../store'
import { localGraph } from '../graph'
import { BlockList } from './BlockCard'
import { CollapseAll } from './CollapseAll'
import { ConditionEditor } from './ConditionEditor'
import { DynamicResults } from './DynamicResults'
import { AddLink } from './AddLink'
import { BlockIcon } from './BlockIcon'
import { ExistingBlockPicker } from './ExistingBlockPicker'
import { GraphCanvas } from './GraphCanvas'
import { IconPicker } from './IconPicker'
import { randomGradient } from '../covers'
import { PageCover } from './PageCover'
import { PageMenu } from './PageMenu'
import { RichEditor } from './RichEditor'
import { TitleEditor } from './TitleEditor'
import { SPACER_CLASS, watchSpacer } from '../pageSpacer'

/** Un blocco aperto come pagina, con i blocchi collegati a lui o, se è una pagina dinamica, trovati dalla sua condizione. */
export function PageView({ id }: { id: Id }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const store = useStore.getState()
  const page = blocks[id]
  // Pagina per cui è aperta la scelta dell'icona: cambiando pagina il riquadro si chiude.
  const [pickerFor, setPickerFor] = useState<Id | null>(null)
  const picker = pickerFor === id
  const openCount = useStore((s) => s.openCount)

  // A ogni apertura la pagina si mostra dall'inizio, oppure con il blocco
  // indicato da `focusId` in vista, oppure (tornando indietro con Esc) dove
  // la si era lasciata. Senza questo la finestra resterebbe allo scorrimento
  // della pagina precedente.
  useLayoutEffect(() => {
    const { focusId: focus, restoreScroll } = useStore.getState()
    if (restoreScroll !== null) {
      const restore = () => window.scrollTo(0, restoreScroll)
      restore()
      // Gli elementi disegnati da React dentro gli editor possono cambiare le altezze dopo il primo disegno.
      const frame = requestAnimationFrame(restore)
      const timer = setTimeout(restore, 150)
      return () => {
        cancelAnimationFrame(frame)
        clearTimeout(timer)
      }
    }
    const target = focus ? document.querySelector<HTMLElement>(`[data-block="${CSS.escape(focus)}"]`) : null
    if (!target) {
      window.scrollTo(0, 0)
      return
    }
    // Un blocco più alto di metà finestra si mostra dal titolo, vicino al bordo in alto; gli altri al centro.
    const place = () => {
      const r = target.getBoundingClientRect()
      const top = r.height > window.innerHeight / 2 ? 24 : (window.innerHeight - r.height) / 2
      window.scrollTo(0, window.scrollY + r.top - top)
    }
    place()
    target.classList.add('block--focus')
    // Gli elementi disegnati da React dentro gli editor possono cambiare le altezze dopo il primo disegno.
    const frame = requestAnimationFrame(place)
    const timer = setTimeout(() => target.classList.remove('block--focus'), 1600)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      target.classList.remove('block--focus')
    }
  }, [openCount])

  // Lo spazio vuoto in fondo alla pagina si accorcia quando non serve più (pageSpacer.ts).
  useEffect(() => watchSpacer(), [])

  const children = useMemo(() => linksOfTopic({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  const childIds = useMemo(
    () => visibleLinksOfTopic({ blocks, links, kinds }, id).map((l) => l.blockId),
    [blocks, links, kinds, id],
  )
  // Schede della pagina, comprese quelle dentro i gruppi: «Mostra solo i titoli» le comprime tutte.
  const cards = useMemo(() => cardsOf({ blocks, links, kinds }, id, childIds, [id]), [blocks, links, kinds, id, childIds])
  const parents = useMemo(() => linksOfBlock({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  const graph = useMemo(() => localGraph({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  const mentions = useMemo(() => mentionsOf({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  // Blocchi che «Add an existing block» può proporre: la ricerca li ordina per pertinenza.
  const addable = useMemo(
    () => Object.values(blocks).filter((b) => b.id !== id && !children.some((l) => l.blockId === b.id)),
    [blocks, children, id],
  )

  if (!page) return <p className="empty">This page no longer exists.</p>
  const condition = page.condition

  const handLinkedCards = <BlockList topicId={id} outer={[id]} />

  return (
    <>
      {/* La copertina sta fuori da main, così occupa tutta la larghezza a destra della barra laterale. */}
      {page.cover && <PageCover page={page} />}
      <main className={`page font-${page.font || 'default'}${page.cover ? ' page--cover' : ''}`}>
        <header className={page.cover ? 'page__header page__header--cover reveal' : 'page__header reveal'}>
          {page.icon && (
            <button type="button" className="page__icon" title="Change icon" onClick={() => setPickerFor(id)}>
              <BlockIcon icon={page.icon} />
            </button>
          )}
          {(!page.icon || !page.cover) && (
            <div className="page__decor">
              {!page.icon && (
                <button type="button" className="page__add-button" onClick={() => setPickerFor(id)}>
                  ☺ Add icon
                </button>
              )}
              {!page.cover && (
                <button type="button" className="page__add-button" onClick={() => store.setCover(id, randomGradient())}>
                  ▭ Add cover
                </button>
              )}
            </div>
          )}
          {picker && <IconPicker block={page} onClose={() => setPickerFor(null)} />}
          <div className="page__title-row">
            <TitleEditor block={page} className="page__title" placeholder="Untitled" levels={false} />
            <PageMenu page={page} />
          </div>
          {/* «+ Add link» anche nella pagina del blocco (richiesta dell'utente del 14 dicembre 2026), sempre sotto
              il titolo: anche in una pagina senza collegamenti, dove la riga ha solo «+ Add link». */}
          <div className="page__parents">
            {parents.length > 0 && (
              <>
                Linked to{' '}
                {parents.map((l) => (
                  <button key={l.id} type="button" className="link-chip" onClick={() => store.reveal(id, l.topicId)}>
                    {blockLabel(blocks[l.topicId])}
                  </button>
                ))}
              </>
            )}
            <AddLink blockId={id} className="link-add" />
          </div>
        </header>

        {/* Il testo della pagina si nasconde con «Has page text» nel menu «⋯»; nascosto, resta salvato. */}
        {page.showText && (
          <RichEditor
            key={id}
            content={page.content}
            onChange={(c) => store.setContent(id, c)}
            placeholder="Page text; press “/” to insert an element"
          />
        )}

        {condition && <ConditionEditor page={page} condition={condition} />}

        {/* Il grafo della pagina si mostra con «Show page graph» nel menu «⋯». */}
        {page.showGraph && (
          <section className="page__graph">
            {graph.edges.length > 0 ? (
              <GraphCanvas graph={graph} focusId={id} onOpen={(target) => store.open(target)} />
            ) : (
              <p className="graph-view__help">The graph is empty: the blocks of this page are not linked to other pages.</p>
            )}
          </section>
        )}

        {condition ? (
          <>
            <DynamicResults page={page} condition={condition} handLinked={childIds} />
            {children.length > 0 && (
              <section className="page__blocks">
                <div className="page__blocks-head">
                  <h2>Blocks linked by hand</h2>
                  <CollapseAll cards={cards} />
                </div>
                <p className="graph-view__help">
                  These blocks are linked to the page by hand: they appear here even if they do not match the condition.
                </p>
                {handLinkedCards}
              </section>
            )}
          </>
        ) : (
          <section className="page__blocks">
            <div className="page__blocks-head">
              <h2>Blocks on this page</h2>
              <CollapseAll cards={cards} />
            </div>
            {children.length === 0 && (
              <p className="empty">No blocks on this page: add one with “+ New block”.</p>
            )}
            {handLinkedCards}
            <div className="page__new">
              <button type="button" className="page__new-block" onClick={() => store.createBlockIn(id)}>
                + New block
              </button>
              <button
                type="button"
                className="page__new-block"
                title="A group gathers blocks under a title and collapses to its title; it is a block with “Show its blocks here” on, on this page"
                onClick={() => store.createBlockIn(id, undefined, true)}
              >
                + New group
              </button>
              {addable.length > 0 && <ExistingBlockPicker topicId={id} candidates={addable} />}
            </div>
          </section>
        )}

        {mentions.length > 0 && (
          <section className="page__mentions">
            <h2>Mentioned in</h2>
            <p className="graph-view__help">Blocks whose title or text refers to this page. They are not part of the page.</p>
            <ul className="page__mentions-list">
              {mentions.map((b) => (
                <li key={b.id}>
                  <button type="button" className="link-chip" onClick={() => store.open(b.id)}>
                    {blockLabel(b)}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {/* Spazio che tiene fermo il titolo di un blocco compresso con la pagina scorsa fino in fondo. */}
        <div className={SPACER_CLASS} aria-hidden="true" />
      </main>
    </>
  )
}
