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
    condition: null,
    font: '',
    icon: '',
    cover: '',
    titleDoc: null,
    showText: true,
    showGraph: false,
    showTitle: true,
    ...fields,
  }
  return { ...data, blocks: { ...data.blocks, [block.id]: block } }
}

/**
 * Collega un blocco a un argomento, in fondo alla pagina dell'argomento; con
 * `showBlocks` il blocco mostra i suoi blocchi nella pagina dell'argomento.
 */
export function withLink(data: Data, blockId: Id, topicId: Id, kind = '', showBlocks = false): Data {
  const order = Object.values(data.links).filter((l) => l.topicId === topicId).length
  const link: Link = { id: `${blockId}-${topicId}`, blockId, topicId, perspective: '', order, kind, highlight: '', showBlocks, direct: false }
  return { ...data, links: { ...data.links, [link.id]: link } }
}

/** L'esempio del Transformer della pagina Notion del progetto. */
export function demoData(): Data {
  let data: Data = { blocks: {}, links: {}, kinds: ['implementation', 'foundation', 'example', 'part of'] }
  for (const [id, title] of [
    ['python', 'Python'],
    ['matematica', 'Mathematics'],
    ['machine-learning', 'Machine Learning'],
    ['reti-neurali', 'Neural networks'],
  ]) {
    data = withBlock(data, { id, title, pinned: true })
  }
  data = withBlock(data, {
    id: 'transformer',
    title: 'Transformer',
    content: textToDoc(
      'A Transformer is a deep learning architecture based on attention, formalized through mathematical operations and implementable in Python.',
    ),
  })
  const perspectives: [Id, string, string, string][] = [
    ['machine-learning', 'Learning representations from data.', 'example', 'deep learning architecture'],
    ['python', 'Implemented with PyTorch and tensors.', 'implementation', 'implementable in Python'],
    ['reti-neurali', 'Attention, feed-forward layers, residual connections.', 'example', 'based on attention'],
    ['matematica', 'Dot products, linear algebra, softmax.', 'foundation', 'formalized through mathematical operations'],
  ]
  for (const [topicId, perspective, kind, highlight] of perspectives) {
    data = withLink(data, 'transformer', topicId, kind)
    const id = `transformer-${topicId}`
    data.links[id] = { ...data.links[id], perspective, highlight }
  }
  return data
}
