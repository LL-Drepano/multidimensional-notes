import { allCollapsed, type CardKey } from '../collapsed'
import { useStore } from '../store'

/**
 * Pulsante che mostra solo i titoli di tutte le schede di un elenco (anche di
 * quelle dentro i gruppi), oppure di nuovo i blocchi interi.
 */
export function CollapseAll({ cards }: { cards: CardKey[] }) {
  const all = useStore((s) => allCollapsed(s.collapsed, cards))
  if (cards.length === 0) return null
  return (
    <button type="button" className="page__collapse" onClick={() => useStore.getState().setCollapsed(cards, !all)}>
      {all ? 'Mostra i blocchi interi' : 'Mostra solo i titoli'}
    </button>
  )
}
