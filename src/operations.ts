import type { JSONContent } from '@tiptap/react'
import type { Block, Condition, Data, Id, Link } from './model'

/*
 * Operazioni sui dati già caricati nell'interfaccia. Sono funzioni pure:
 * ricevono i dati e restituiscono dati nuovi, senza modificare quelli
 * ricevuti. Le modifiche vere le fa la libreria Rust attraverso `backend.ts`;
 * qui ci sono solo:
 * - le funzioni che ricavano dai dati ciò che lo schermo mostra;
 * - le modifiche che lo store applica subito, mentre si scrive, prima che la
 *   stessa modifica arrivi al database.
 */

export function linksOfTopic(data: Data, topicId: Id): Link[] {
  return Object.values(data.links)
    .filter((l) => l.topicId === topicId && data.blocks[l.blockId])
    .sort((a, b) => a.order - b.order)
}

export function linksOfBlock(data: Data, blockId: Id): Link[] {
  return Object.values(data.links)
    .filter((l) => l.blockId === blockId && data.blocks[l.topicId])
    .sort((a, b) => topicTitle(data, a).localeCompare(topicTitle(data, b)))
}

function topicTitle(data: Data, link: Link): string {
  return data.blocks[link.topicId]?.title ?? ''
}

/** Tutti i tag usati, con il numero di blocchi che li hanno, in ordine alfabetico. */
export function allTags(data: Data): [string, number][] {
  const counts = new Map<string, number>()
  for (const b of Object.values(data.blocks)) for (const t of b.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b))
}

function patchBlock(data: Data, id: Id, patch: Partial<Block>): Data {
  const block = data.blocks[id]
  if (!block) return data
  return {
    ...data,
    blocks: { ...data.blocks, [id]: { ...block, ...patch, updatedAt: Date.now() } },
  }
}

export function setContent(data: Data, id: Id, content: JSONContent): Data {
  return patchBlock(data, id, { content })
}

export function setTitle(data: Data, id: Id, title: string): Data {
  return patchBlock(data, id, { title })
}

/** Rende il blocco una pagina dinamica; null lo fa tornare una pagina normale. */
export function setCondition(data: Data, id: Id, condition: Condition | null): Data {
  return patchBlock(data, id, { condition })
}

export function setPerspective(data: Data, linkId: Id, perspective: string): Data {
  const l = data.links[linkId]
  if (!l) return data
  return { ...data, links: { ...data.links, [linkId]: { ...l, perspective } } }
}
