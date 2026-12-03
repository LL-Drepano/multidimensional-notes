import type { JSONContent } from '@tiptap/react'
import { newId, textToDoc, type Block, type Data, type Id, type Link } from './model'

/*
 * Operazioni sui dati. Sono funzioni pure: ricevono i dati e restituiscono
 * dati nuovi, senza modificare quelli ricevuti. Lo store le usa tutte.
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

export function createBlock(
  data: Data,
  fields: Partial<Pick<Block, 'title' | 'content' | 'pinned'>> = {},
): { data: Data; id: Id } {
  const now = Date.now()
  const block: Block = {
    id: newId(),
    title: fields.title ?? '',
    content: fields.content ?? textToDoc(''),
    pinned: fields.pinned ?? false,
    createdAt: now,
    updatedAt: now,
  }
  return { data: { ...data, blocks: { ...data.blocks, [block.id]: block } }, id: block.id }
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

export function setPinned(data: Data, id: Id, pinned: boolean): Data {
  return patchBlock(data, id, { pinned })
}

/**
 * Collega un blocco a un argomento. Se il collegamento esiste già, i dati
 * non cambiano. Un blocco non può essere collegato a sé stesso.
 */
export function link(data: Data, blockId: Id, topicId: Id, perspective = ''): Data {
  if (blockId === topicId || !data.blocks[blockId] || !data.blocks[topicId]) return data
  if (Object.values(data.links).some((l) => l.blockId === blockId && l.topicId === topicId)) {
    return data
  }
  const order = Math.max(-1, ...linksOfTopic(data, topicId).map((l) => l.order)) + 1
  const l: Link = { id: newId(), blockId, topicId, perspective, order }
  return { ...data, links: { ...data.links, [l.id]: l } }
}

export function unlink(data: Data, linkId: Id): Data {
  if (!data.links[linkId]) return data
  const links = { ...data.links }
  delete links[linkId]
  return { ...data, links }
}

export function setPerspective(data: Data, linkId: Id, perspective: string): Data {
  const l = data.links[linkId]
  if (!l) return data
  return { ...data, links: { ...data.links, [linkId]: { ...l, perspective } } }
}

/** Sposta un blocco di una posizione nella pagina dell'argomento (-1 su, +1 giù). */
export function move(data: Data, linkId: Id, direction: -1 | 1): Data {
  const l = data.links[linkId]
  if (!l) return data
  const siblings = linksOfTopic(data, l.topicId)
  const i = siblings.findIndex((s) => s.id === linkId)
  const j = i + direction
  if (j < 0 || j >= siblings.length) return data
  const reordered = [...siblings]
  ;[reordered[i], reordered[j]] = [reordered[j], reordered[i]]
  const links = { ...data.links }
  reordered.forEach((s, order) => (links[s.id] = { ...s, order }))
  return { ...data, links }
}

/** Elimina un blocco e tutti i collegamenti in cui compare. */
export function deleteBlock(data: Data, id: Id): Data {
  if (!data.blocks[id]) return data
  const blocks = { ...data.blocks }
  delete blocks[id]
  const links = Object.fromEntries(
    Object.entries(data.links).filter(([, l]) => l.blockId !== id && l.topicId !== id),
  )
  return { blocks, links }
}
