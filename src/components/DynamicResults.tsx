import { useEffect, useMemo, useState } from 'react'
import { backend } from '../backend'
import { ruleIsComplete, type Block, type Condition, type Id } from '../model'
import { cardsOf } from '../operations'
import { useStore } from '../store'
import { BlockCard } from './BlockCard'
import { CollapseAll } from './CollapseAll'

/** Attesa dopo l'ultima modifica prima di ricalcolare i blocchi trovati, per non farlo a ogni tasto. */
const DELAY_MS = 200

/**
 * Blocchi trovati dalla condizione di una pagina dinamica. Li calcola il
 * backend, di nuovo dopo ogni modifica dei dati; i blocchi collegati a mano
 * alla pagina (`handLinked`) sono mostrati altrove e qui non compaiono.
 */
export function DynamicResults({ page, condition, handLinked }: { page: Block; condition: Condition; handLinked: Id[] }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  // null finché non arriva il primo risultato, per non mostrare «nessun blocco» prima del calcolo.
  const [found, setFound] = useState<Id[] | null>(null)

  useEffect(() => {
    let current = true
    const timer = setTimeout(() => {
      backend
        .dynamicBlocks(page.id)
        .then((ids) => {
          if (current) setFound(ids)
        })
        .catch((e) => useStore.setState({ error: String(e) }))
    }, DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [page.id, blocks, links])

  const shown = useMemo(() => (found ?? []).filter((id) => blocks[id] && !handLinked.includes(id)), [found, blocks, handLinked])
  const cards = useMemo(() => cardsOf({ blocks, links, kinds: [] }, page.id, shown, [page.id]), [blocks, links, page.id, shown])
  const preferredTopics = condition.rules.flatMap((r) => (r.type === 'linked' && !r.not && r.topic ? [r.topic] : []))
  const complete = condition.rules.some(ruleIsComplete)

  return (
    <section className="page__blocks">
      <div className="page__blocks-head">
        <h2>Blocchi trovati dalla condizione{found && complete ? ` (${shown.length})` : ''}</h2>
        {complete && <CollapseAll cards={cards} />}
      </div>
      {!complete ? (
        <p className="empty">Completa almeno una regola: finché le regole sono vuote, la pagina non mostra blocchi.</p>
      ) : found && shown.length === 0 ? (
        <p className="empty">Nessun blocco soddisfa la condizione.</p>
      ) : (
        shown.map((id) => (
          <BlockCard key={id} blockId={id} pageId={page.id} preferredTopics={preferredTopics} outer={[page.id]} />
        ))
      )}
    </section>
  )
}
