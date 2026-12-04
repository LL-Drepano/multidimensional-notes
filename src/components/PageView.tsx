import { useMemo } from 'react'
import { blockLabel, type Id } from '../model'
import { linksOfBlock, linksOfTopic } from '../operations'
import { useStore } from '../store'
import { localGraph } from '../graph'
import { BlockCard } from './BlockCard'
import { GraphCanvas } from './GraphCanvas'
import { RichEditor } from './RichEditor'
import { TagEditor } from './TagEditor'

/** Un blocco aperto come pagina, con i blocchi collegati a lui. */
export function PageView({ id }: { id: Id }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const store = useStore.getState()
  const page = blocks[id]

  const children = useMemo(() => linksOfTopic({ blocks, links, kinds }, id), [blocks, links, kinds, id])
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

      {graph.edges.length > 0 && (
        <details className="page__graph" open>
          <summary>Grafo della pagina</summary>
          <GraphCanvas graph={graph} focusId={id} onOpen={(target) => store.open(target)} />
        </details>
      )}

      <section className="page__blocks">
        <h2>Blocchi in questa pagina</h2>
        {children.length === 0 && <p className="empty">Nessun blocco collegato a questa pagina.</p>}
        {children.map((l, i) => (
          <BlockCard key={l.id} link={l} isFirst={i === 0} isLast={i === children.length - 1} />
        ))}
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
    </main>
  )
}
