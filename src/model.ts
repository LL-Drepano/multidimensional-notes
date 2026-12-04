import type { JSONContent } from '@tiptap/react'

export type Id = string

/**
 * Un blocco è l'unica unità di contenuto. Anche le pagine degli argomenti
 * sono blocchi: hanno un titolo e contengono i blocchi collegati a loro.
 */
export interface Block {
  id: Id
  /** Vuoto per i blocchi che non sono usati come pagina. */
  title: string
  /** Testo principale, uguale in tutte le pagine (documento Tiptap). */
  content: JSONContent
  /** I blocchi fissati compaiono nella barra laterale. */
  pinned: boolean
  createdAt: number
  updatedAt: number
  /** Etichette libere del blocco, in ordine alfabetico (vedi normalizeTag). */
  tags: string[]
  /**
   * Condizione di una pagina dinamica: la pagina mostra i blocchi che la
   * soddisfano. null per le pagine normali e per gli altri blocchi.
   */
  condition: Condition | null
}

/**
 * Regola di una condizione; con `not` la regola è negata (per esempio «non
 * ha il tag»).
 * - linked: il blocco è collegato all'argomento `topic` (vuoto: a uno
 *   qualunque) con il tipo `kind` (vuoto: con o senza tipo);
 * - tag: il blocco ha il tag indicato (confrontato nella forma di normalizeTag);
 * - text: titolo, testo principale o prospettive contengono tutte le parole,
 *   come nella ricerca.
 */
export type Rule =
  | { type: 'linked'; topic: Id; kind: string; not: boolean }
  | { type: 'tag'; tag: string; not: boolean }
  | { type: 'text'; words: string; not: boolean }

/** Condizione di una pagina dinamica: con 'all' servono tutte le regole, con 'any' ne basta una. */
export interface Condition {
  mode: 'all' | 'any'
  rules: Rule[]
}

/** Regola con cui comincia una condizione nuova: incompleta, quindi non trova ancora niente. */
export const EMPTY_RULE: Rule = { type: 'tag', tag: '', not: false }

/** Parole di un testo per la ricerca: senza accenti, in minuscolo. */
export function searchWords(text: string): string[] {
  return foldText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

/** Testo senza accenti e in minuscolo, per i confronti della ricerca. */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Falso per le regole ancora da completare (tag o parole vuoti): non contano nella condizione. */
export function ruleIsComplete(rule: Rule): boolean {
  if (rule.type === 'tag') return !!normalizeTag(rule.tag)
  if (rule.type === 'text') return searchWords(rule.words).length > 0
  return true
}

/**
 * Forma unica di un tag: senza «#» iniziale e spazi ai lati, in minuscolo,
 * con i trattini al posto degli spazi interni. Stringa vuota se non resta niente.
 */
export function normalizeTag(tag: string): string {
  return tag.trim().replace(/^#+/, '').trim().toLowerCase().split(/\s+/).filter(Boolean).join('-')
}

/**
 * Collegamento da un blocco a un argomento (un altro blocco).
 * Contiene la prospettiva del blocco per quell'argomento.
 */
export interface Link {
  id: Id
  blockId: Id
  topicId: Id
  /** Testo aggiuntivo che il blocco mostra nella prospettiva di questo argomento. */
  perspective: string
  /** Posizione del blocco nella pagina dell'argomento. */
  order: number
  /** Tipo del collegamento, per esempio «implementazione»; vuoto se non indicato. */
  kind: string
  /**
   * Passaggio del testo principale evidenziato in questa prospettiva, copiato
   * com'era quando è stato scelto; vuoto se non c'è.
   */
  highlight: string
}

/** Vero se il passaggio evidenziato del collegamento non è più nel testo principale del blocco. */
export function highlightNeedsReview(link: Link, block: Block | undefined): boolean {
  return !!link.highlight && !!block && !docToText(block.content).includes(link.highlight)
}

export interface Data {
  blocks: Record<Id, Block>
  links: Record<Id, Link>
  /** Tipi di collegamento disponibili, nell'ordine in cui mostrarli. */
  kinds: string[]
}

/** Tipi di collegamento proposti all'inizio. L'utente può aggiungerne altri. */
export const DEFAULT_KINDS = ['implementazione', 'fondamento matematico', 'esempio', 'parte di']

/** Risultato di una ricerca: le parole trovate nell'estratto sono tra MARK_START e MARK_END. */
export interface SearchHit {
  block: Block
  snippet: string
}

export const MARK_START = '\uE000'
export const MARK_END = '\uE001'

export function newId(): Id {
  return crypto.randomUUID()
}

export function textToDoc(text: string): JSONContent {
  return {
    type: 'doc',
    content: text
      ? [{ type: 'paragraph', content: [{ type: 'text', text }] }]
      : [{ type: 'paragraph' }],
  }
}

/** Testo semplice di un documento Tiptap, per anteprime ed elenchi. */
export function docToText(doc: JSONContent): string {
  if (doc.text) return doc.text
  return (doc.content ?? []).map(docToText).join(doc.type === 'doc' ? '\n' : '')
}

/** Nome da mostrare per un blocco: il titolo o l'inizio del testo. */
export function blockLabel(block: Block): string {
  if (block.title.trim()) return block.title.trim()
  const text = docToText(block.content).trim()
  if (!text) return 'Blocco senza testo'
  return text.length > 40 ? `${text.slice(0, 40)}…` : text
}

/** Dati iniziali: l'esempio del Transformer della pagina Notion. */
export function demoData(): Data {
  const now = Date.now()
  const page = (id: Id, title: string): Block => ({
    id,
    title,
    content: textToDoc(''),
    pinned: true,
    createdAt: now,
    updatedAt: now,
    tags: [],
    condition: null,
  })
  const blocks: Block[] = [
    page('python', 'Python'),
    page('matematica', 'Matematica'),
    page('machine-learning', 'Machine Learning'),
    page('reti-neurali', 'Reti neurali'),
    {
      id: 'transformer',
      title: 'Transformer',
      content: textToDoc(
        "Un Transformer è un'architettura di deep learning basata sull'attenzione, formalizzata tramite operazioni matematiche e implementabile in Python.",
      ),
      pinned: false,
      createdAt: now,
      updatedAt: now,
      tags: [],
      condition: null,
    },
  ]
  const perspectives: [Id, string, string, string][] = [
    ['machine-learning', 'Apprendimento di rappresentazioni dai dati.', 'esempio', 'architettura di deep learning'],
    ['python', 'Implementazione tramite PyTorch e tensori.', 'implementazione', 'implementabile in Python'],
    ['reti-neurali', 'Attenzione, strati feed-forward, connessioni residuali.', 'esempio', "basata sull'attenzione"],
    [
      'matematica',
      'Prodotti scalari, algebra lineare, softmax.',
      'fondamento matematico',
      'formalizzata tramite operazioni matematiche',
    ],
  ]
  const links: Link[] = perspectives.map(([topicId, perspective, kind, highlight]) => ({
    id: `transformer-${topicId}`,
    blockId: 'transformer',
    topicId,
    perspective,
    order: 0,
    kind,
    highlight,
  }))
  return {
    blocks: Object.fromEntries(blocks.map((b) => [b.id, b])),
    links: Object.fromEntries(links.map((l) => [l.id, l])),
    kinds: [...DEFAULT_KINDS],
  }
}
