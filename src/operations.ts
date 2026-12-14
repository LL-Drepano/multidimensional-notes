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

/**
 * Collegamenti dei blocchi che si vedono nella pagina di un argomento, in
 * ordine: tutti tranne quelli dei blocchi che si vedono già dentro un gruppo
 * della stessa pagina. Un blocco entrato in un gruppo resta infatti
 * collegato anche alla pagina del gruppo, ma lì si vede solo dentro il
 * gruppo (come `visible_links` in Rust).
 */
export function visibleLinksOfTopic(data: Data, topicId: Id): Link[] {
  const links = linksOfTopic(data, topicId)
  const isGroup = (id: Id) => !!data.blocks[id]?.isGroup
  const inside = new Set<Id>()
  for (const link of links) {
    const root = link.blockId
    if (inside.has(root) || !isGroup(root)) continue
    const seen = new Set<Id>([root])
    const queue = [root]
    while (queue.length > 0) {
      const group = queue.pop() as Id
      for (const child of linksOfTopic(data, group)) {
        const id = child.blockId
        // Un gruppo che si contiene (con collegamenti fatti a mano) non nasconde sé stesso.
        if (id === root || id === topicId) continue
        inside.add(id)
        if (isGroup(id) && !seen.has(id)) {
          seen.add(id)
          queue.push(id)
        }
      }
    }
  }
  return links.filter((l) => !inside.has(l.blockId))
}

/**
 * Gruppi, uno dentro l'altro, dentro cui la pagina di `topicId` mostra il
 * blocco `blockId`: vuoto se il blocco si vede direttamente nella pagina o
 * se non si vede.
 */
export function groupsAround(data: Data, topicId: Id, blockId: Id): Id[] {
  const visit = (topic: Id, outer: Id[]): Id[] | null => {
    const links = visibleLinksOfTopic(data, topic)
    if (links.some((l) => l.blockId === blockId)) return []
    for (const l of links) {
      if (!data.blocks[l.blockId]?.isGroup || outer.includes(l.blockId)) continue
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
 * Dove si vede un argomento: la catena che va dalla pagina che lo mostra fino
 * all'argomento stesso, passando per i gruppi che lo contengono. Un argomento
 * che non è un gruppo è una pagina: la catena è solo lui. Un gruppo si vede
 * dentro un suo argomento: `preferred` (di solito la pagina aperta) se la
 * catena può partire da lì, altrimenti il primo in ordine di titolo.
 * Per esempio [Informatica, Argomenti prioritari] per il gruppo «Argomenti
 * prioritari» della pagina Informatica.
 */
export function topicPath(data: Data, topicId: Id, preferred?: Id | null): Id[] {
  return pathOf(data, topicId, preferred, []) ?? [topicId]
}

/**
 * Catena di `topicPath`; null se l'argomento è un gruppo già incontrato
 * (`seen`): un gruppo che contiene sé stesso non porta a nessuna pagina.
 * Un gruppo che non è dentro nessun argomento si apre come pagina.
 */
function pathOf(data: Data, topicId: Id, preferred: Id | null | undefined, seen: Id[]): Id[] | null {
  if (!data.blocks[topicId]?.isGroup) return [topicId]
  if (seen.includes(topicId)) return null
  const paths = linksOfBlock(data, topicId)
    .map((l) => pathOf(data, l.topicId, preferred, [...seen, topicId]))
    .filter((p): p is Id[] => p !== null)
  const path = paths.find((p) => p[0] === preferred) ?? paths[0]
  return path ? [...path, topicId] : [topicId]
}

/**
 * Dove mostrare un blocco aperto dalla ricerca, dal grafo, dall'elenco di
 * tutti i blocchi: la catena di `topicPath` del suo
 * argomento, se il blocco è un gruppo oppure non contiene altri blocchi, e
 * non è una pagina fissata o dinamica. Fra gli argomenti del blocco si
 * sceglie quello che si vede in `preferred` (di solito la pagina aperta),
 * altrimenti il primo in ordine di titolo. Null: il blocco si apre come
 * pagina a sé.
 */
export function blockPath(data: Data, blockId: Id, preferred?: Id | null): Id[] | null {
  const block = data.blocks[blockId]
  if (!block || block.pinned || block.condition) return null
  if (!block.isGroup && linksOfTopic(data, blockId).length > 0) return null
  const all = linksOfBlock(data, blockId)
    .map((l) => pathOf(data, l.topicId, preferred, [blockId]))
    .filter((p): p is Id[] => p !== null)
  // Un blocco dentro un gruppo è collegato anche alla pagina del gruppo, dove però si vede solo dentro il gruppo.
  const shown = all.filter((p) => visibleLinksOfTopic(data, p[p.length - 1]).some((l) => l.blockId === blockId))
  const paths = shown.length > 0 ? shown : all
  if (paths.length === 0) return null
  return paths.find((p) => p[0] === preferred) ?? paths[0]
}

/**
 * Schede mostrate da un elenco di blocchi dentro l'argomento `topicId`: le
 * schede dei blocchi e, per ogni gruppo, quelle dei blocchi che mostra dentro
 * di sé. `outer` sono la pagina e i gruppi che contengono l'elenco: un gruppo
 * che è fra questi non mostra di nuovo i suoi blocchi.
 */
export function cardsOf(data: Data, topicId: Id, blockIds: Id[], outer: Id[]): CardKey[] {
  return blockIds.flatMap((id): CardKey[] => {
    const card: CardKey = [topicId, id]
    if (!data.blocks[id]?.isGroup || outer.includes(id)) return [card]
    const inner = visibleLinksOfTopic(data, id).map((l) => l.blockId)
    return [card, ...cardsOf(data, id, inner, [...outer, id])]
  })
}

/**
 * Vero se `group` è un gruppo che mostra dentro di sé `target`, fra i suoi
 * blocchi o dentro uno dei suoi gruppi: mettere `group` dentro `target` lo
 * farebbe comparire dentro sé stesso (come `Store::shows_inside` in Rust).
 */
export function showsInside(data: Data, group: Id, target: Id): boolean {
  const seen = new Set<Id>()
  const queue = [group]
  while (queue.length > 0) {
    const id = queue.pop() as Id
    if (seen.has(id) || !data.blocks[id]?.isGroup) continue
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
 * Sposta un blocco nella pagina di un altro argomento (per esempio in un
 * gruppo), nella posizione indicata (contando da 0), e rinumera le due
 * pagine, come `Store::move_link_into`. Se il blocco è già collegato
 * all'argomento (succede quando esce da un gruppo verso la pagina del
 * gruppo), il collegamento di partenza si toglie e quello all'argomento si
 * sposta, prendendo la prospettiva, il tipo e il passaggio evidenziato che non
 * ha. I collegamenti alla pagina dei blocchi che entrano in un gruppo li
 * aggiunge la libreria Rust: qui non servono, perché non si vedono.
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

/** Un gruppo mostra sempre il titolo, con cui si comprime (come `Store::set_group` in Rust). */
export function setGroup(data: Data, id: Id, isGroup: boolean): Data {
  return patchBlock(data, id, isGroup ? { isGroup, showTitle: true } : { isGroup })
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
