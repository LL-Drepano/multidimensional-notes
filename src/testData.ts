import type { JSONContent } from '@tiptap/react'
import type { Block, Data, Id, Link } from './model'

/*
 * Dati per i test della parte in TypeScript: l'esempio del Transformer, lo
 * stesso che la libreria Rust mette in un database nuovo, e due funzioni per
 * aggiungere blocchi e collegamenti.
 */

export function textToDoc(text: string): JSONContent {
  return { type: 'doc', content: text ? [{ type: 'paragraph', content: [{ type: 'text', text }] }] : [{ type: 'paragraph' }] }
}

/** Aggiunge un blocco con i campi indicati. */
export function withBlock(data: Data, fields: Partial<Block> & { id: Id }): Data {
  const block: Block = {
    title: '',
    content: textToDoc(''),
    pinned: false,
    createdAt: 0,
    updatedAt: 0,
    tags: [],
    condition: null,
    font: '',
    icon: '',
    cover: '',
    titleDoc: null,
    isGroup: false,
    ...fields,
  }
  return { ...data, blocks: { ...data.blocks, [block.id]: block } }
}

/** Collega un blocco a un argomento, in fondo alla pagina dell'argomento. */
export function withLink(data: Data, blockId: Id, topicId: Id, kind = ''): Data {
  const order = Object.values(data.links).filter((l) => l.topicId === topicId).length
  const link: Link = { id: `${blockId}-${topicId}`, blockId, topicId, perspective: '', order, kind, highlight: '' }
  return { ...data, links: { ...data.links, [link.id]: link } }
}

/** L'esempio del Transformer della pagina Notion del progetto. */
export function demoData(): Data {
  let data: Data = { blocks: {}, links: {}, kinds: ['implementazione', 'fondamento matematico', 'esempio', 'parte di'] }
  for (const [id, title] of [
    ['python', 'Python'],
    ['matematica', 'Matematica'],
    ['machine-learning', 'Machine Learning'],
    ['reti-neurali', 'Reti neurali'],
  ]) {
    data = withBlock(data, { id, title, pinned: true })
  }
  data = withBlock(data, {
    id: 'transformer',
    title: 'Transformer',
    content: textToDoc(
      "Un Transformer è un'architettura di deep learning basata sull'attenzione, formalizzata tramite operazioni matematiche e implementabile in Python.",
    ),
  })
  const perspectives: [Id, string, string, string][] = [
    ['machine-learning', 'Apprendimento di rappresentazioni dai dati.', 'esempio', 'architettura di deep learning'],
    ['python', 'Implementazione tramite PyTorch e tensori.', 'implementazione', 'implementabile in Python'],
    ['reti-neurali', 'Attenzione, strati feed-forward, connessioni residuali.', 'esempio', "basata sull'attenzione"],
    ['matematica', 'Prodotti scalari, algebra lineare, softmax.', 'fondamento matematico', 'formalizzata tramite operazioni matematiche'],
  ]
  for (const [topicId, perspective, kind, highlight] of perspectives) {
    data = withLink(data, 'transformer', topicId, kind)
    const id = `transformer-${topicId}`
    data.links[id] = { ...data.links[id], perspective, highlight }
  }
  return data
}
