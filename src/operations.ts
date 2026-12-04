import type { JSONContent } from '@tiptap/react'
import {
  docToText,
  foldText,
  MARK_END,
  MARK_START,
  newId,
  normalizeTag,
  ruleIsComplete,
  searchWords,
  textToDoc,
  type Block,
  type Condition,
  type Data,
  type Id,
  type Link,
  type Rule,
  type SearchHit,
} from './model'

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
    tags: [],
    condition: null,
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

/** Rende il blocco una pagina dinamica; null lo fa tornare una pagina normale. */
export function setCondition(data: Data, id: Id, condition: Condition | null): Data {
  return patchBlock(data, id, { condition })
}

/** Vero se il blocco soddisfa la regola, senza tener conto di `not`. */
function ruleMatches(data: Data, block: Block, rule: Rule): boolean {
  switch (rule.type) {
    case 'linked': {
      const kind = rule.kind.trim()
      return Object.values(data.links).some(
        (l) =>
          l.blockId === block.id &&
          data.blocks[l.topicId] &&
          (!rule.topic || l.topicId === rule.topic) &&
          (!kind || l.kind === kind),
      )
    }
    case 'tag':
      return block.tags.includes(normalizeTag(rule.tag))
    case 'text':
      return containsWords(searchableText(data, block), searchWords(rule.words))
  }
}

/**
 * Blocchi che soddisfano la condizione, tranne `exclude`, in ordine di titolo
 * o, per i blocchi senza titolo, di testo. Le regole incomplete non contano;
 * se non resta nessuna regola, il risultato è vuoto.
 */
export function matchingBlocks(data: Data, condition: Condition, exclude: Id): Id[] {
  const rules = condition.rules.filter(ruleIsComplete)
  if (!rules.length) return []
  const test = (b: Block) => rules.map((r) => ruleMatches(data, b, r) !== r.not)
  const key = (b: Block) => (b.title.trim() || docToText(b.content).trim()).toLowerCase()
  return Object.values(data.blocks)
    .filter((b) => b.id !== exclude)
    .filter((b) => (condition.mode === 'all' ? test(b).every(Boolean) : test(b).some(Boolean)))
    .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.id < b.id ? -1 : 1))
    .map((b) => b.id)
}

/** Blocchi mostrati dalla pagina dinamica (vuoto per una pagina normale). */
export function dynamicBlocks(data: Data, pageId: Id): Id[] {
  const condition = data.blocks[pageId]?.condition
  return condition ? matchingBlocks(data, condition, pageId) : []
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
  const l: Link = { id: newId(), blockId, topicId, perspective, order, kind: '', highlight: '' }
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

/**
 * Evidenzia un passaggio del testo principale nella prospettiva del
 * collegamento. Il passaggio deve comparire nel testo; il testo vuoto toglie
 * l'evidenziazione.
 */
export function setHighlight(data: Data, linkId: Id, highlight: string): Data {
  const l = data.links[linkId]
  const block = l && data.blocks[l.blockId]
  if (!l || !block) return data
  if (highlight && !docToText(block.content).includes(highlight)) {
    throw new Error(`il testo principale del blocco non contiene «${highlight}»`)
  }
  return { ...data, links: { ...data.links, [linkId]: { ...l, highlight } } }
}

export function addTag(data: Data, id: Id, tag: string): Data {
  const block = data.blocks[id]
  const t = normalizeTag(tag)
  if (!block || !t || block.tags.includes(t)) return data
  return { ...data, blocks: { ...data.blocks, [id]: { ...block, tags: [...block.tags, t].sort() } } }
}

export function removeTag(data: Data, id: Id, tag: string): Data {
  const block = data.blocks[id]
  const t = normalizeTag(tag)
  if (!block || !block.tags.includes(t)) return data
  return { ...data, blocks: { ...data.blocks, [id]: { ...block, tags: block.tags.filter((x) => x !== t) } } }
}

/** Tutti i tag usati, con il numero di blocchi che li hanno, in ordine alfabetico. */
export function allTags(data: Data): [string, number][] {
  const counts = new Map<string, number>()
  for (const b of Object.values(data.blocks)) for (const t of b.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b))
}

/** Assegna un tipo al collegamento; un tipo nuovo si aggiunge all'elenco. */
export function setLinkKind(data: Data, linkId: Id, kind: string): Data {
  const l = data.links[linkId]
  if (!l) return data
  const k = kind.trim()
  const kinds = k && !data.kinds.includes(k) ? [...data.kinds, k] : data.kinds
  return { ...data, kinds, links: { ...data.links, [linkId]: { ...l, kind: k } } }
}

/** Titolo, testo principale e prospettive del blocco: il testo in cui cerca la ricerca. */
function searchableText(data: Data, block: Block): string {
  const perspectives = Object.values(data.links)
    .filter((l) => l.blockId === block.id)
    .map((l) => l.perspective)
  return [block.title, docToText(block.content), ...perspectives].join('\n')
}

/** Vero se ogni parola (già passata da searchWords) è una parola del testo o il suo inizio. */
function containsWords(text: string, words: string[]): boolean {
  const folded = foldText(text)
  const startsWord = (w: string) => new RegExp('(^|[^\\p{L}\\p{N}])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u')
  return words.every((w) => startsWord(w).test(folded))
}

/**
 * Ricerca semplice per la modalità browser: tutte le parole devono comparire
 * (anche come inizio di parola) nel titolo, nel testo o nelle prospettive.
 */
export function search(data: Data, query: string): SearchHit[] {
  const words = searchWords(query)
  if (!words.length) return []
  return Object.values(data.blocks).flatMap((block) => {
    const text = searchableText(data, block)
    if (!containsWords(text, words)) return []
    const folded = foldText(text)
    const at = folded.indexOf(words[0])
    const start = Math.max(0, at - 40)
    const raw = text.slice(start, at) + MARK_START + text.slice(at, at + words[0].length) + MARK_END + text.slice(at + words[0].length, at + 80)
    return [{ block, snippet: (start > 0 ? '…' : '') + raw }]
  })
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
  return { ...data, blocks, links }
}
