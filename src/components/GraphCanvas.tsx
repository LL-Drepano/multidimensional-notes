import cytoscape, { type Core } from 'cytoscape'
import { useEffect, useRef } from 'react'
import type { GraphData } from '../graph'
import type { Id } from '../model'
import { useStore } from '../store'

interface Props {
  graph: GraphData
  /** Punto da mettere in risalto, per esempio la pagina aperta. */
  focusId?: Id
  onOpen: (id: Id) => void
  className?: string
}

/** Colori presi dalle variabili CSS, così il grafo segue il tema chiaro o scuro. */
function themeColors() {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  return { text: v('--text'), muted: v('--muted'), accent: v('--accent'), border: v('--border'), card: v('--card') }
}

/**
 * Disegna un grafo con Cytoscape.js. I punti si dispongono con il metodo «a
 * forze» (layout cose): i punti si respingono e i collegamenti li avvicinano.
 */
export function GraphCanvas({ graph, focusId, onOpen, className = 'graph' }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const onOpenRef = useRef(onOpen)
  useEffect(() => {
    onOpenRef.current = onOpen
  }, [onOpen])

  // La chiave cambia solo se cambiano punti o collegamenti, non a ogni tasto premuto.
  const key = JSON.stringify(graph)
  // Con il tema cambiano i colori: il grafo va ridisegnato.
  const theme = useStore((s) => s.theme)

  useEffect(() => {
    if (!container.current) return
    const g = JSON.parse(key) as GraphData
    const c = themeColors()
    const cy: Core = cytoscape({
      container: container.current,
      elements: [
        ...g.nodes.map((n) => ({ data: { id: n.id, label: n.label, page: n.isPage ? 1 : 0, focus: n.id === focusId ? 1 : 0 } })),
        ...g.edges.map((e) => ({ data: { id: e.id, source: e.source, target: e.target, label: e.kind } })),
      ],
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'font-size': 11,
            color: c.text,
            'text-valign': 'bottom',
            'text-margin-y': 4,
            'text-wrap': 'ellipsis',
            'text-max-width': '140px',
            width: 14,
            height: 14,
            'background-color': c.muted,
          },
        },
        { selector: 'node[page = 1]', style: { width: 26, height: 26, 'background-color': c.accent, 'font-weight': 'bold' } },
        { selector: 'node[focus = 1]', style: { 'border-width': 3, 'border-color': c.text } },
        {
          selector: 'edge',
          style: {
            width: 1.5,
            'line-color': c.border,
            'target-arrow-color': c.border,
            'target-arrow-shape': 'triangle',
            'curve-style': 'bezier',
            label: 'data(label)',
            'font-size': 9,
            color: c.muted,
            'text-rotation': 'autorotate',
            'text-background-color': c.card,
            'text-background-opacity': 1,
            'text-background-padding': '1px',
          },
        },
      ],
      layout: {
        name: 'cose',
        animate: false,
        padding: 30,
        // Le etichette contano come parte del punto, così non si sovrappongono.
        nodeDimensionsIncludeLabels: true,
        nodeRepulsion: () => 40000,
        idealEdgeLength: () => 140,
      },
      // Velocità dello zoom con la rotella del mouse: 0.6 è il doppio del valore usato prima.
      wheelSensitivity: 0.6,
    })
    cy.on('tap', 'node', (e) => onOpenRef.current(e.target.id()))
    return () => cy.destroy()
  }, [key, focusId, theme])

  return <div ref={container} className={className} />
}
