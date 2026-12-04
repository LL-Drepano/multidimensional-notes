import { useMemo } from 'react'
import { blockLabel, EMPTY_RULE, type Id } from '../model'
import { linksOfBlock, linksOfTopic } from '../operations'
import { useStore } from '../store'
import { localGraph } from '../graph'
import { BlockCard } from './BlockCard'
import { ConditionEditor } from './ConditionEditor'
import { DynamicResults } from './DynamicResults'
import { GraphCanvas } from './GraphCanvas'
import { RichEditor } from './RichEditor'
import { TagEditor } from './TagEditor'

/** Un blocco aperto come pagina, con i blocchi collegati a lui o, se è una pagina dinamica, trovati dalla sua condizione. */
export function PageView({ id }: { id: Id }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const store = useStore.getState()
  const page = blocks[id]

  const children = useMemo(() => linksOfTopic({ blocks, links, kinds }, id), [blocks, links, kinds, id])
  const childIds = useMemo(() => children.map((l) => l.blockId), [children])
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

  const handLinkedCards = children.map((l, i) => (
    <BlockCard key={l.id} blockId={l.blockId} pageLink={l} isFirst={i === 0} isLast={i === children.length - 1} />
  ))

  return (
    <main className="page">
      <header className="page__header">
        <input
          className="page__title"
          value={page.title}
          placeholder="Titolo della pagina"
          onChange={(e) => store.setTitle(id, e.target.value)}
        />
        <label className="page__pin">
          <input type="checkbox" checked={page.pinned} onChange={(e) => store.setPinned(id, e.target.checked)} />
          Fissata nella barra laterale
        </label>
        {condition ? (
          <button
            type="button"
            title="Togli la condizione: la pagina mostrerà solo i blocchi collegati a mano"
            onClick={() => {
              if (confirm('Rendere normale la pagina? La condizione andrà persa; i blocchi collegati a mano restano.'))
                store.setCondition(id, null)
            }}
          >
            Rendi normale
          </button>
        ) : (
          <button
            type="button"
            title="Mostra i blocchi che soddisfano una condizione, invece dei blocchi collegati a mano"
            onClick={() => store.setCondition(id, { mode: 'all', rules: [EMPTY_RULE] })}
          >
            Rendi dinamica
          </button>
        )}
      </header>
      <TagEditor block={page} />

      {parents.length > 0 && (
        <p className="page__parents">
          Collegata a:{' '}
          {parents.map((l) => (
            <button key={l.id} type="button" className="chip" onClick={() => store.open(l.topicId)}>
              {blockLabel(blocks[l.topicId])}
            </button>
          ))}
        </p>
      )}

      <RichEditor
        key={id}
        content={page.content}
        onChange={(c) => store.setContent(id, c)}
        placeholder="Testo della pagina (facoltativo)"
      />

      {condition && <ConditionEditor page={page} condition={condition} />}

      {graph.edges.length > 0 && (
        <details className="page__graph" open>
          <summary>Grafo della pagina</summary>
          <GraphCanvas graph={graph} focusId={id} onOpen={(target) => store.open(target)} />
        </details>
      )}

      {condition ? (
        <>
          <DynamicResults page={page} condition={condition} handLinked={childIds} />
          {children.length > 0 && (
            <section className="page__blocks">
              <h2>Blocchi collegati a mano</h2>
              <p className="graph-view__help">
                Questi blocchi sono collegati alla pagina a mano: compaiono qui anche se non soddisfano la condizione.
              </p>
              {handLinkedCards}
            </section>
          )}
        </>
      ) : (
        <section className="page__blocks">
          <h2>Blocchi in questa pagina</h2>
          {children.length === 0 && <p className="empty">Nessun blocco collegato a questa pagina.</p>}
          {handLinkedCards}
          <div className="page__add">
            <button type="button" onClick={() => store.createBlockIn(id)}>
              + Nuovo blocco
            </button>
            {addable.length > 0 && (
              <select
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
