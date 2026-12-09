import { allCollapsed } from '../collapsed'
import type { Id } from '../model'
import { useStore } from '../store'

/** Pulsante che mostra solo i titoli di tutti i blocchi di un elenco, oppure di nuovo i blocchi interi. */
export function CollapseAll({ pageId, blockIds }: { pageId: Id; blockIds: Id[] }) {
  const all = useStore((s) => allCollapsed(s.collapsed, pageId, blockIds))
  if (blockIds.length === 0) return null
  return (
    <button
      type="button"
      className="page__collapse"
      onClick={() => useStore.getState().setCollapsed(pageId, blockIds, !all)}
    >
      {all ? 'Mostra i blocchi interi' : 'Mostra solo i titoli'}
    </button>
  )
}
