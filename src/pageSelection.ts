import type { EditorView } from '@tiptap/pm/view'
import { dataUrlOf, imagesIn, rewriteWhenImagesReady } from './editor/clipboardImages'
import { ESCAPE_MENUS } from './escapeKey'
import { isEditable, type KeyInfo } from './undoKey'

/**
 * Selezione della pagina aperta (richiesta dell'utente del 20 dicembre 2026).
 *
 * Ctrl+A fuori dai testi selezionava tutta la finestra, anche la barra
 * laterale; dentro un testo seleziona solo quel testo, e così resta. Ora,
 * fuori dai testi, Ctrl+A seleziona la pagina: dal titolo all'ultimo blocco,
 * cioè ciò che si vede (dei blocchi compressi, solo il titolo). I comandi
 * della pagina (pulsanti, intestazioni come «Blocks on this page», menu)
 * hanno `user-select: none` in index.css, quindi non si colorano.
 *
 * Una selezione che comprende più testi (la pagina selezionata, o una
 * selezione trascinata da fuori dei testi) si copia testo per testo, come la
 * copia di ogni editor: senza i nomi dei pulsanti, con le immagini come
 * indirizzi `data:` (clipboardImages.ts). La copia del browser metteva
 * negli appunti anche i nomi dei pulsanti e gli indirizzi `mdfile` delle
 * immagini, che fuori dall'app non si aprono.
 */

/** Vero per Ctrl+A (Cmd+A sul Mac), senza altri tasti, fuori dalle caselle di testo e dagli editor. */
export function isSelectAllKey(e: KeyInfo): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'a') return false
  return !isEditable(e.target)
}

/** Parte di una selezione che sta in un testo: il suo HTML per gli appunti e il suo testo semplice. */
export interface CopiedPiece {
  html: string
  text: string
}

/**
 * Unisce i pezzi copiati da più testi, nell'ordine della pagina: i testi semplici sono separati da una riga vuota, e
 * un pezzo senza testo semplice (per esempio solo un'immagine) non aggiunge righe vuote.
 */
export function joinPieces(pieces: CopiedPiece[]): CopiedPiece {
  return {
    html: pieces.map((p) => p.html).join(''),
    text: pieces
      .map((p) => p.text)
      .filter((text) => text !== '')
      .join('\n\n'),
  }
}

/** Il titolo e i blocchi della pagina aperta, da selezionare con Ctrl+A; null se non c'è una pagina aperta. */
function pageRange(): Range | null {
  const main = document.querySelector('main.page')
  const title = main?.querySelector(':scope > .page__header .page__title-row')
  if (!main || !title) return null
  // L'ultimo elemento con un contenuto: l'ultimo blocco della pagina, altrimenti il testo della pagina o il titolo.
  const blocks = main.querySelectorAll(':scope > .page__blocks > .block-list, :scope > .page__blocks > article.block')
  const end = blocks[blocks.length - 1] ?? main.querySelector(':scope > .rich-editor') ?? title
  const range = document.createRange()
  range.setStartBefore(title)
  range.setEndAfter(end)
  return range
}

/** Editor di testo che la selezione `range` comprende, del tutto o in parte, nell'ordine della pagina. */
function editorsIn(range: Range): { element: HTMLElement; view: EditorView }[] {
  const found: { element: HTMLElement; view: EditorView }[] = []
  for (const element of document.querySelectorAll<HTMLElement>('main.page .ProseMirror')) {
    // Tiptap mette l'editor nell'elemento del testo; un testo nascosto (per esempio di un blocco compresso) non si copia.
    const view = (element as HTMLElement & { editor?: { view: EditorView } }).editor?.view
    if (view && range.intersectsNode(element) && element.getClientRects().length > 0) found.push({ element, view })
  }
  return found
}

/** Posizione nel testo di un punto della pagina; `fallback` se il punto non è una posizione del testo. */
function positionAt(view: EditorView, node: Node, offset: number, fallback: number): number {
  try {
    return view.posAtDOM(node, offset)
  } catch {
    return fallback
  }
}

/** Parte del documento di un editor che la selezione comprende. */
function sliceIn(element: HTMLElement, view: EditorView, range: Range) {
  const { doc } = view.state
  const from = element.contains(range.startContainer) ? positionAt(view, range.startContainer, range.startOffset, 0) : 0
  const to = element.contains(range.endContainer)
    ? positionAt(view, range.endContainer, range.endOffset, doc.content.size)
    : doc.content.size
  return to > from ? doc.slice(from, to) : null
}

/** Le parti dei testi che la selezione `range` comprende, scritte come le scrive la copia di ogni editor. */
function copiedPieces(range: Range): CopiedPiece[] {
  const pieces: CopiedPiece[] = []
  for (const { element, view } of editorsIn(range)) {
    const slice = sliceIn(element, view, range)
    if (!slice || slice.content.size === 0) continue
    const { dom, text } = view.serializeForClipboard(slice)
    // Il segno con cui ProseMirror rimette a posto il pezzo incollato vale per un pezzo solo, non per tanti uniti.
    for (const marked of dom.querySelectorAll('[data-pm-slice]')) marked.removeAttribute('data-pm-slice')
    // Il testo semplice senza le righe vuote all'inizio e alla fine (per esempio quella dopo un'immagine iniziale).
    const plain = text.replace(/^\n+|\s+$/g, '')
    if (!plain && !dom.querySelector('img')) continue
    // Un titolo in testo normale si copia in grassetto, perché si distingua dal testo che lo segue.
    const first = dom.firstElementChild
    if (element.closest('.page__title, .block__title') && first?.tagName === 'P' && first.childNodes.length > 0) {
      const strong = document.createElement('strong')
      strong.append(...first.childNodes)
      first.append(strong)
    }
    pieces.push({ html: dom.innerHTML, text: plain })
  }
  return pieces
}

/** Selezione del documento che non sta dentro un solo editor; null se è vuota o sta in un editor. */
function selectionAcrossTexts(): Range | null {
  const selection = document.getSelection()
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const common = range.commonAncestorContainer
  const element = common instanceof Element ? common : common.parentElement
  if (!element || element.closest('.ProseMirror') || !element.closest('main.page')) return null
  return range
}

/**
 * Vero fuori dai browser basati su Chromium, cioè in WebKit (WebKitGTK, su Linux). Lì una selezione che comprende
 * testi modificabili spesso non si colora affatto (provato in WebKitGTK 2.52 il 21 dicembre 2026: bastava il testo
 * di un blocco che comincia con un'immagine), mentre si colora se i testi non sono modificabili. Per questo, mentre
 * la pagina è selezionata, i testi diventano non modificabili; tornano modificabili quando la selezione cambia o
 * quando si preme il mouse, prima che l'editor riceva il clic.
 */
const LOCK_TEXTS = typeof navigator !== 'undefined' && !/\bChrome\//.test(navigator.userAgent)

/** La pagina selezionata con Ctrl+A, la sua selezione e i testi resi non modificabili, finché la selezione non cambia. */
let selected: { main: Element; range: Range; locked: HTMLElement[] } | null = null

/** Rende di nuovo modificabili i testi della pagina selezionata e toglie la classe `page--selected`. */
function release() {
  if (!selected) return
  for (const element of selected.locked) element.setAttribute('contenteditable', 'true')
  selected.main.classList.remove('page--selected')
  selected = null
}

/**
 * Toglie la classe `page--selected`, con cui index.css colora le immagini e le formule della pagina selezionata,
 * quando la selezione non è più quella della pagina.
 */
function forgetChangedSelection() {
  if (!selected) return
  const selection = document.getSelection()
  const range = selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection.getRangeAt(0) : null
  const same =
    range &&
    range.compareBoundaryPoints(Range.START_TO_START, selected.range) === 0 &&
    range.compareBoundaryPoints(Range.END_TO_END, selected.range) === 0
  if (same && selected.main.isConnected) return
  release()
}

/** Seleziona la pagina aperta; falso se non c'è una pagina aperta o se è aperto un menu. */
function selectPage(): boolean {
  if (document.querySelector(ESCAPE_MENUS)) return false
  const range = pageRange()
  const selection = document.getSelection()
  if (!range || !selection) return false
  release()
  const main = document.querySelector('main.page')!
  // Prima della selezione: WebKit decide come colorarla quando la riceve.
  const locked = LOCK_TEXTS
    ? [...main.querySelectorAll<HTMLElement>('.ProseMirror[contenteditable="true"]')].map((element) => {
        element.setAttribute('contenteditable', 'false')
        return element
      })
    : []
  ;(document.activeElement as HTMLElement | null)?.blur()
  selection.removeAllRanges()
  selection.addRange(range)
  selected = { main, range: range.cloneRange(), locked }
  main.classList.add('page--selected')
  for (const { element, view } of editorsIn(range)) {
    // Un editor con un elemento selezionato da solo (per esempio l'immagine con cui comincia il testo, che l'editor
    // seleziona all'apertura) nasconde il colore della selezione: qui deve vedersi.
    element.classList.remove('ProseMirror-hideselection')
    // Le immagini si leggono subito, perché siano pronte per la copia.
    const slice = sliceIn(element, view, range)
    if (slice) for (const src of imagesIn(slice.content)) void dataUrlOf(src)
  }
  return true
}

/**
 * Toglie la selezione fatta fuori dai testi (per esempio con Ctrl+A); falso se non ce n'era una. Esc la toglie
 * prima di tornare alla schermata precedente.
 */
export function clearSelectionAcrossTexts(): boolean {
  if (!selectionAcrossTexts()) return false
  document.getSelection()?.removeAllRanges()
  return true
}

/** Ascolta Ctrl+A e la copia; restituisce la funzione che smette di ascoltare. */
export function listenPageSelection(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (isSelectAllKey(e) && selectPage()) e.preventDefault()
  }
  // Prima degli editor (fase di cattura): un editor copierebbe la sua selezione, non quella della pagina.
  const onCopy = (e: ClipboardEvent) => {
    const range = selectionAcrossTexts()
    if (!range || !e.clipboardData) return
    const pieces = copiedPieces(range)
    if (pieces.length === 0) return
    const { html, text } = joinPieces(pieces)
    e.clipboardData.setData('text/html', html)
    e.clipboardData.setData('text/plain', text)
    e.preventDefault()
    e.stopPropagation()
    rewriteWhenImagesReady(html, text)
  }
  // Prima che un editor riceva il clic (fase di cattura): deve trovare il suo testo già modificabile.
  const onPointerDown = () => release()
  window.addEventListener('keydown', onKey)
  window.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('copy', onCopy, true)
  document.addEventListener('selectionchange', forgetChangedSelection)
  return () => {
    release()
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('pointerdown', onPointerDown, true)
    document.removeEventListener('copy', onCopy, true)
    document.removeEventListener('selectionchange', forgetChangedSelection)
  }
}
