import { useEffect, useMemo, useRef, useState } from 'react'
import { askConfirmation } from '../backend'
import { collapseKey } from '../collapsed'
import type { HighlightSpec } from '../highlights'
import { blockLabel, highlightNeedsReview, type Id, type Link } from '../model'
import { linksOfBlock } from '../operations'
import { useStore } from '../store'
import { RichEditor, type SelectionInfo } from './RichEditor'
import { startBlockDrag } from './blockDrag'
import { TagEditor } from './TagEditor'

/** Valore della voce «+ Nuovo tipo…»: non può coincidere con il nome di un tipo. */
const NEW_KIND = '\u0000nuovo'

interface Props {
  blockId: Id
  /** Pagina in cui compare il blocco: serve a ricordare se il blocco vi è compresso. */
  pageId: Id
  /**
   * Collegamento del blocco alla pagina aperta. Manca per i blocchi trovati
   * dalla condizione di una pagina dinamica: questi blocchi non si spostano
   * e non si tolgono dalla pagina.
   */
  pageLink?: Link
  isFirst?: boolean
  isLast?: boolean
  /** Posizione del blocco nella pagina (contando da 0), per aggiungere un blocco subito sotto. */
  index?: number
  /** Argomenti di cui mostrare per prima la prospettiva, se il blocco è collegato a uno di loro. */
  preferredTopics?: Id[]
}

/**
 * Un blocco dentro una pagina: testo principale condiviso e, sotto, le
 * prospettive del blocco. Le etichette delle prospettive sono una riga
 * compatta; un clic su un'etichetta apre i dettagli di quella prospettiva
 * (tipo del collegamento, passaggio evidenziato, testo aggiuntivo).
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
}: Props) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const collapsed = useStore((s) => s.collapsed.includes(collapseKey(pageId, blockId)))
  const fresh = useStore((s) => s.freshId === blockId)
  const titleRef = useRef<HTMLInputElement>(null)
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

  // Un blocco appena creato si porta in vista con il cursore nel titolo.
  useEffect(() => {
    if (!fresh || !titleRef.current) return
    titleRef.current.focus()
    titleRef.current.scrollIntoView({ block: 'nearest' })
    useStore.setState({ freshId: null })
  }, [fresh])

  if (!block) return null

  const choose = (topicId: Id) => {
    if (topicId === selected?.topicId) setExpanded(!expanded)
    else {
      setSelectedTopic(topicId)
      setExpanded(true)
    }
  }

  const toggle = () => store.setCollapsed(pageId, [block.id], !collapsed)

  return (
    <article
      className={collapsed ? 'block block--collapsed reveal' : 'block reveal'}
      data-block={block.id}
      data-link={pageLink?.id}
    >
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
                title="Trascina per spostare il blocco nella pagina"
                aria-label="Sposta il blocco"
                onPointerDown={(e) => {
                  if (e.button !== 0) return
                  e.preventDefault()
                  startBlockDrag(e.currentTarget, e.clientY, (position) => store.moveTo(pageLink.id, position))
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
            title={collapsed ? 'Mostra il blocco intero' : 'Mostra solo il titolo'}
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
          <input
            ref={titleRef}
            className="block__title"
            value={block.title}
            placeholder="Titolo del blocco"
            onChange={(e) => store.setTitle(block.id, e.target.value)}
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
              const message = `Eliminare «${blockLabel(block)}» da tutte le pagine? Potrai annullare l'eliminazione con Ctrl+Z.`
              if (await askConfirmation('Eliminare il blocco?', message, 'Elimina')) store.deleteBlock(block.id)
            }}
          >
            Elimina
          </button>
        </div>
      </header>

      {!collapsed && (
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

          <section className="perspective">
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
                    title={
                      current && expanded ? 'Chiudi i dettagli della prospettiva' : 'Apri i dettagli della prospettiva'
                    }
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
            {!selected && (
              <p className="empty">Questo blocco non è collegato a nessuna pagina, quindi non ha prospettive.</p>
            )}
            {selected && !expanded && selected.perspective.trim() && (
              // Con i dettagli chiusi resta visibile il testo aggiuntivo della prospettiva scelta.
              <p className="perspective__preview" onClick={() => setExpanded(true)}>
                {selected.perspective}
              </p>
            )}
            {selected && expanded && (
              <PerspectiveDetails link={selected} needsReview={needsReview} selectionText={selectionText} />
            )}
          </section>
        </>
      )}
    </article>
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
