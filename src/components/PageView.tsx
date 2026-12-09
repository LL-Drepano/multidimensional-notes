import { useLayoutEffect, useMemo, useState } from 'react'
import { blockLabel, type Id } from '../model'
import { cardsOf, linksOfBlock, linksOfTopic } from '../operations'
import { useStore } from '../store'
import { localGraph } from '../graph'
import { BlockList } from './BlockCard'
import { CollapseAll } from './CollapseAll'
import { ConditionEditor } from './ConditionEditor'
import { DynamicResults } from './DynamicResults'
import { EmojiPicker } from './EmojiPicker'
import { GraphCanvas } from './GraphCanvas'
import { randomGradient } from '../covers'
import { PageCover } from './PageCover'
import { PageMenu } from './PageMenu'
import { RichEditor } from './RichEditor'
import { TagEditor } from './TagEditor'
import { TitleEditor } from './TitleEditor'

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

  const children = useMemo(() => linksOfTopic({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  const childIds = useMemo(() => children.map((l) => l.blockId), [children])
  // Schede della pagina, comprese quelle dentro i gruppi: «Mostra solo i titoli» le comprime tutte.
  const cards = useMemo(() => cardsOf({ blocks, links, kinds }, id, childIds, [id]), [blocks, links, kinds, id, childIds])
  const parents = useMemo(() => linksOfBlock({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  const graph = useMemo(() => localGraph({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  const addable = useMemo(
    () =>
      Object.values(blocks)
        .filter((b) => b.id !== id && !children.some((l) => l.blockId === b.id))
        .sort((a, b) => blockLabel(a).localeCompare(blockLabel(b))),
    [blocks, children, id],
  )

  if (!page) return <p className="empty">Questa pagina non esiste più.</p>
  const condition = page.condition

  const handLinkedCards = <BlockList topicId={id} outer={[id]} />

  return (
    <main className={`page font-${page.font || 'default'}`}>
      {page.cover && <PageCover page={page} />}
      <header className={page.cover ? 'page__header page__header--cover reveal' : 'page__header reveal'}>
        {page.icon && (
          <button type="button" className="page__icon" title="Cambia icona" onClick={() => setPickerFor(id)}>
            {page.icon}
          </button>
        )}
        {(!page.icon || !page.cover) && (
          <div className="page__decor">
            {!page.icon && (
              <button type="button" className="page__add-button" onClick={() => setPickerFor(id)}>
                ☺ Aggiungi icona
              </button>
            )}
            {!page.cover && (
              <button type="button" className="page__add-button" onClick={() => store.setCover(id, randomGradient())}>
                ▭ Aggiungi copertina
              </button>
            )}
          </div>
        )}
        {picker && (
          <EmojiPicker
            onPick={(emoji) => {
              store.setIcon(id, emoji)
              setPickerFor(null)
            }}
            onRemove={
              page.icon
                ? () => {
                    store.setIcon(id, '')
                    setPickerFor(null)
                  }
                : undefined
            }
            onClose={() => setPickerFor(null)}
          />
        )}
        <div className="page__title-row">
          <TitleEditor block={page} className="page__title" placeholder="Senza titolo" levels={false} />
          <PageMenu page={page} />
        </div>
        <TagEditor block={page} />
        {parents.length > 0 && (
          <p className="page__parents">
            Collegata a{' '}
            {parents.map((l) => (
              <button key={l.id} type="button" className="link-chip" onClick={() => store.reveal(id, l.topicId)}>
                {blockLabel(blocks[l.topicId])}
              </button>
            ))}
          </p>
        )}
      </header>

      <RichEditor
        key={id}
        content={page.content}
        onChange={(c) => store.setContent(id, c)}
        placeholder="Testo della pagina (facoltativo); premi «/» per inserire un elemento"
      />

      {condition && <ConditionEditor page={page} condition={condition} />}

      {graph.edges.length > 0 && (
        <details className="page__graph">
          <summary>Grafo della pagina</summary>
          <GraphCanvas graph={graph} focusId={id} onOpen={(target) => store.show(target)} />
        </details>
      )}

      {condition ? (
        <>
          <DynamicResults page={page} condition={condition} handLinked={childIds} />
          {children.length > 0 && (
            <section className="page__blocks">
              <div className="page__blocks-head">
                <h2>Blocchi collegati a mano</h2>
                <CollapseAll cards={cards} />
              </div>
              <p className="graph-view__help">
                Questi blocchi sono collegati alla pagina a mano: compaiono qui anche se non soddisfano la condizione.
              </p>
              {handLinkedCards}
            </section>
          )}
        </>
      ) : (
        <section className="page__blocks">
          <div className="page__blocks-head">
            <h2>Blocchi in questa pagina</h2>
            <CollapseAll cards={cards} />
          </div>
          {children.length === 0 && (
            <p className="empty">Nessun blocco in questa pagina: aggiungine uno con «+ Nuovo blocco».</p>
          )}
          {handLinkedCards}
          <div className="page__new">
            <button type="button" className="page__new-block" onClick={() => store.createBlockIn(id)}>
              + Nuovo blocco
            </button>
            <button
              type="button"
              className="page__new-block"
              title="Un gruppo raccoglie dei blocchi sotto un nome e si comprime al solo nome"
              onClick={() => store.createBlockIn(id, undefined, true)}
            >
              + Nuovo gruppo
            </button>
            {addable.length > 0 && (
              <select
                className="page__existing"
                value=""
                aria-label="Aggiungi un blocco esistente"
                onChange={(e) => e.target.value && store.link(e.target.value, id)}
              >
                <option value="">+ Aggiungi un blocco esistente…</option>
                {addable.map((b) => (
                  <option key={b.id} value={b.id}>
                    {blockLabel(b)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </section>
      )}
    </main>
  )
}
