import type { ChainedCommands, Editor } from '@tiptap/core'
import { createElement, type ReactNode } from 'react'
import { ColumnsIcon, ImageIcon, TableIcon } from './icons'
import { insertImageFromDisk } from './Image'

/**
 * Tipi di elemento che si possono inserire con il menu «/» o scegliere con
 * «Trasforma in» dalla maniglia a sinistra di un paragrafo (passo 4.3).
 * `apply` riceve una catena di comandi già posizionata nel punto giusto.
 */
/** Sezioni del menu «/», come in Notion (richiesta dell'utente del 19 dicembre 2026). */
export type BlockGroup = 'basic' | 'media' | 'advanced' | 'inline'

/** Nomi delle sezioni, nell'ordine del menu. */
export const BLOCK_GROUPS: Record<BlockGroup, string> = {
  basic: 'Basic blocks',
  media: 'Media',
  advanced: 'Advanced blocks',
  inline: 'Inline',
}

export interface BlockType {
  id: string
  /** Sezione del menu «/». BLOCK_TYPES tiene insieme i tipi della stessa sezione, nell'ordine di BLOCK_GROUPS. */
  group: BlockGroup
  label: string
  /** Simbolo mostrato nel menu: un testo breve o un disegno. */
  icon: ReactNode
  /** Altre parole con cui si trova il tipo scrivendo dopo «/». */
  keywords: string[]
  apply: (chain: ChainedCommands) => boolean
  /** Falso per gli elementi che non trasformano un paragrafo (per esempio la linea di separazione). */
  turnInto?: boolean
  /** Comando per trasformare l'elemento con il cursore, se è diverso da `apply` (per esempio la tabella). */
  turn?: (chain: ChainedCommands) => boolean
  /** Vero se l'elemento con il cursore è di questo tipo: serve a mostrare il tipo nel menu sul testo. */
  active?: (editor: Editor) => boolean
}

const heading = (level: 1 | 2 | 3 | 4): BlockType => ({
  id: `h${level}`,
  group: 'basic',
  label: `Heading ${level}`,
  icon: `H${level}`,
  keywords: ['titolo', 'heading', `h${level}`],
  apply: (c) => c.clearNodes().setHeading({ level }).run(),
  turnInto: true,
  active: (e) => e.isActive('heading', { level }),
})

export const BLOCK_TYPES: BlockType[] = [
  // Elementi di base, come «Basic blocks» nel menu «/» di Notion.
  { id: 'text', group: 'basic', label: 'Normal text', icon: 'T', keywords: ['text', 'paragraph', 'testo', 'paragrafo'], apply: (c) => c.clearNodes().run(), turnInto: true },
  heading(1),
  heading(2),
  heading(3),
  heading(4),
  {
    id: 'bullet',
    group: 'basic',
    label: 'Bulleted list',
    icon: '•',
    keywords: ['elenco', 'puntato', 'bullet', 'list'],
    apply: (c) => c.clearNodes().toggleBulletList().run(),
    turnInto: true,
    active: (e) => e.isActive('bulletList'),
  },
  {
    id: 'ordered',
    group: 'basic',
    label: 'Numbered list',
    icon: '1.',
    keywords: ['elenco', 'numerato', 'numbered', 'list'],
    apply: (c) => c.clearNodes().toggleOrderedList().run(),
    turnInto: true,
    active: (e) => e.isActive('orderedList'),
  },
  {
    id: 'task',
    group: 'basic',
    label: 'To-do list',
    icon: '☐',
    keywords: ['cose da fare', 'caselle', 'todo', 'to-do', 'task'],
    apply: (c) => c.clearNodes().toggleTaskList().run(),
    turnInto: true,
    active: (e) => e.isActive('taskList'),
  },
  {
    id: 'toggle',
    group: 'basic',
    label: 'Toggle',
    icon: '▸',
    keywords: ['toggle', 'apri', 'chiudi', 'details'],
    // Come in Notion il toggle nuovo è aperto: con Invio dal titolo si scrive nel contenuto.
    apply: (c) => c.clearNodes().setDetails().updateAttributes('details', { open: true }).run(),
    turnInto: true,
    active: (e) => e.isActive('details'),
  },
  {
    id: 'quote',
    group: 'basic',
    label: 'Quote',
    icon: '❝',
    keywords: ['citazione', 'quote'],
    apply: (c) => c.clearNodes().toggleBlockquote().run(),
    turnInto: true,
    active: (e) => e.isActive('blockquote'),
  },
  {
    id: 'callout',
    group: 'basic',
    label: 'Callout',
    icon: '💡',
    keywords: ['callout', 'riquadro', 'avviso'],
    apply: (c) => c.clearNodes().setCallout().run(),
    turnInto: true,
    active: (e) => e.isActive('callout'),
  },
  {
    id: 'divider',
    group: 'basic',
    label: 'Divider',
    icon: '—',
    keywords: ['linea', 'separazione', 'divider', 'separatore'],
    apply: (c) => c.setHorizontalRule().run(),
  },
  {
    id: 'table',
    group: 'basic',
    label: 'Table',
    icon: createElement(TableIcon),
    keywords: ['tabella', 'table', 'griglia'],
    apply: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    turnInto: true,
    turn: turnIntoTable,
    active: (e) => e.isActive('table'),
  },
  // Immagini e codice, come «Media» in Notion.
  {
    id: 'image',
    group: 'media',
    label: 'Image',
    icon: createElement(ImageIcon),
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
    id: 'code',
    group: 'media',
    label: 'Code',
    icon: '</>',
    keywords: ['codice', 'code', 'programma', 'script'],
    apply: (c) => c.clearNodes().setCodeBlock().run(),
    turnInto: true,
    active: (e) => e.isActive('codeBlock'),
  },
  // Formule e colonne, come «Advanced blocks» in Notion.
  {
    id: 'math',
    group: 'advanced',
    label: 'Formula',
    icon: '∑',
    keywords: ['formula', 'equazione', 'equation', 'math', 'latex', 'tex'],
    apply: (c) => c.insertContent({ type: 'blockMath', attrs: { latex: '' } }).editMath().run(),
  },
  // Colonne, come in Notion (19 dicembre 2026): si possono fare anche trascinando un elemento accanto a un altro.
  ...[2, 3, 4].map(
    (n): BlockType => ({
      id: `columns-${n}`,
      group: 'advanced',
      label: `${n} columns`,
      icon: createElement(ColumnsIcon, { count: n }),
      keywords: ['colonne', 'columns', 'affiancati', 'side by side', `${n}`],
      apply: (c) => c.insertColumns(n).run(),
    }),
  ),
  // Elementi dentro una riga di testo, come «Inline» in Notion.
  {
    id: 'inline-math',
    group: 'inline',
    label: 'Inline formula',
    icon: '√x',
    keywords: ['formula', 'equazione', 'inline', 'math', 'latex', 'tex'],
    apply: (c) => c.insertContent({ type: 'inlineMath', attrs: { latex: '' } }).editMath().run(),
  },
]

/**
 * Trasforma l'elemento con il cursore (il figlio diretto del documento o di
 * una colonna) in una tabella di 3 righe e 3 colonne, con la prima riga come
 * intestazione: il contenuto dell'elemento va nella prima cella.
 */
function turnIntoTable(c: ChainedCommands): boolean {
  return c
    .command(({ state, tr, dispatch }) => {
      const { $from } = state.selection
      const { table, tableRow, tableHeader, tableCell, paragraph } = state.schema.nodes
      if ($from.depth < 1 || !table || !tableRow || !tableHeader || !tableCell || !paragraph) return false
      // L'elemento del testo o di una colonna che contiene il cursore.
      let depth = 1
      while (depth < $from.depth && $from.node(depth).type.name === 'columns') depth += 2
      const node = $from.node(depth)
      if (node.type === table || node.type.name === 'columns') return false
      const first = node.isTextblock ? node.content : node.textContent ? state.schema.text(node.textContent) : undefined
      const cell = (type: typeof tableCell, content?: typeof first) => type.create(null, paragraph.create(null, content))
      const header = tableRow.create(null, [cell(tableHeader, first), cell(tableHeader), cell(tableHeader)])
      const row = () => tableRow.create(null, [cell(tableCell), cell(tableCell), cell(tableCell)])
      if (dispatch) tr.replaceWith($from.before(depth), $from.after(depth), table.create(null, [header, row(), row()]))
      return true
    })
    .run()
}

/** Il tipo dell'elemento con il cursore fra quelli di «Turn into»; «Normal text» se non è nessuno degli altri. */
export function activeBlockType(editor: Editor): BlockType {
  return BLOCK_TYPES.find((t) => t.turnInto && t.active?.(editor)) ?? BLOCK_TYPES[0]
}

/** Tipi che corrispondono a quello che si è scritto dopo «/», senza distinguere le maiuscole. */
export function filterBlockTypes(query: string): BlockType[] {
  const q = query.trim().toLowerCase()
  if (!q) return BLOCK_TYPES
  return BLOCK_TYPES.filter((t) => t.label.toLowerCase().includes(q) || t.keywords.some((k) => k.includes(q)))
}
