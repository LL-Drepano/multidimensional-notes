import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import type { JSONContent } from '@tiptap/react'
import { askConfirmation } from '../confirm'
import { collapseKey } from '../collapsed'
import type { HighlightSpec } from '../highlights'
import { keepInPlace } from '../keepInPlace'
import { blockLabel, highlightNeedsReview, titleLevel, type Id, type Link } from '../model'
import { linksOfBlock, linksOfTopic, positionBefore, showsBlocks, showsInside, visibleLinksOfTopic } from '../operations'
import { useStore } from '../store'
import { RichEditor, type SelectionInfo } from './RichEditor'
import { AddLink } from './AddLink'
import { pressBlockHandle } from './blockDrag'
import { BlockIcon } from './BlockIcon'
import { BlockMenu } from './BlockMenu'
import { ContextMenu } from './ContextMenu'
import { ExistingBlockPicker } from './ExistingBlockPicker'
import { IconPicker } from './IconPicker'
import { TitleEditor } from './TitleEditor'

/** Valori delle voci «+ New type…», «Rename…» e «Delete…»: non possono coincidere con il nome di un tipo. */
const NEW_KIND = '\u0000nuovo'
const RENAME_KIND = '\u0000rinomina'
const DELETE_KIND = '\u0000elimina'

/** Vero se il documento non contiene niente: nessun elemento, o un solo paragrafo vuoto. */
function isEmptyDoc(doc: JSONContent): boolean {
  const nodes = doc.content ?? []
  return nodes.length === 0 || (nodes.length === 1 && nodes[0].type === 'paragraph' && !nodes[0].content?.length)
}

interface Props {
  blockId: Id
  /**
   * Argomento in cui compare la scheda: la pagina, oppure il blocco che
   * contiene il blocco. Serve a ricordare se il blocco vi è compresso.
   */
  pageId: Id
  /**
   * Collegamento del blocco all'argomento in cui compare. Manca per i blocchi
   * trovati dalla condizione di una pagina dinamica: questi blocchi non si
   * spostano e non si tolgono dalla pagina.
   */
  pageLink?: Link
  /**
   * Posizione del collegamento fra tutti quelli dell'argomento (contando da
   * 0, anche quelli che non si vedono), per aggiungere un blocco subito sotto.
   */
  index?: number
  /** Argomenti di cui mostrare per prima la prospettiva, se il blocco è collegato a uno di loro. */
  preferredTopics?: Id[]
  /**
   * Pagina (il primo) e blocchi che contengono la scheda: un blocco che è fra
   * questi non mostra di nuovo i suoi blocchi, altrimenti comparirebbe dentro
   * sé stesso.
   */
  outer?: Id[]
}

/**
 * Un blocco dentro una pagina: titolo, testo principale condiviso e, sotto,
 * le prospettive del blocco. Le etichette delle prospettive sono una riga
 * compatta; un clic su un'etichetta apre i dettagli di quella prospettiva
 * (tipo del collegamento, passaggio evidenziato, testo aggiuntivo).
 * Un blocco con l'interruttore «Show its blocks here» acceso nella pagina
 * aperta (`outer[0]`) è un gruppo: mostra, rientrati, i blocchi che contiene
 * (richiesta dell'utente del 16 dicembre 2026: l'interruttore vale per una
 * pagina, prima un gruppo lo era in tutte); il suo testo principale si vede
 * solo se non è vuoto.
 * Un blocco compresso mostra solo la riga del titolo. Un blocco che non è un
 * gruppo e ha spento «Has page text» non si comprime: non ha il triangolo e
 * sotto il titolo mostra solo le prospettive (richiesta dell'utente dell'11
 * dicembre 2026).
 * Un clic destro su un'etichetta di prospettiva apre un menu che porta alla
 * pagina dell'argomento.
 */
export function BlockCard({
  blockId,
  pageId,
  pageLink,
  index = 0,
  preferredTopics = [],
  outer = [],
}: Props) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const collapsedState = useStore((s) => s.collapsed.includes(collapseKey(pageId, blockId)))
  const fresh = useStore((s) => s.freshId === blockId)
  const store = useStore.getState()
  const block = blocks[blockId]

  const blockLinks = useMemo(() => linksOfBlock({ blocks, links, kinds }, blockId), [blocks, links, kinds, blockId])
  // La prospettiva scelta è indipendente dalla pagina aperta: all'inizio è
  // quella della pagina oppure, nelle pagine dinamiche, quella del primo
  // argomento della condizione a cui il blocco è collegato.
  const [selectedTopic, setSelectedTopic] = useState<Id | undefined>(
    () => pageLink?.topicId ?? preferredTopics.find((t) => blockLinks.some((l) => l.topicId === t)),
  )
  const selected: Link | undefined = blockLinks.find((l) => l.topicId === selectedTopic) ?? pageLink ?? blockLinks[0]
  // I dettagli della prospettiva scelta sono chiusi finché non si clicca la sua etichetta.
  const [expanded, setExpanded] = useState(false)
  // Le etichette dei collegamenti si vedono solo dopo un clic sul pulsante «N links» a destra del titolo,
  // anche con il blocco compresso (richiesta dell'utente del 14 dicembre 2026).
  const [linksOpen, setLinksOpen] = useState(false)
  // Scelta dell'icona, aperta con un clic sull'icona davanti al titolo.
  const [iconOpen, setIconOpen] = useState(false)
  const [selection, setSelection] = useState<SelectionInfo>({ text: '', insideHighlights: [] })
  // Menu del blocco, aperto con un clic sulla maniglia «⠿».
  const [menuOpen, setMenuOpen] = useState(false)
  const handle = useRef<HTMLButtonElement>(null)
  const head = useRef<HTMLElement>(null)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  // Menu del clic destro su un'etichetta di prospettiva: il punto del clic e l'argomento.
  const [chipMenu, setChipMenu] = useState<{ x: number; y: number; topicId: Id } | null>(null)
  const closeChipMenu = useCallback(() => setChipMenu(null), [])

  // Tutti i passaggi evidenziati servono per l'avviso durante la scrittura; si
  // vede solo quello della prospettiva aperta.
  const highlights: HighlightSpec[] = useMemo(
    () =>
      blockLinks
        .filter((l) => l.highlight)
        .map((l) => ({ text: l.highlight, active: expanded && l.id === selected?.id, label: blocks[l.topicId]?.title ?? '' })),
    [blockLinks, selected?.id, blocks, expanded],
  )
  const needsReview = !!selected && highlightNeedsReview(selected, block)
  const selectionText = selection.text.trim()

  // Un blocco appena creato riceve il cursore nel titolo.
  const focused = useCallback(() => useStore.setState({ freshId: null }), [])

  if (!block) return null
  // Pagina aperta: l'interruttore «Show its blocks here» del blocco vale per lei.
  const page = outer[0] ?? pageId
  const placeLink = blockLinks.find((l) => l.topicId === page)
  const group = showsBlocks({ blocks, links, kinds }, block.id, page)
  const level = titleLevel(block)
  // Un blocco con il titolo nascosto mostra solo il testo, come il testo della pagina (12 dicembre 2026).
  const titled = group || block.showTitle
  // Un blocco senza testo da mostrare o senza titolo (e che non è un gruppo) non si comprime.
  const collapsible = group || (block.showText && block.showTitle)
  const collapsed = collapsedState && collapsible

  const choose = (topicId: Id) => {
    if (topicId === selected?.topicId) setExpanded(!expanded)
    else {
      setSelectedTopic(topicId)
      setExpanded(true)
    }
  }

  const toggle = () => {
    // Il titolo resta dov'è: con la pagina scorsa fino in fondo, comprimendo il blocco la pagina
    // risaliva e il titolo scendeva (segnalazione dell'utente del 14 dicembre 2026).
    if (head.current) keepInPlace(head.current)
    store.setCollapsed([[pageId, block.id]], !collapsed)
  }

  /**
   * Argomenti in cui il blocco può andare trascinandolo: non sé stesso, non un
   * gruppo che contiene, non dove c'è già. Può però uscire dal gruppo verso la
   * pagina (o il gruppo) che lo contiene, a cui è già collegato senza vedersi.
   */
  const canDropInto = (topicId: Id) => {
    if (!pageLink || topicId === pageLink.topicId) return true
    const data = { blocks, links, kinds }
    const linked = blockLinks.some((l) => l.topicId === topicId) && !outer.includes(topicId)
    return topicId !== block.id && !linked && !showsInside(data, block.id, topicId)
  }

  const tabs = (
    <div className="perspective__tabs" role="tablist" aria-label="Perspectives">
      {blockLinks.map((l) => {
        const current = l.topicId === selected?.topicId
        return (
          <button
            key={l.id}
            type="button"
            role="tab"
            aria-selected={current}
            aria-expanded={current && expanded}
            title={current && expanded ? 'Close the perspective details' : 'Open the perspective details'}
            // Evidenziata solo l'etichetta con i dettagli aperti (richiesta dell'utente dell'11 dicembre 2026).
            className={current && expanded ? 'chip chip--active chip--open' : 'chip'}
            onClick={() => choose(l.topicId)}
            onContextMenu={(e) => {
              e.preventDefault()
              setChipMenu({ x: e.clientX, y: e.clientY, topicId: l.topicId })
            }}
          >
            {blocks[l.topicId]?.title || blockLabel(blocks[l.topicId])}
            {l.kind && <span className="chip__kind"> · {l.kind}</span>}
            {highlightNeedsReview(l, block) && <span className="chip__review"> · to review</span>}
          </button>
        )
      })}
      <AddLink blockId={block.id} className="chip chip--add" />
      {chipMenu && (
        <ContextMenu
          x={chipMenu.x}
          y={chipMenu.y}
          onClose={closeChipMenu}
          items={[
            {
              label: `Go to “${blocks[chipMenu.topicId]?.title || blockLabel(blocks[chipMenu.topicId])}”`,
              title: 'Open the page of this link, where this block is',
              run: () => store.reveal(block.id, chipMenu.topicId),
            },
          ]}
        />
      )}
    </div>
  )

  // Pulsante a destra del titolo che mostra o nasconde le etichette dei collegamenti.
  const linksButton = blockLinks.length > 0 && (
    <button
      type="button"
      className={linksOpen ? 'block__links block__links--open' : 'block__links'}
      aria-expanded={linksOpen}
      title={linksOpen ? 'Hide the links' : 'Show the pages and blocks this block is linked to, with its perspectives'}
      onClick={() => {
        if (linksOpen) setExpanded(false)
        setLinksOpen(!linksOpen)
      }}
    >
      {blockLinks.length} {blockLinks.length === 1 ? 'link' : 'links'}
      <span className="block__links-arrow" aria-hidden="true">
        ▸
      </span>
    </button>
  )

  // Etichette dei collegamenti, sotto il titolo, e dettagli della prospettiva scelta.
  const perspectives = linksOpen && (
    <section className="perspective">
      {tabs}
      {selected && expanded && <PerspectiveDetails link={selected} needsReview={needsReview} selectionText={selectionText} />}
    </section>
  )

  // Con i dettagli chiusi resta visibile, dopo il testo, il testo aggiuntivo della prospettiva scelta.
  const preview = selected && !expanded && selected.perspective.trim() && (
    <p
      className="perspective__preview"
      onClick={() => {
        setLinksOpen(true)
        setExpanded(true)
      }}
    >
      {selected.perspective}
    </p>
  )

  const editor = (
    <>
      <RichEditor
        content={block.content}
        onChange={(c) => store.setContent(block.id, c)}
        highlights={highlights}
        onSelection={setSelection}
      />
      {selection.insideHighlights.length > 0 && (
        <p className="highlight-warning" role="status">
          This passage is highlighted in the perspectives {selection.insideHighlights.join(', ')}: if you change it, those
          highlights will need a review.
        </p>
      )}
    </>
  )

  const classes = ['block', 'reveal', titled ? `block--t${level}` : 'block--bare']
  if (collapsed) classes.push('block--collapsed')
  // Un blocco che mostra solo il titolo ha sotto lo spazio dei blocchi compressi (richiesta dell'utente del 14 dicembre 2026).
  if (!group && !block.showText && !preview) classes.push('block--title-only')
  if (group) classes.push('block--group')
  if (menuOpen) classes.push('block--menu')

  return (
    <article className={classes.join(' ')} data-block={block.id} data-link={pageLink?.id}>
      <header ref={head} className={titled ? 'block__head' : 'block__head block__head--bare'}>
        <div className="block__gutter">
          {pageLink && (
            <button
              type="button"
              className="block__add"
              title="Add a block below"
              onClick={() => store.createBlockIn(pageLink.topicId, index + 1)}
            >
              +
            </button>
          )}
          <button
            ref={handle}
            type="button"
            className="block__drag"
            title={pageLink ? 'Click for the block options; drag to move the block, also into or out of another block' : 'Block options'}
            aria-label="Block options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onPointerDown={(e) => {
              if (e.button !== 0 || !pageLink) return
              e.preventDefault()
              // Un clic apre il menu; se il puntatore si muove, il blocco si trascina.
              pressBlockHandle(
                e.currentTarget,
                { x: e.clientX, y: e.clientY },
                canDropInto,
                ({ topicId, before }) => {
                  // La posizione conta anche i collegamenti che non si vedono (quelli dei blocchi dentro i gruppi).
                  const s = useStore.getState()
                  const position = positionBefore({ blocks: s.blocks, links: s.links, kinds: s.kinds }, topicId, block.id, before)
                  if (topicId === pageLink.topicId) store.moveTo(pageLink.id, position)
                  else store.moveInto(pageLink.id, topicId, position)
                },
                () => setMenuOpen((open) => !open),
              )
            }}
            onClick={(e) => {
              // Con il mouse, per i blocchi che si trascinano, il clic lo riconosce pressBlockHandle;
              // qui arrivano i clic dei blocchi che non si trascinano e quelli della tastiera (detail 0).
              if (!pageLink || e.detail === 0) setMenuOpen((open) => !open)
            }}
          >
            ⠿
          </button>
          {collapsible ? (
          <button
            type="button"
            className="block__toggle"
            aria-expanded={!collapsed}
            title={
              group
                ? collapsed
                  ? 'Show the blocks inside'
                  : 'Show only the title'
                : collapsed
                  ? 'Show the whole block'
                  : 'Show only the title'
            }
            onClick={toggle}
          >
            {/* Sempre lo stesso triangolo, ruotato quando il blocco è intero: così non cambia posizione. */}
            <span className={collapsed ? 'block__toggle-icon' : 'block__toggle-icon block__toggle-icon--open'}>▸</span>
          </button>
          ) : (
            // Senza triangolo il posto resta vuoto, così il titolo non si sposta.
            <span className="block__toggle block__toggle--none" aria-hidden="true" />
          )}
        </div>
        {/* L'icona del blocco sta davanti al titolo, come in Notion; un clic la cambia (14 dicembre 2026). */}
        {titled && block.icon && (
          <button type="button" className="block__icon" title="Change icon" onClick={() => setIconOpen(true)}>
            <BlockIcon icon={block.icon} />
          </button>
        )}
        {iconOpen && <IconPicker block={block} onClose={() => setIconOpen(false)} />}
        {!titled ? null : collapsed && !block.title.trim() ? (
          // Un blocco senza titolo, compresso, mostra l'inizio del testo; un clic lo espande.
          <button type="button" className="block__label" onClick={toggle}>
            {blockLabel(block)}
          </button>
        ) : (
          <TitleEditor
            block={block}
            className="block__title"
            placeholder="Block title"
            levels
            focusNow={fresh}
            onFocused={focused}
          />
        )}
        {titled && linksButton}
        {menuOpen && (
          <BlockMenu
            anchor={handle}
            block={block}
            pageLink={pageLink}
            placeLink={placeLink}
            outer={outer}
            onIcon={titled ? () => setIconOpen(true) : undefined}
            onClose={closeMenu}
          />
        )}
      </header>
      {titled && perspectives}

      {!collapsed &&
        (group ? (
          <>
            {block.showText && !isEmptyDoc(block.content) && editor}
            {!outer.includes(block.id) && (
              <div className="block__children">
                <BlockList
                  topicId={block.id}
                  outer={[...outer, block.id]}
                  empty={<p className="block-list__empty">No blocks inside: drag a block here with “⠿”, or add one below.</p>}
                />
                <InnerNew containerId={block.id} />
              </div>
            )}
            {preview}
          </>
        ) : (
          <>
            {block.showText && editor}
            {/* Un blocco con il titolo nascosto non mostra né le etichette né il testo delle prospettive. */}
            {titled && preview}
          </>
        ))}
    </article>
  )
}

/**
 * «+ New block» e «Add an existing block» in fondo ai blocchi che un blocco
 * mostra nella pagina, come in fondo alla pagina (richiesta dell'utente del
 * 21 dicembre 2026: per mettere «Limite di una funzione», già dentro
 * «Limite», anche dentro «Funzione» bisognava aprire «Funzione» come pagina,
 * o usare «+ Add link» del blocco). La ricerca propone anche i blocchi che
 * sono già nella pagina dentro altri blocchi, non quelli già dentro questo
 * blocco né quelli che lo contengono.
 */
function InnerNew({ containerId }: { containerId: Id }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const candidates = useMemo(() => {
    const data = { blocks, links, kinds }
    const inside = new Set(linksOfTopic(data, containerId).map((l) => l.blockId))
    return Object.values(blocks).filter(
      (b) => b.id !== containerId && !inside.has(b.id) && !showsInside(data, b.id, containerId),
    )
  }, [blocks, links, kinds, containerId])
  return (
    <div className="block__new">
      <button type="button" className="page__new-block" onClick={() => useStore.getState().createBlockIn(containerId)}>
        + New block
      </button>
      {candidates.length > 0 && <ExistingBlockPicker topicId={containerId} candidates={candidates} />}
    </div>
  )
}

/**
 * Blocchi collegati a un argomento (una pagina o un blocco che vi mostra i
 * suoi blocchi), nel loro ordine, tranne quelli che si vedono dentro un altro
 * blocco dell'elenco.
 * L'elemento ha l'attributo `data-topic`, con cui il trascinamento trova gli
 * elenchi in cui si può lasciare un blocco. `empty` si mostra se l'elenco è vuoto.
 */
export function BlockList({ topicId, outer, empty }: { topicId: Id; outer: Id[]; empty?: ReactNode }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  // I blocchi che si vedono dentro un altro blocco dell'elenco non si ripetono fuori da quel blocco.
  const all = useMemo(() => linksOfTopic({ blocks, links, kinds }, topicId), [blocks, links, kinds, topicId])
  const children = useMemo(() => visibleLinksOfTopic({ blocks, links, kinds }, topicId), [blocks, links, kinds, topicId])
  return (
    <div className="block-list" data-topic={topicId}>
      {children.map((l) => (
        <BlockCard key={l.id} blockId={l.blockId} pageId={topicId} pageLink={l} index={all.indexOf(l)} outer={outer} />
      ))}
      {children.length === 0 && empty}
    </div>
  )
}

/** Tipo, passaggio evidenziato e testo aggiuntivo della prospettiva scelta. */
function PerspectiveDetails({
  link: selected,
  needsReview,
  selectionText,
}: {
  link: Link
  needsReview: boolean
  selectionText: string
}) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const store = useStore.getState()
  const topicTitle = (id: Id) => blocks[id]?.title || (blocks[id] ? blockLabel(blocks[id]) : '')
  const kind = selected.kind

  const renameKind = () => {
    const name = prompt(`New name of the link type “${kind}” (it changes in every link that has it):`, kind)?.trim()
    if (name && name !== kind) store.renameKind(kind, name)
  }
  const deleteKind = async () => {
    const used = Object.values(links).filter((l) => l.kind === kind).length
    const message = `${used === 1 ? 'One link has' : `${used} links have`} this type and will be left without a type. You can undo with Ctrl+Z.`
    if (await askConfirmation(`Delete the link type “${kind}”?`, message, 'Delete')) store.deleteKind(kind)
  }
  return (
    <>
      <label className="perspective__kind">
        Link type for {blocks[selected.topicId]?.title ?? ''}:{' '}
        <select
          value={selected.kind}
          onChange={(e) => {
            let choice = e.target.value
            if (choice === RENAME_KIND) return renameKind()
            if (choice === DELETE_KIND) return void deleteKind()
            if (choice === NEW_KIND) {
              choice = prompt('Name of the new link type:')?.trim() ?? ''
              if (!choice) return
            }
            store.setLinkKind(selected.id, choice)
          }}
        >
          <option value="">no type</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
          {selected.kind && !kinds.includes(selected.kind) && <option value={selected.kind}>{selected.kind}</option>}
          <option value={NEW_KIND}>+ New type…</option>
          {kind && <option value={RENAME_KIND}>Rename “{kind}”…</option>}
          {kind && kinds.includes(kind) && <option value={DELETE_KIND}>Delete “{kind}”…</option>}
        </select>
      </label>
      <div className={needsReview ? 'perspective__highlight perspective__highlight--review' : 'perspective__highlight'}>
        {needsReview ? (
          <span>
            To review: the highlighted passage “{selected.highlight}” is no longer in the main text. Select the right
            passage and press “Highlight selection”, or remove the highlight.
          </span>
        ) : selected.highlight ? (
          <span>
            Passage highlighted for {topicTitle(selected.topicId)}: “{selected.highlight}”
          </span>
        ) : (
          <span>No passage highlighted for {topicTitle(selected.topicId)}.</span>
        )}
        <span className="perspective__highlight-actions">
          <button
            type="button"
            disabled={!selectionText || selectionText.includes('\n')}
            title={
              selectionText.includes('\n')
                ? 'Select a passage within a single paragraph'
                : 'Select a passage in the main text, then press here'
            }
            // Il clic non deve togliere la selezione dall'editor.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => store.setHighlight(selected.id, selectionText)}
          >
            Highlight selection
          </button>
          {selected.highlight && (
            <button type="button" onClick={() => store.setHighlight(selected.id, '')}>
              Remove highlight
            </button>
          )}
        </span>
      </div>
      <textarea
        className="perspective__text"
        rows={2}
        value={selected.perspective}
        placeholder={`Additional text for the ${blocks[selected.topicId]?.title ?? ''} perspective`}
        onChange={(e) => store.setPerspective(selected.id, e.target.value)}
      />
    </>
  )
}
