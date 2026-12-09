import { useMemo } from 'react'
import { blockLabel, docToText } from '../model'
import { linksOfBlock } from '../operations'
import { useStore } from '../store'

/** Elenco dei blocchi che hanno il tag scelto, con le pagine in cui compaiono. */
export function TagView() {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const tag = useStore((s) => s.currentTag)
  const store = useStore.getState()

  const tagged = useMemo(
    () =>
      Object.values(blocks)
        .filter((b) => b.tags.includes(tag))
        .sort((a, b) => blockLabel(a).localeCompare(blockLabel(b))),
    [blocks, tag],
  )

  return (
    <main className="page">
      <header className="page__header">
        <h1 className="graph-view__title">#{tag}</h1>
      </header>
      <p className="graph-view__help">
        {tagged.length === 1 ? 'Un blocco ha questo tag.' : `${tagged.length} blocchi hanno questo tag.`}
      </p>
      <ul className="tag-view__list">
        {tagged.map((b) => {
          const pages = linksOfBlock({ blocks, links, kinds }, b.id).map((l) => blocks[l.topicId])
          const text = docToText(b.content).trim()
          return (
            <li key={b.id} className="tag-view__item">
              <button type="button" className="tag-view__title" onClick={() => store.show(b.id)}>
                {blockLabel(b)}
              </button>
              {text && b.title.trim() && <p className="tag-view__text">{text.length > 200 ? `${text.slice(0, 200)}…` : text}</p>}
              {pages.length > 0 && (
                <p className="tag-view__pages">
                  In:{' '}
                  {pages.map((p) => (
                    <button key={p.id} type="button" className="chip" onClick={() => store.reveal(b.id, p.id)}>
                      {blockLabel(p)}
                    </button>
                  ))}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </main>
  )
}
