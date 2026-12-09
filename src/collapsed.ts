import type { Id } from './model'

/**
 * Blocchi compressi: in una pagina, un blocco compresso mostra solo il titolo.
 * Lo stato vale per la coppia pagina-blocco (lo stesso blocco può essere
 * compresso in una pagina e intero in un'altra) ed è ricordato nel
 * localStorage della finestra, non nel database.
 */
const KEY = 'multidimensional-notes-collapsed'

/** Chiave di un blocco in una pagina. */
export const collapseKey = (pageId: Id, blockId: Id) => `${pageId}\n${blockId}`

/** Elenco delle chiavi dopo aver compresso (o espanso) i blocchi indicati di una pagina. */
export function withCollapsed(keys: readonly string[], pageId: Id, blockIds: readonly Id[], collapsed: boolean): string[] {
  const changed = new Set(blockIds.map((b) => collapseKey(pageId, b)))
  const rest = keys.filter((k) => !changed.has(k))
  return collapsed ? [...rest, ...changed] : rest
}

/** Vero se tutti i blocchi indicati (almeno uno) sono compressi nella pagina. */
export function allCollapsed(keys: readonly string[], pageId: Id, blockIds: readonly Id[]): boolean {
  return blockIds.length > 0 && blockIds.every((b) => keys.includes(collapseKey(pageId, b)))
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
