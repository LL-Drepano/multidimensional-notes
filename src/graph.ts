import { blockLabel, type Data, type Id } from './model'

export interface GraphNode {
  id: Id
  label: string
  /** Le pagine (blocchi con un titolo) sono disegnate più grandi. */
  isPage: boolean
}

export interface GraphEdge {
  id: Id
  /** Il blocco collegato. */
  source: Id
  /** L'argomento a cui è collegato. */
  target: Id
  kind: string
}

export interface GraphData {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/** Nome usato nel filtro per i collegamenti senza tipo. */
export const NO_KIND = 'senza tipo'

/** Grafo di tutti i blocchi; i collegamenti dei tipi in `hiddenKinds` non compaiono. */
export function fullGraph(data: Data, hiddenKinds: ReadonlySet<string> = new Set()): GraphData {
  const nodes = Object.values(data.blocks).map((b) => ({ id: b.id, label: blockLabel(b), isPage: !!b.title.trim() }))
  const edges = Object.values(data.links)
    .filter((l) => data.blocks[l.blockId] && data.blocks[l.topicId])
    .filter((l) => !hiddenKinds.has(l.kind || NO_KIND))
    .map((l) => ({ id: l.id, source: l.blockId, target: l.topicId, kind: l.kind }))
  return { nodes, edges }
}

/**
 * Grafo piccolo di una pagina: la pagina, i blocchi collegati alla pagina e
 * le altre pagine a cui questi blocchi sono collegati.
 */
export function localGraph(data: Data, pageId: Id): GraphData {
  const links = Object.values(data.links).filter((l) => data.blocks[l.blockId] && data.blocks[l.topicId])
  const children = new Set(links.filter((l) => l.topicId === pageId).map((l) => l.blockId))
  const edges = links.filter((l) => l.topicId === pageId || children.has(l.blockId))
  const ids = new Set<Id>([pageId])
  for (const l of edges) {
    ids.add(l.blockId)
    ids.add(l.topicId)
  }
  const nodes = [...ids]
    .map((id) => data.blocks[id])
    .filter((b) => b)
    .map((b) => ({ id: b.id, label: blockLabel(b), isPage: !!b.title.trim() }))
  return {
    nodes,
    edges: edges.map((l) => ({ id: l.id, source: l.blockId, target: l.topicId, kind: l.kind })),
  }
}
