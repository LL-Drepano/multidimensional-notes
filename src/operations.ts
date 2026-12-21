import type { JSONContent } from '@tiptap/react'
import type { CardKey } from './collapsed'
import { blockLabel, foldText, titleText, type Block, type Condition, type Data, type Id, type Link } from './model'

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

/** Collegamenti di ogni argomento e interruttori «Show its blocks here», calcolati una volta per dati. */
interface Layout {
  byTopic: Map<Id, Link[]>
  /** Per ogni blocco, le pagine in cui mostra i suoi blocchi. */
  expanded: Map<Id, Set<Id>>
  /** Blocchi che ogni pagina mostra dentro altri blocchi, già calcolati. */
  inside: Map<Id, Set<Id>>
}

const layouts = new WeakMap<Data['links'], WeakMap<Data['blocks'], Layout>>()

function layoutOf(data: Data): Layout {
  let byBlocks = layouts.get(data.links)
  if (!byBlocks) {
    byBlocks = new WeakMap()
    layouts.set(data.links, byBlocks)
  }
  let layout = byBlocks.get(data.blocks)
  if (!layout) {
    const byTopic = new Map<Id, Link[]>()
    const expanded = new Map<Id, Set<Id>>()
    for (const l of Object.values(data.links)) {
      if (!data.blocks[l.blockId] || !data.blocks[l.topicId]) continue
      byTopic.set(l.topicId, [...(byTopic.get(l.topicId) ?? []), l])
      if (l.showBlocks) expanded.set(l.blockId, new Set([...(expanded.get(l.blockId) ?? []), l.topicId]))
    }
    for (const links of byTopic.values()) links.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
    layout = { byTopic, expanded, inside: new Map() }
    byBlocks.set(data.blocks, layout)
  }
  return layout
}

/** Vero se il blocco, nella pagina `pageId`, mostra dentro di sé i suoi blocchi (interruttore «Show its blocks here»). */
export function showsBlocks(data: Data, blockId: Id, pageId: Id): boolean {
  return !!layoutOf(data).expanded.get(blockId)?.has(pageId)
}

/** Vero se il blocco mostra i suoi blocchi in almeno una pagina: allora deve mostrare il titolo. */
export function showsBlocksSomewhere(data: Data, blockId: Id): boolean {
  return layoutOf(data).expanded.has(blockId)
}

/**
 * Blocchi che la pagina `pageId` mostra dentro altri blocchi, a ogni livello.
 * Un blocco con l'interruttore acceso nella pagina mostra dentro di sé i
 * blocchi che si vedono nella sua pagina; ognuno di questi, se ha
 * l'interruttore acceso nella stessa pagina, mostra a sua volta i suoi (come
 * `Layout::inside` in Rust).
 */
export function insideOf(data: Data, pageId: Id): Set<Id> {
  const cut = { value: false }
  return insideWith(layoutOf(data), pageId, [], cut)
}

function insideWith(layout: Layout, page: Id, stack: Id[], cut: { value: boolean }): Set<Id> {
  const known = layout.inside.get(page)
  if (known) return known
  // Una pagina che si vede dentro sé stessa (con collegamenti fatti a mano): il giro si interrompe.
  if (stack.includes(page)) {
    cut.value = true
    return new Set()
  }
  const outerCut = cut.value
  cut.value = false
  const shows = (id: Id) => !!layout.expanded.get(id)?.has(page)
  const inside = new Set<Id>()
  for (const link of layout.byTopic.get(page) ?? []) {
    const root = link.blockId
    if (inside.has(root) || !shows(root)) continue
    const seen = new Set<Id>([root])
    const queue = [root]
    while (queue.length > 0) {
      const container = queue.pop() as Id
      const hidden = insideWith(layout, container, [...stack, page], cut)
      for (const child of layout.byTopic.get(container) ?? []) {
        const id = child.blockId
        // Un blocco che si contiene (con collegamenti fatti a mano) non nasconde sé stesso.
        if ((hidden.has(id) && !child.direct) || id === root || id === page) continue
        inside.add(id)
        if (shows(id) && !seen.has(id)) {
          seen.add(id)
          queue.push(id)
        }
      }
    }
  }
  if (!cut.value) layout.inside.set(page, inside)
  cut.value = outerCut || cut.value
  return inside
}

/**
 * Collegamenti dei blocchi che si vedono nella pagina di un argomento, in
 * ordine: tutti tranne quelli dei blocchi che la pagina mostra dentro un altro
 * blocco. Un blocco che ne mostra altri in una pagina li fa collegare anche a
 * quella pagina, ma lì si vedono solo dentro di lui (come `visible_links` in
 * Rust).
 */
export function visibleLinksOfTopic(data: Data, topicId: Id): Link[] {
  const inside = insideOf(data, topicId)
  // Un blocco che si vede anche direttamente nella pagina (`direct`) resta anche fuori dall'altro blocco.
  return (layoutOf(data).byTopic.get(topicId) ?? []).filter((l) => l.direct || !inside.has(l.blockId))
}

/**
 * Blocchi, uno dentro l'altro, dentro cui la pagina di `topicId` mostra il
 * blocco `blockId`: vuoto se il blocco si vede direttamente nella pagina o
 * se non si vede.
 */
export function groupsAround(data: Data, topicId: Id, blockId: Id): Id[] {
  const visit = (topic: Id, outer: Id[]): Id[] | null => {
    const links = visibleLinksOfTopic(data, topic)
    if (links.some((l) => l.blockId === blockId)) return []
    for (const l of links) {
      if (!showsBlocks(data, l.blockId, topicId) || outer.includes(l.blockId)) continue
      const inner = visit(l.blockId, [...outer, l.blockId])
      if (inner) return [l.blockId, ...inner]
    }
    return null
  }
  return visit(topicId, [topicId]) ?? []
}

/**
 * Posizione (contando da 0) da dare a un blocco nella pagina di un argomento
 * perché stia subito prima del collegamento `before` (null: in fondo). Non
 * conta il collegamento del blocco stesso, come `Store::move_link_to`.
 * Serve perché la pagina può avere collegamenti che non si vedono (quelli
 * dei blocchi che si vedono dentro un suo gruppo).
 */
/** Titolo in testo normale, senza formattazione: il documento di un titolo con il solo testo `text`. */
export function plainTitleDoc(text: string): JSONContent {
  return { type: 'doc', content: [{ type: 'paragraph', content: text ? [{ type: 'text', text }] : undefined }] }
}

/**
 * Testo di un blocco di immagine: solo l'immagine, con il nome del file come
 * testo alternativo, e la riga vuota che l'editor aggiunge comunque dopo
 * un'immagine finale.
 */
export function imageBlockContent(src: string, alt: string): JSONContent {
  return { type: 'doc', content: [{ type: 'image', attrs: { src, alt } }, { type: 'paragraph' }] }
}

export function positionBefore(data: Data, topicId: Id, blockId: Id, before: Id | null): number {
  const others = linksOfTopic(data, topicId).filter((l) => l.blockId !== blockId)
  const i = before ? others.findIndex((l) => l.id === before) : -1
  return i < 0 ? others.length : i
}

export function linksOfBlock(data: Data, blockId: Id): Link[] {
  return Object.values(data.links)
    .filter((l) => l.blockId === blockId && data.blocks[l.topicId])
    .sort((a, b) => topicTitle(data, a).localeCompare(topicTitle(data, b)))
}

/**
 * Schede mostrate da un elenco di blocchi dentro l'argomento `topicId`: le
 * schede dei blocchi e, per ogni blocco che nella pagina mostra i suoi
 * blocchi, quelle dei blocchi che mostra dentro di sé. `outer` sono la pagina
 * (il primo) e i blocchi che contengono l'elenco: un blocco che è fra questi
 * non mostra di nuovo i suoi blocchi.
 */
export function cardsOf(data: Data, topicId: Id, blockIds: Id[], outer: Id[]): CardKey[] {
  const page = outer[0] ?? topicId
  return blockIds.flatMap((id): CardKey[] => {
    const card: CardKey = [topicId, id]
    if (!showsBlocks(data, id, page) || outer.includes(id)) return [card]
    const inner = visibleLinksOfTopic(data, id).map((l) => l.blockId)
    return [card, ...cardsOf(data, id, inner, [...outer, id])]
  })
}

/**
 * Vero se `block` mostra dentro di sé `target`, fra i suoi blocchi o,
 * scendendo, fra quelli dei blocchi che mostrano i loro blocchi in almeno una
 * pagina: mettere `block` dentro `target` potrebbe farlo comparire dentro sé
 * stesso (come `Layout::shows_inside` in Rust).
 */
export function showsInside(data: Data, block: Id, target: Id): boolean {
  const seen = new Set<Id>()
  const queue = [block]
  while (queue.length > 0) {
    const id = queue.pop() as Id
    if (seen.has(id) || !showsBlocksSomewhere(data, id)) continue
    seen.add(id)
    for (const l of linksOfTopic(data, id)) {
      if (l.blockId === target) return true
      queue.push(l.blockId)
    }
  }
  return false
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

/**
 * Sposta un blocco nella pagina di un altro argomento (per esempio dentro un
 * blocco che mostra i suoi blocchi), nella posizione indicata (contando da
 * 0), e rinumera le due pagine, come `Store::move_link_into`. Se il blocco è
 * già collegato all'argomento (succede quando esce da un blocco verso la
 * pagina in cui quel blocco lo mostrava), il collegamento di partenza si
 * toglie e quello all'argomento si sposta, prendendo la prospettiva, il tipo
 * e il passaggio evidenziato che non ha. Gli altri collegamenti (quelli alla
 * pagina dei blocchi che entrano in un altro blocco, e quelli che si tolgono)
 * li cambia la libreria Rust: qui non servono, perché non si vedono.
 */
export function moveLinkInto(data: Data, linkId: Id, topicId: Id, position: number): Data {
  const link = data.links[linkId]
  if (!link) return data
  if (link.topicId === topicId) return moveLinkTo(data, linkId, position)
  const existing = Object.values(data.links).find((l) => l.blockId === link.blockId && l.topicId === topicId)
  const links = { ...data.links }
  let moved: Link
  if (existing) {
    const pick = (own: string, other: string) => (own.trim() ? own : other)
    moved = {
      ...existing,
      perspective: pick(existing.perspective, link.perspective),
      kind: pick(existing.kind, link.kind),
      highlight: pick(existing.highlight, link.highlight),
    }
    delete links[linkId]
  } else {
    moved = { ...link, topicId }
    links[linkId] = moved
  }
  const next = { ...data, links }
  const old = linksOfTopic(next, link.topicId).filter((l) => l.id !== linkId)
  const siblings = linksOfTopic(next, topicId).filter((l) => l.id !== moved.id)
  siblings.splice(Math.min(position, siblings.length), 0, moved)
  old.forEach((l, order) => {
    links[l.id] = { ...l, order }
  })
  siblings.forEach((l, order) => {
    links[l.id] = { ...l, order }
  })
  return next
}

function topicTitle(data: Data, link: Link): string {
  return data.blocks[link.topicId]?.title ?? ''
}

/** Identificativi dei blocchi a cui rimandano i riferimenti di un testo (come `references_in` in Rust). */
export function referencesIn(doc: JSONContent): Set<Id> {
  const found = new Set<Id>()
  const visit = (node: JSONContent) => {
    for (const mark of node.marks ?? []) {
      const id = mark.type === 'reference' ? (mark.attrs?.id as string | undefined) : undefined
      if (id) found.add(id)
    }
    node.content?.forEach(visit)
  }
  visit(doc)
  return found
}

/**
 * Blocchi il cui titolo o testo principale rimanda con un riferimento al
 * blocco `id`, in ordine di nome (come `mentions_of` in Rust).
 */
export function mentionsOf(data: Data, id: Id): Block[] {
  return Object.values(data.blocks)
    .filter((b) => b.id !== id && (referencesIn(b.content).has(id) || (!!b.titleDoc && referencesIn(b.titleDoc).has(id))))
    .sort((a, b) => blockLabel(a).localeCompare(blockLabel(b)))
}

/** Massimo numero di proposte dell'elenco dei riferimenti. */
const MAX_TARGETS = 12

/**
 * Pagine e blocchi con un titolo a cui si può rimandare con un riferimento,
 * filtrati dal testo scritto (senza distinguere maiuscole e accenti): prima
 * quelli il cui titolo comincia con il testo, poi gli altri, in ordine di titolo.
 */
export function referenceTargets(data: Data, query: string): Block[] {
  const q = foldText(query.trim())
  const titled = Object.values(data.blocks).filter((b) => b.title.trim() && foldText(b.title).includes(q))
  const starts = (b: Block) => (foldText(b.title.trim()).startsWith(q) ? 0 : 1)
  return titled
    .sort((a, b) => starts(a) - starts(b) || a.title.localeCompare(b.title))
    .slice(0, MAX_TARGETS)
}

/**
 * I blocchi di `candidates` il cui nome (`blockLabel`) contiene `query`, al
 * massimo `limit`, dal più pertinente: prima quelli il cui nome comincia con
 * la ricerca, poi quelli con una parola che comincia con la ricerca, poi gli
 * altri; a parità, prima i nomi più corti. Maiuscole e accenti non contano;
 * con la ricerca vuota non trova nulla. Serve a «Add an existing block».
 */
export function bestMatches(candidates: Block[], query: string, limit: number): Block[] {
  const q = foldText(query.trim())
  if (!q) return []
  const found: { block: Block; label: string; rank: number }[] = []
  for (const block of candidates) {
    const label = foldText(blockLabel(block))
    if (!label.includes(q)) continue
    const rank = label.startsWith(q) ? 0 : label.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(q)) ? 1 : 2
    found.push({ block, label, rank })
  }
  return found
    .sort((a, b) => a.rank - b.rank || a.label.length - b.label.length || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((f) => f.block)
}

/**
 * Pagine che «+ Add link» propone per il blocco: i blocchi con un titolo,
 * tranne il blocco stesso e gli argomenti a cui è già collegato.
 */
export function linkCandidates(data: Data, blockId: Id): Block[] {
  const linked = new Set(linksOfBlock(data, blockId).map((l) => l.topicId))
  return Object.values(data.blocks).filter((b) => b.id !== blockId && b.title.trim() !== '' && !linked.has(b.id))
}

/**
 * Vero se un blocco ha già il titolo indicato, senza distinguere maiuscole e
 * minuscole: allora «+ Add link» non propone di creare una pagina con quel nome.
 */
export function titleTaken(data: Data, title: string): boolean {
  const wanted = title.trim().toLowerCase()
  return Object.values(data.blocks).some((b) => b.title.trim().toLowerCase() === wanted)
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

/** Titolo con la sua formattazione: anche il testo semplice del titolo cambia. */
export function setTitleDoc(data: Data, id: Id, titleDoc: JSONContent): Data {
  return patchBlock(data, id, { titleDoc, title: titleText(titleDoc) })
}

/** Interruttore «Show its blocks here» del collegamento (il resto lo fa la libreria Rust). */
export function setShowBlocks(data: Data, linkId: Id, showBlocks: boolean): Data {
  const l = data.links[linkId]
  if (!l) return data
  return { ...data, links: { ...data.links, [linkId]: { ...l, showBlocks } } }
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
