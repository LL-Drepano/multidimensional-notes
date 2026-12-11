import type { Id } from '../model'

/** Distanza dal bordo della finestra, in pixel, entro cui la pagina scorre da sola durante il trascinamento. */
const EDGE = 60
/** Pixel di scorrimento a ogni fotogramma vicino al bordo. */
const SPEED = 14

/** Pixel di cui deve muoversi il puntatore, con il tasto premuto sulla maniglia, perché cominci il trascinamento. */
const DRAG_THRESHOLD = 4

/**
 * Pressione sulla maniglia «⠿» di un blocco: se il puntatore si muove di
 * almeno DRAG_THRESHOLD pixel comincia il trascinamento (`startBlockDrag`),
 * se il tasto si rilascia prima è un clic e si chiama `onClick` (che apre il
 * menu del blocco).
 */
export function pressBlockHandle(
  handle: HTMLElement,
  start: { x: number; y: number },
  canDropInto: (topicId: Id) => boolean,
  onDrop: (drop: Drop) => void,
  onClick: () => void,
) {
  const stop = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  }
  const move = (e: PointerEvent) => {
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < DRAG_THRESHOLD) return
    stop()
    startBlockDrag(handle, e.clientY, canDropInto, onDrop)
  }
  const up = () => {
    stop()
    onClick()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

/**
 * Dove lasciare il blocco: l'argomento dell'elenco (pagina o gruppo), la
 * posizione fra le schede che si vedono, contando da 0, e il collegamento
 * della scheda che starà subito dopo (null: in fondo all'elenco).
 */
export interface Drop {
  topicId: Id
  position: number
  before: Id | null
}

/**
 * Trascinamento di un blocco con la maniglia «⠿» della sua scheda. Il blocco
 * si può lasciare nel suo elenco o in un altro elenco della schermata (per
 * esempio dentro un gruppo aperto, o fuori dal gruppo che lo contiene), se
 * `canDropInto` lo permette. Gli elenchi sono gli elementi `.block-list` con
 * l'attributo `data-topic`; fra gli elenchi che contengono il puntatore vale
 * il più interno. Mentre il puntatore si muove, una linea mostra dove andrà il
 * blocco; al rilascio `onDrop` riceve l'elenco e la posizione fra gli altri
 * blocchi dell'elenco. Esc annulla. Si usano gli eventi del puntatore e non il
 * trascinamento HTML, perché nella finestra di Tauri su Windows il
 * trascinamento è intercettato per ricevere i file.
 */
export function startBlockDrag(
  handle: HTMLElement,
  startY: number,
  canDropInto: (topicId: Id) => boolean,
  onDrop: (drop: Drop) => void,
) {
  const article = handle.closest<HTMLElement>('article.block')
  const home = article?.parentElement
  const homeTopic = home?.dataset.topic
  if (!article || !home || !homeTopic) return
  const cardsOf = (list: HTMLElement) =>
    [...list.querySelectorAll<HTMLElement>(':scope > article.block[data-link]')].filter((a) => a !== article)
  const homeCards = [...home.querySelectorAll<HTMLElement>(':scope > article.block[data-link]')]
  const start = homeCards.indexOf(article)
  // Elenchi in cui si può lasciare il blocco: non quelli dentro il blocco stesso.
  const lists = [...document.querySelectorAll<HTMLElement>('.block-list[data-topic]')].filter(
    (l) => !article.contains(l) && (l === home || canDropInto(l.dataset.topic as Id)),
  )
  const depth = (l: HTMLElement) => {
    let n = 0
    for (let e = l.parentElement; e; e = e.parentElement) if (e.classList.contains('block-list')) n++
    return n
  }
  const outermost = [...lists].sort((a, b) => depth(a) - depth(b))[0]

  const line = document.createElement('div')
  line.className = 'block-drop-line'
  document.body.append(line)
  article.classList.add('block--dragging')
  document.body.classList.add('dragging-block')

  let y = startY
  let drop: Drop = { topicId: homeTopic, position: start, before: homeCards[start + 1]?.dataset.link ?? null }
  const place = () => {
    // L'elenco più interno che contiene il puntatore; fuori da tutti, il più esterno.
    const inside = lists.filter((l) => {
      const r = l.getBoundingClientRect()
      return r.top - 4 <= y && y <= r.bottom + 4
    })
    const list = inside.sort((a, b) => depth(b) - depth(a))[0] ?? outermost
    if (!list) return
    const cards = cardsOf(list)
    // Posizione: quanti degli altri blocchi dell'elenco hanno il centro sopra il puntatore.
    const position = cards.filter((a) => {
      const r = a.getBoundingClientRect()
      return r.top + r.height / 2 < y
    }).length
    const next = cards[position]
    drop = { topicId: list.dataset.topic as Id, position, before: next?.dataset.link ?? null }
    const r = list.getBoundingClientRect()
    const top = next
      ? next.getBoundingClientRect().top
      : cards.length > 0
        ? cards[cards.length - 1].getBoundingClientRect().bottom
        : r.top + 2
    line.style.left = `${r.left}px`
    line.style.width = `${r.width}px`
    line.style.top = `${top}px`
  }

  let frame = 0
  const tick = () => {
    if (y < EDGE) window.scrollBy(0, -SPEED)
    else if (y > window.innerHeight - EDGE) window.scrollBy(0, SPEED)
    place()
    frame = requestAnimationFrame(tick)
  }
  const move = (e: PointerEvent) => {
    y = e.clientY
  }
  const finish = (dropped: boolean) => {
    cancelAnimationFrame(frame)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('keydown', key, true)
    line.remove()
    article.classList.remove('block--dragging')
    document.body.classList.remove('dragging-block')
    if (dropped && (drop.topicId !== homeTopic || drop.position !== start)) onDrop(drop)
  }
  const up = () => finish(true)
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    // Esc annulla solo il trascinamento: non deve anche tornare alla pagina precedente.
    e.preventDefault()
    e.stopPropagation()
    finish(false)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('keydown', key, true)
  place()
  frame = requestAnimationFrame(tick)
}
