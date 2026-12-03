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
}

export interface Data {
  blocks: Record<Id, Block>
  links: Record<Id, Link>
}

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
    },
  ]
  const perspectives: [Id, string][] = [
    ['machine-learning', 'Apprendimento di rappresentazioni dai dati.'],
    ['python', 'Implementazione tramite PyTorch e tensori.'],
    ['reti-neurali', 'Attenzione, strati feed-forward, connessioni residuali.'],
    ['matematica', 'Prodotti scalari, algebra lineare, softmax.'],
  ]
  const links: Link[] = perspectives.map(([topicId, perspective]) => ({
    id: `transformer-${topicId}`,
    blockId: 'transformer',
    topicId,
    perspective,
    order: 0,
  }))
  return {
    blocks: Object.fromEntries(blocks.map((b) => [b.id, b])),
    links: Object.fromEntries(links.map((l) => [l.id, l])),
  }
}
