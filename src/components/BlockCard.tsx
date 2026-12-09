import { useCallback, useMemo, useState, type ReactNode } from 'react'
import type { JSONContent } from '@tiptap/react'
import { askConfirmation } from '../backend'
import { collapseKey } from '../collapsed'
import type { HighlightSpec } from '../highlights'
import { blockLabel, highlightNeedsReview, titleLevel, type Id, type Link } from '../model'
import { linksOfBlock, linksOfTopic, showsInside } from '../operations'
import { useStore } from '../store'
import { RichEditor, type SelectionInfo } from './RichEditor'
import { startBlockDrag } from './blockDrag'
import { TagEditor } from './TagEditor'
import { TitleEditor } from './TitleEditor'

/** Valore della voce «+ Nuovo tipo…»: non può coincidere con il nome di un tipo. */
const NEW_KIND = '\u0000nuovo'

/** Vero se il documento non contiene niente: nessun elemento, o un solo paragrafo vuoto. */
function isEmptyDoc(doc: JSONContent): boolean {
  const nodes = doc.content ?? []
  return nodes.length === 0 || (nodes.length === 1 && nodes[0].type === 'paragraph' && !nodes[0].content?.length)
}

interface Props {
  blockId: Id
  /**
   * Argomento in cui compare la scheda: la pagina, oppure il gruppo che
   * contiene il blocco. Serve a ricordare se il blocco vi è compresso.
   */
  pageId: Id
  /**
   * Collegamento del blocco all'argomento in cui compare. Manca per i blocchi
   * trovati dalla condizione di una pagina dinamica: questi blocchi non si
   * spostano e non si tolgono dalla pagina.
   */
  pageLink?: Link
  isFirst?: boolean
  isLast?: boolean
  /** Posizione del blocco nell'elenco (contando da 0), per aggiungere un blocco subito sotto. */
  index?: number
  /** Argomenti di cui mostrare per prima la prospettiva, se il blocco è collegato a uno di loro. */
  preferredTopics?: Id[]
  /**
   * Pagina e gruppi che contengono la scheda: un gruppo che è fra questi non
   * mostra di nuovo i suoi blocchi, altrimenti comparirebbe dentro sé stesso.
   */
  outer?: Id[]
}

/**
 * Un blocco dentro una pagina: titolo, testo principale condiviso e, sotto,
 * le prospettive del blocco. Le etichette delle prospettive sono una riga
 * compatta; un clic su un'etichetta apre i dettagli di quella prospettiva
 * (tipo del collegamento, passaggio evidenziato, testo aggiuntivo).
 * Un gruppo mostra, prima delle prospettive, i blocchi che contiene; il suo
 * testo principale si vede solo se non è vuoto.
 * Un blocco compresso mostra solo la riga del titolo.
 */
export function BlockCard({
  blockId,
  pageId,
  pageLink,
  isFirst = true,
  isLast = true,
  index = 0,
  preferredTopics = [],
  outer = [],
}: Props) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const collapsed = useStore((s) => s.collapsed.includes(collapseKey(pageId, blockId)))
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
  const [selection, setSelection] = useState<SelectionInfo>({ text: '', insideHighlights: [] })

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

  const linkable = useMemo(
    () =>
      Object.values(blocks)
        .filter((b) => b.title.trim() && b.id !== blockId)
        .filter((b) => !blockLinks.some((l) => l.topicId === b.id))
        .sort((a, b) => a.title.localeCompare(b.title)),
    [blocks, blockLinks, blockId],
  )

  // Un blocco appena creato riceve il cursore nel titolo.
  const focused = useCallback(() => useStore.setState({ freshId: null }), [])

  if (!block) return null
  const group = block.isGroup
  const level = titleLevel(block)

  const choose = (topicId: Id) => {
    if (topicId === selected?.topicId) setExpanded(!expanded)
    else {
      setSelectedTopic(topicId)
      setExpanded(true)
    }
  }

  const toggle = () => store.setCollapsed([[pageId, block.id]], !collapsed)

  /** Argomenti in cui il blocco può andare trascinandolo: non sé stesso, non un gruppo che contiene, non dove c'è già. */
  const canDropInto = (topicId: Id) => {
    if (!pageLink || topicId === pageLink.topicId) return true
    const data = { blocks, links, kinds }
    return topicId !== block.id && !blockLinks.some((l) => l.topicId === topicId) && !showsInside(data, block.id, topicId)
  }

  const tabs = (
    <div className="perspective__tabs" role="tablist" aria-label="Prospettive">
      {blockLinks.map((l) => {
        const current = l.topicId === selected?.topicId
        return (
          <button
            key={l.id}
            type="button"
            role="tab"
            aria-selected={current}
            aria-expanded={current && expanded}
            title={current && expanded ? 'Chiudi i dettagli della prospettiva' : 'Apri i dettagli della prospettiva'}
            className={current ? (expanded ? 'chip chip--active chip--open' : 'chip chip--active') : 'chip'}
            onClick={() => choose(l.topicId)}
          >
            {blocks[l.topicId]?.title || blockLabel(blocks[l.topicId])}
            {l.kind && <span className="chip__kind"> · {l.kind}</span>}
            {highlightNeedsReview(l, block) && <span className="chip__review"> · da rivedere</span>}
          </button>
        )
      })}
      {linkable.length > 0 && (
        <select
          className="chip chip--select"
          value=""
          aria-label="Collega a un'altra pagina"
          onChange={(e) => {
            if (!e.target.value) return
            store.link(block.id, e.target.value)
            setSelectedTopic(e.target.value)
            setExpanded(true)
          }}
        >
          <option value="">+ Collega a…</option>
          {linkable.map((b) => (
            <option key={b.id} value={b.id}>
              {b.title}
            </option>
          ))}
        </select>
      )}
    </div>
  )

  const perspectives = (
    <section className="perspective">
      {tabs}
      {!selected && <p className="empty">Questo blocco non è collegato a nessuna pagina, quindi non ha prospettive.</p>}
      {selected && !expanded && selected.perspective.trim() && (
        // Con i dettagli chiusi resta visibile il testo aggiuntivo della prospettiva scelta.
        <p className="perspective__preview" onClick={() => setExpanded(true)}>
          {selected.perspective}
        </p>
      )}
      {selected && expanded && <PerspectiveDetails link={selected} needsReview={needsReview} selectionText={selectionText} />}
    </section>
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
          Questo passaggio è evidenziato nelle prospettive {selection.insideHighlights.join(', ')}: se lo modifichi,
          quelle evidenziazioni andranno riviste.
        </p>
      )}
    </>
  )

  const classes = ['block', 'reveal', `block--t${level}`]
  if (collapsed) classes.push('block--collapsed')
  if (group) classes.push('block--group')

  return (
    <article className={classes.join(' ')} data-block={block.id} data-link={pageLink?.id}>
      <header className="block__head">
        <div className="block__gutter">
          {pageLink && (
            <>
              <button
                type="button"
                className="block__add"
                title="Aggiungi un blocco qui sotto"
                onClick={() => store.createBlockIn(pageLink.topicId, index + 1)}
              >
                +
              </button>
              <button
                type="button"
                className="block__drag"
                title="Trascina per spostare il blocco, anche dentro o fuori da un gruppo"
                aria-label="Sposta il blocco"
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.preventDefault()
                  startBlockDrag(e.currentTarget, e.clientY, canDropInto, ({ topicId, position }) =>
                    topicId === pageLink.topicId
                      ? store.moveTo(pageLink.id, position)
                      : store.moveInto(pageLink.id, topicId, position),
                  )
                }}
              >
                ⠿
              </button>
            </>
          )}
          <button
            type="button"
            className="block__toggle"
            aria-expanded={!collapsed}
            title={
              group
                ? collapsed
                  ? 'Mostra i blocchi del gruppo'
                  : 'Mostra solo il nome del gruppo'
                : collapsed
                  ? 'Mostra il blocco intero'
                  : 'Mostra solo il titolo'
            }
            onClick={toggle}
          >
            {collapsed ? '▸' : '▾'}
          </button>
        </div>
        {collapsed && !block.title.trim() ? (
          // Un blocco senza titolo, compresso, mostra l'inizio del testo; un clic lo espande.
          <button type="button" className="block__label" onClick={toggle}>
            {blockLabel(block)}
          </button>
        ) : (
          <TitleEditor
            block={block}
            className="block__title"
            placeholder={group ? 'Nome del gruppo' : 'Titolo del blocco'}
            levels
            focusNow={fresh}
            onFocused={focused}
          />
        )}
        <TagEditor block={block} />
        <div className="block__actions">
          {pageLink && (
            <>
              <button type="button" title="Sposta su" disabled={isFirst} onClick={() => store.move(pageLink.id, -1)}>
                ↑
              </button>
              <button type="button" title="Sposta giù" disabled={isLast} onClick={() => store.move(pageLink.id, 1)}>
                ↓
              </button>
            </>
          )}
          <button type="button" title="Apri il blocco come pagina" onClick={() => store.open(block.id)}>
            Apri
          </button>
          <button
            type="button"
            title={
              group
                ? 'I blocchi del gruppo restano collegati a lui, ma qui non si vedono più: si vedono aprendolo come pagina'
                : 'Il blocco diventa un gruppo: mostra qui dentro i blocchi che contiene e si comprime al solo nome'
            }
            onClick={() => store.setGroup(block.id, !group)}
          >
            {group ? 'Trasforma in blocco normale' : 'Trasforma in gruppo'}
          </button>
          {pageLink && (
            <button type="button" title="Togli il blocco da questa pagina" onClick={() => store.unlink(pageLink.id)}>
              Togli
            </button>
          )}
          <button
            type="button"
            className="danger"
            title="Elimina il blocco da tutte le pagine"
            onClick={async () => {
              const inside = group ? ' I blocchi del gruppo non vengono eliminati.' : ''
              const message = `Eliminare «${blockLabel(block)}» da tutte le pagine?${inside} Potrai annullare l'eliminazione con Ctrl+Z.`
              if (await askConfirmation(group ? 'Eliminare il gruppo?' : 'Eliminare il blocco?', message, 'Elimina'))
                store.deleteBlock(block.id)
            }}
          >
            Elimina
          </button>
        </div>
      </header>

      {!collapsed &&
        (group ? (
          <>
            {!isEmptyDoc(block.content) && editor}
            {!outer.includes(block.id) && (
              <div className="block__children">
                <BlockList
                  topicId={block.id}
                  outer={[...outer, block.id]}
                  empty={
                    <p className="block-list__empty">
                      Gruppo vuoto: trascina qui un blocco con «⠿», oppure{' '}
                      <button type="button" className="block-list__new" onClick={() => store.createBlockIn(block.id)}>
                        + crea un blocco nel gruppo
                      </button>
                    </p>
                  }
                />
              </div>
            )}
            {perspectives}
          </>
        ) : (
          <>
            {editor}
            {perspectives}
          </>
        ))}
    </article>
  )
}

/**
 * Blocchi collegati a un argomento (una pagina o un gruppo), nel loro ordine.
 * L'elemento ha l'attributo `data-topic`, con cui il trascinamento trova gli
 * elenchi in cui si può lasciare un blocco. `empty` si mostra se l'elenco è vuoto.
 */
export function BlockList({ topicId, outer, empty }: { topicId: Id; outer: Id[]; empty?: ReactNode }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const children = useMemo(() => linksOfTopic({ blocks, links, kinds }, topicId), [blocks, links, kinds, topicId])
  return (
    <div className="block-list" data-topic={topicId}>
      {children.map((l, i) => (
        <BlockCard
          key={l.id}
          blockId={l.blockId}
          pageId={topicId}
          pageLink={l}
          isFirst={i === 0}
          isLast={i === children.length - 1}
          index={i}
          outer={outer}
        />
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
  const kinds = useStore((s) => s.kinds)
  const store = useStore.getState()
  const topicTitle = (id: Id) => blocks[id]?.title || (blocks[id] ? blockLabel(blocks[id]) : '')
  return (
    <>
      <label className="perspective__kind">
        Tipo del collegamento con {blocks[selected.topicId]?.title ?? ''}:{' '}
        <select
          value={selected.kind}
          onChange={(e) => {
            let kind = e.target.value
            if (kind === NEW_KIND) {
              kind = prompt('Nome del nuovo tipo di collegamento:')?.trim() ?? ''
              if (!kind) return
            }
            store.setLinkKind(selected.id, kind)
          }}
        >
          <option value="">nessun tipo</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
          {selected.kind && !kinds.includes(selected.kind) && <option value={selected.kind}>{selected.kind}</option>}
          <option value={NEW_KIND}>+ Nuovo tipo…</option>
        </select>
      </label>
      <div className={needsReview ? 'perspective__highlight perspective__highlight--review' : 'perspective__highlight'}>
        {needsReview ? (
          <span>
            Da rivedere: il passaggio evidenziato «{selected.highlight}» non è più nel testo principale. Seleziona il
            passaggio giusto e premi «Evidenzia la selezione», oppure togli l'evidenziazione.
          </span>
        ) : selected.highlight ? (
          <span>
            Passaggio evidenziato per {topicTitle(selected.topicId)}: «{selected.highlight}»
          </span>
        ) : (
          <span>Nessun passaggio evidenziato per {topicTitle(selected.topicId)}.</span>
        )}
        <span className="perspective__highlight-actions">
          <button
            type="button"
            disabled={!selectionText || selectionText.includes('\n')}
            title={
              selectionText.includes('\n')
                ? 'Seleziona un passaggio dentro un solo paragrafo'
                : 'Seleziona un passaggio nel testo principale, poi premi qui'
            }
            // Il clic non deve togliere la selezione dall'editor.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => store.setHighlight(selected.id, selectionText)}
          >
            Evidenzia la selezione
          </button>
          {selected.highlight && (
            <button type="button" onClick={() => store.setHighlight(selected.id, '')}>
              Togli l'evidenziazione
            </button>
          )}
        </span>
      </div>
      <textarea
        className="perspective__text"
        rows={2}
        value={selected.perspective}
        placeholder={`Testo aggiuntivo per la prospettiva ${blocks[selected.topicId]?.title ?? ''}`}
        onChange={(e) => store.setPerspective(selected.id, e.target.value)}
      />
    </>
  )
}
