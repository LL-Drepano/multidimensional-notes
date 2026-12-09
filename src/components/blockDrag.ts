/** Distanza dal bordo della finestra, in pixel, entro cui la pagina scorre da sola durante il trascinamento. */
const EDGE = 60
/** Pixel di scorrimento a ogni fotogramma vicino al bordo. */
const SPEED = 14

/**
 * Trascinamento di un blocco con la maniglia «⠿» della sua scheda. Mentre il
 * puntatore si muove, una linea mostra dove andrà il blocco; al rilascio
 * `onDrop` riceve la nuova posizione, contando da 0 fra gli altri blocchi
 * dello stesso elenco. Esc annulla. Si usano gli eventi del puntatore e non il
 * trascinamento HTML, perché nella finestra di Tauri su Windows il
 * trascinamento è intercettato per ricevere i file.
 */
export function startBlockDrag(handle: HTMLElement, startY: number, onDrop: (position: number) => void) {
  const article = handle.closest<HTMLElement>('article.block')
  const list = article?.parentElement
  if (!article || !list) return
  const items = [...list.querySelectorAll<HTMLElement>(':scope > article.block[data-link]')]
  const start = items.indexOf(article)
  const others = items.filter((a) => a !== article)
  if (start < 0 || others.length === 0) return

  const line = document.createElement('div')
  line.className = 'block-drop-line'
  document.body.append(line)
  article.classList.add('block--dragging')
  document.body.classList.add('dragging-block')

  let y = startY
  let position = start
  // Posizione: quanti degli altri blocchi hanno il centro sopra il puntatore.
  const place = () => {
    position = others.filter((a) => {
      const r = a.getBoundingClientRect()
      return r.top + r.height / 2 < y
    }).length
    const next = others[position]
    const top = next ? next.getBoundingClientRect().top : others[others.length - 1].getBoundingClientRect().bottom
    const r = article.getBoundingClientRect()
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
  const finish = (drop: boolean) => {
    cancelAnimationFrame(frame)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('keydown', key, true)
    line.remove()
    article.classList.remove('block--dragging')
    document.body.classList.remove('dragging-block')
    if (drop && position !== start) onDrop(position)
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
