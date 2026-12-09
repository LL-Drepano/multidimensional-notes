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

/**
 * Pagina in cui mostrare un blocco aperto dalla ricerca, dal grafo, dall'elenco
 * di tutti i blocchi o dalla vista di un tag: la pagina che contiene il blocco,
 * se il blocco non contiene a sua volta altri blocchi e non è una pagina
 * fissata o dinamica. Se le pagine che lo contengono sono più di una, si
 * sceglie `preferred` (di solito la pagina aperta), altrimenti la prima in
 * ordine di titolo. Null: il blocco si apre come pagina a sé.
 */
export function containingPage(data: Data, blockId: Id, preferred?: Id | null): Id | null {
  const block = data.blocks[blockId]
  if (!block || block.pinned || block.condition || linksOfTopic(data, blockId).length > 0) return null
  const pages = linksOfBlock(data, blockId).map((l) => l.topicId)
  if (pages.length === 0) return null
  return preferred && pages.includes(preferred) ? preferred : pages[0]
}

/**
 * Sposta un blocco nella posizione indicata (contando da 0) della pagina del
 * suo argomento e rinumera le posizioni, come `Store::move_link_to`.
 */
export function moveLinkTo(data: Data, linkId: Id, position: number): Data {
  const link = data.links[linkId]
  if (!link) return data
  const siblings = linksOfTopic(data, link.topicId).filter((l) => l.id !== linkId)
  siblings.splice(Math.min(position, siblings.length), 0, link)
  const links = { ...data.links }
  siblings.forEach((l, order) => {
    links[l.id] = { ...l, order }
  })
  return { ...data, links }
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
