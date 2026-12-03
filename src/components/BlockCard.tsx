import { useMemo, useState } from 'react'
import { blockLabel, type Id, type Link } from '../model'
import { linksOfBlock } from '../operations'
import { useStore } from '../store'
import { RichEditor } from './RichEditor'

interface Props {
  /** Collegamento del blocco alla pagina aperta. */
  link: Link
  isFirst: boolean
  isLast: boolean
}

/**
 * Un blocco dentro una pagina: testo principale condiviso, selettore di
 * prospettiva e testo aggiuntivo della prospettiva scelta.
 */
export function BlockCard({ link, isFirst, isLast }: Props) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const store = useStore.getState()
  const block = blocks[link.blockId]
  const pageId = link.topicId

  const blockLinks = useMemo(() => linksOfBlock({ blocks, links }, link.blockId), [blocks, links, link.blockId])
  // La prospettiva scelta è indipendente dalla pagina aperta: all'inizio è quella della pagina.
  const [selectedTopic, setSelectedTopic] = useState<Id>(pageId)
  const selected = blockLinks.find((l) => l.topicId === selectedTopic) ?? link

  const linkable = useMemo(
    () =>
      Object.values(blocks)
        .filter((b) => b.title.trim() && b.id !== link.blockId)
        .filter((b) => !blockLinks.some((l) => l.topicId === b.id))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [blocks, blockLinks, link.blockId],
  )

  if (!block) return null

  return (
    <article className="block-card">
      <header className="block-card__header">
        <input
          className="block-card__title"
          value={block.title}
          placeholder="Titolo del blocco (facoltativo)"
          onChange={(e) => store.setTitle(block.id, e.target.value)}
        />
        <div className="block-card__actions">
          <button type="button" title="Sposta su" disabled={isFirst} onClick={() => store.move(link.id, -1)}>
            ↑
          </button>
          <button type="button" title="Sposta giù" disabled={isLast} onClick={() => store.move(link.id, 1)}>
            ↓
          </button>
          <button type="button" title="Apri il blocco come pagina" onClick={() => store.open(block.id)}>
            Apri
          </button>
          <button type="button" title="Togli il blocco da questa pagina" onClick={() => store.unlink(link.id)}>
            Togli
          </button>
          <button
            type="button"
            className="danger"
            title="Elimina il blocco da tutte le pagine"
            onClick={() => {
              if (confirm(`Eliminare «${blockLabel(block)}» da tutte le pagine?`)) store.deleteBlock(block.id)
            }}
          >
            Elimina
          </button>
        </div>
      </header>

      <RichEditor content={block.content} onChange={(c) => store.setContent(block.id, c)} />

      <section className="perspective">
        <div className="perspective__tabs" role="tablist" aria-label="Prospettive">
          {blockLinks.map((l) => (
            <button
              key={l.id}
              type="button"
              role="tab"
              aria-selected={l.topicId === selected.topicId}
              className={l.topicId === selected.topicId ? 'chip chip--active' : 'chip'}
              onClick={() => setSelectedTopic(l.topicId)}
            >
              {blocks[l.topicId]?.title || blockLabel(blocks[l.topicId])}
              {l.topicId === pageId && <span className="chip__here"> · questa pagina</span>}
            </button>
          ))}
          {linkable.length > 0 && (
            <select
              className="chip chip--select"
              value=""
              aria-label="Collega a un altro argomento"
              onChange={(e) => {
                if (!e.target.value) return
                store.link(block.id, e.target.value)
                setSelectedTopic(e.target.value)
              }}
            >
              <option value="">+ Collega a…</option>
              {linkable.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          )}
        </div>
        <textarea
          className="perspective__text"
          rows={2}
          value={selected.perspective}
          placeholder={`Testo aggiuntivo per la prospettiva ${blocks[selected.topicId]?.title ?? ''}`}
          onChange={(e) => store.setPerspective(selected.id, e.target.value)}
        />
      </section>
    </article>
  )
}
