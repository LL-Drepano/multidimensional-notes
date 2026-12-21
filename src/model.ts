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
  /**
   * Condizione di una pagina dinamica: la pagina mostra i blocchi che la
   * soddisfano. null per le pagine normali e per gli altri blocchi.
   */
  condition: Condition | null
  /** Carattere della pagina: vuoto (predefinito), «serif» o «mono». */
  font: string
  /** Icona della pagina: un'emoji, oppure vuoto. */
  icon: string
  /** Copertina della pagina: vuoto, un'immagine («files/<nome>») o una sfumatura («gradient:1» … «gradient:8»). */
  cover: string
  /**
   * Titolo con la sua formattazione: documento Tiptap con un solo elemento,
   * un paragrafo o un titolo di livello da 1 a 3. `title` ne è il testo
   * semplice. null per i titoli mai formattati (vedi titleDocOf).
   */
  titleDoc: JSONContent | null
  /** Falso se la pagina non mostra il suo testo principale («Has page text» nel menu «⋯»). */
  showText: boolean
  /** Vero se la pagina mostra il suo grafo («Show page graph» nel menu «⋯»). */
  showGraph: boolean
  /**
   * Falso se il blocco, nelle pagine in cui compare, mostra solo il suo testo,
   * senza titolo, triangolo ed etichette («Has title» nel menu del blocco).
   * Il titolo resta salvato e resta il nome del blocco. Un blocco che mostra
   * i suoi blocchi in una pagina (Link.showBlocks) mostra sempre il titolo.
   */
  showTitle: boolean
}

/** Livello dei titoli mai formattati: è quello con cui si mostravano prima che i titoli si potessero formattare. */
export const DEFAULT_TITLE_LEVEL = 3

/**
 * Documento del titolo di un blocco: quello salvato oppure, per un titolo mai
 * formattato, un titolo di livello DEFAULT_TITLE_LEVEL con il testo del titolo
 * (un paragrafo vuoto se il titolo è vuoto), come `title_doc_of` in Rust.
 */
export function titleDocOf(block: Block): JSONContent {
  if (block.titleDoc) return block.titleDoc
  if (!block.title) return { type: 'doc', content: [{ type: 'paragraph' }] }
  return {
    type: 'doc',
    content: [{ type: 'heading', attrs: { level: DEFAULT_TITLE_LEVEL }, content: [{ type: 'text', text: block.title }] }],
  }
}

/** Livello del titolo di un blocco: 0 per il testo normale, da 1 a 3 per i titoli. */
export function titleLevel(block: Block): number {
  const first = titleDocOf(block).content?.[0]
  return first?.type === 'heading' ? Number(first.attrs?.level ?? DEFAULT_TITLE_LEVEL) : 0
}

/** Testo semplice del documento di un titolo, su una sola riga, senza spazi all'inizio e alla fine (come `title_text` in Rust). */
export function titleText(doc: JSONContent): string {
  return docToText(doc).replace(/[\r\n]/g, ' ').trim()
}

/**
 * Regola di una condizione; con `not` la regola è negata (per esempio «non
 * è collegato a Python»). I tag e le regole sui tag sono stati tolti l'11
 * dicembre 2026, su richiesta dell'utente.
 * - linked: il blocco è collegato all'argomento `topic` (vuoto: a uno
 *   qualunque) con il tipo `kind` (vuoto: con o senza tipo);
 * - text: titolo, testo principale o prospettive contengono tutte le parole,
 *   come nella ricerca.
 */
export type Rule =
  | { type: 'linked'; topic: Id; kind: string; not: boolean }
  | { type: 'text'; words: string; not: boolean }

/** Condizione di una pagina dinamica: con 'all' servono tutte le regole, con 'any' ne basta una. */
export interface Condition {
  mode: 'all' | 'any'
  rules: Rule[]
}

/** Regola con cui comincia una condizione nuova: incompleta, quindi non trova ancora niente. */
export const EMPTY_RULE: Rule = { type: 'text', words: '', not: false }

/** Parole di un testo per la ricerca: senza accenti, in minuscolo. */
export function searchWords(text: string): string[] {
  return foldText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

/** Testo senza accenti e in minuscolo, per i confronti della ricerca. */
export function foldText(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
}

/** Falso per le regole ancora da completare (parole vuote): non contano nella condizione. */
export function ruleIsComplete(rule: Rule): boolean {
  if (rule.type === 'text') return searchWords(rule.words).length > 0
  return true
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
  /**
   * Vero se il blocco, nella pagina dell'argomento, mostra dentro di sé,
   * rientrati, i blocchi collegati a lui, come un gruppo (interruttore «Show
   * its blocks here», richiesta dell'utente del 16 dicembre 2026). Vale in
   * tutta la pagina, anche per il blocco che vi compare dentro un altro
   * blocco (come `Link::show_blocks` in Rust).
   */
  showBlocks: boolean
  /**
   * Vero se il blocco si vede direttamente nella pagina dell'argomento anche
   * quando la pagina lo mostra già dentro un altro blocco (richiesta
   * dell'utente del 21 dicembre 2026; come `Link::direct` in Rust). Si
   * accende con «Add an existing block» in fondo alla pagina.
   */
  direct: boolean
}

/** Blocco eliminato, con i collegamenti in cui compariva: serve per ripristinarlo. */
export interface DeletedBlock {
  block: Block
  links: Link[]
}

/** Tipo di collegamento tolto dall'elenco, con quello che serve per ripristinarlo. */
export interface DeletedKind {
  name: string
  position: number
  links: Id[]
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

/** Risultato di una ricerca: le parole trovate nell'estratto sono tra MARK_START e MARK_END. */
export interface SearchHit {
  block: Block
  snippet: string
}

export const MARK_START = '\uE000'
export const MARK_END = '\uE001'

/** Testo semplice di un documento Tiptap, per anteprime ed elenchi. */
export function docToText(doc: JSONContent): string {
  if (doc.text) return doc.text
  return (doc.content ?? []).map(docToText).join(doc.type === 'doc' ? '\n' : '')
}

/** Nome da mostrare per un blocco: il titolo o l'inizio del testo. */
export function blockLabel(block: Block): string {
  if (block.title.trim()) return block.title.trim()
  const text = docToText(block.content).trim()
  if (!text) return 'Empty block'
  return text.length > 40 ? `${text.slice(0, 40)}…` : text
}
