import type { ChainedCommands } from '@tiptap/core'
import { insertImageFromDisk } from './Image'

/**
 * Tipi di elemento che si possono inserire con il menu «/» o scegliere con
 * «Trasforma in» dalla maniglia a sinistra di un paragrafo (passo 4.3).
 * `apply` riceve una catena di comandi già posizionata nel punto giusto.
 */
export interface BlockType {
  id: string
  label: string
  /** Simbolo mostrato nel menu. */
  icon: string
  /** Altre parole con cui si trova il tipo scrivendo dopo «/». */
  keywords: string[]
  apply: (chain: ChainedCommands) => boolean
  /** Falso per gli elementi che non trasformano un paragrafo (per esempio la linea di separazione). */
  turnInto?: boolean
}

const heading = (level: 1 | 2 | 3 | 4): BlockType => ({
  id: `h${level}`,
  label: `Titolo ${level}`,
  icon: `H${level}`,
  keywords: ['titolo', 'heading', `h${level}`],
  apply: (c) => c.clearNodes().setHeading({ level }).run(),
  turnInto: true,
})

export const BLOCK_TYPES: BlockType[] = [
  { id: 'text', label: 'Testo', icon: 'T', keywords: ['testo', 'paragrafo', 'text'], apply: (c) => c.clearNodes().run(), turnInto: true },
  heading(1),
  heading(2),
  heading(3),
  heading(4),
  {
    id: 'bullet',
    label: 'Elenco puntato',
    icon: '•',
    keywords: ['elenco', 'puntato', 'bullet', 'list'],
    apply: (c) => c.clearNodes().toggleBulletList().run(),
    turnInto: true,
  },
  {
    id: 'ordered',
    label: 'Elenco numerato',
    icon: '1.',
    keywords: ['elenco', 'numerato', 'numbered', 'list'],
    apply: (c) => c.clearNodes().toggleOrderedList().run(),
    turnInto: true,
  },
  {
    id: 'task',
    label: 'Cose da fare',
    icon: '☐',
    keywords: ['cose da fare', 'caselle', 'todo', 'to-do', 'task'],
    apply: (c) => c.clearNodes().toggleTaskList().run(),
    turnInto: true,
  },
  {
    id: 'quote',
    label: 'Citazione',
    icon: '❝',
    keywords: ['citazione', 'quote'],
    apply: (c) => c.clearNodes().toggleBlockquote().run(),
    turnInto: true,
  },
  {
    id: 'callout',
    label: 'Callout',
    icon: '💡',
    keywords: ['callout', 'riquadro', 'avviso'],
    apply: (c) => c.clearNodes().setCallout().run(),
    turnInto: true,
  },
  {
    id: 'toggle',
    label: 'Toggle',
    icon: '▸',
    keywords: ['toggle', 'apri', 'chiudi', 'details'],
    // Come in Notion il toggle nuovo è aperto: con Invio dal titolo si scrive nel contenuto.
    apply: (c) => c.clearNodes().setDetails().updateAttributes('details', { open: true }).run(),
    turnInto: true,
  },
  {
    id: 'code',
    label: 'Codice',
    icon: '</>',
    keywords: ['codice', 'code', 'programma', 'script'],
    apply: (c) => c.clearNodes().setCodeBlock().run(),
    turnInto: true,
  },
  {
    id: 'math',
    label: 'Formula',
    icon: '∑',
    keywords: ['formula', 'equazione', 'equation', 'math', 'latex', 'tex'],
    apply: (c) => c.insertContent({ type: 'blockMath', attrs: { latex: '' } }).editMath().run(),
  },
  {
    id: 'inline-math',
    label: 'Formula nella riga',
    icon: '√x',
    keywords: ['formula', 'equazione', 'inline', 'math', 'latex', 'tex'],
    apply: (c) => c.insertContent({ type: 'inlineMath', attrs: { latex: '' } }).editMath().run(),
  },
  {
    id: 'table',
    label: 'Tabella',
    icon: '▦',
    keywords: ['tabella', 'table', 'griglia'],
    apply: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  },
  {
    id: 'image',
    label: 'Immagine',
    icon: '🖼',
    keywords: ['immagine', 'image', 'foto', 'figura', 'picture'],
    apply: (c) =>
      c
        .command(({ editor }) => {
          void insertImageFromDisk(editor)
          return true
        })
        .run(),
  },
  {
    id: 'divider',
    label: 'Linea di separazione',
    icon: '—',
    keywords: ['linea', 'separazione', 'divider', 'separatore'],
    apply: (c) => c.setHorizontalRule().run(),
  },
]

/** Tipi che corrispondono a quello che si è scritto dopo «/», senza distinguere le maiuscole. */
export function filterBlockTypes(query: string): BlockType[] {
  const q = query.trim().toLowerCase()
  if (!q) return BLOCK_TYPES
  return BLOCK_TYPES.filter((t) => t.label.toLowerCase().includes(q) || t.keywords.some((k) => k.includes(q)))
}
