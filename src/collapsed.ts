import type { Id } from './model'

/**
 * Blocchi compressi: un blocco compresso mostra solo il titolo. Lo stato vale
 * per la scheda, cioè per la coppia argomento-blocco: lo stesso blocco può
 * essere compresso in una pagina e intero in un'altra; un blocco dentro un
 * gruppo ha come argomento il gruppo. Lo stato è ricordato nel localStorage
 * della finestra, non nel database.
 */
const KEY = 'multidimensional-notes-collapsed'

/** Scheda di un blocco: l'argomento in cui compare (pagina o gruppo) e il blocco. */
export type CardKey = [topicId: Id, blockId: Id]

/** Chiave di un blocco in un argomento. */
export const collapseKey = (topicId: Id, blockId: Id) => `${topicId}\n${blockId}`

/** Elenco delle chiavi dopo aver compresso (o espanso) le schede indicate. */
export function withCollapsed(keys: readonly string[], cards: readonly CardKey[], collapsed: boolean): string[] {
  const changed = new Set(cards.map(([t, b]) => collapseKey(t, b)))
  const rest = keys.filter((k) => !changed.has(k))
  return collapsed ? [...rest, ...changed] : rest
}

/**
 * Elenco delle chiavi dopo aver spostato un blocco da un argomento a un altro
 * (per esempio da una pagina a un gruppo): la scheda nuova è compressa se lo
 * era quella vecchia, altrimenti è intera.
 */
export function withMovedCard(keys: readonly string[], from: CardKey, to: CardKey): string[] {
  const wasCollapsed = keys.includes(collapseKey(...from))
  const rest = keys.filter((k) => k !== collapseKey(...from) && k !== collapseKey(...to))
  return wasCollapsed ? [...rest, collapseKey(...to)] : rest
}

/** Vero se tutte le schede indicate (almeno una) sono compresse. */
export function allCollapsed(keys: readonly string[], cards: readonly CardKey[]): boolean {
  return cards.length > 0 && cards.every(([t, b]) => keys.includes(collapseKey(t, b)))
}

export function readCollapsed(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

export function writeCollapsed(keys: readonly string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(keys))
  } catch {
    // I blocchi compressi non vengono ricordati, ma l'app funziona lo stesso.
  }
}
