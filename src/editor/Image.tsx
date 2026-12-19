import type { Editor } from '@tiptap/core'
import { Extension } from '@tiptap/core'
import { FileHandler } from '@tiptap/extension-file-handler'
import Image from '@tiptap/extension-image'
import { NodeSelection, Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { backend } from '../backend'
import { fileRef, fileUrl } from '../files'
import { useStore } from '../store'

/** Tipi di file che si possono incollare o trascinare nel testo come immagini. */
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml', 'image/bmp', 'image/avif']

/**
 * Vero se la selezione è un'immagine: in quel caso il menu del testo
 * (components/FormatMenu.tsx) non compare, perché l'immagine ha un menu suo.
 */
export function selectsImage(state: EditorState): boolean {
  const { selection } = state
  return selection instanceof NodeSelection && selection.node.type.name === 'image'
}

/** Allineamento di un'immagine più stretta della colonna del testo. */
export type Align = 'left' | 'center' | 'right'
const ALIGNS: Align[] = ['left', 'center', 'right']

/** Larghezza minima di un'immagine ridimensionata, in pixel. */
export const MIN_IMAGE_WIDTH = 80

/**
 * Larghezza di un'immagine mentre la si ridimensiona trascinando la barretta
 * del lato `side` di `dx` pixel. Un'immagine centrata cresce dai due lati
 * insieme e resta al centro, quindi la larghezza cambia del doppio dello
 * spostamento; un'immagine allineata a un lato cambia quanto lo spostamento.
 * Il risultato sta fra MIN_IMAGE_WIDTH e `max`, la larghezza della colonna.
 */
export function resizedWidth(start: number, dx: number, side: 'left' | 'right', align: Align, max: number): number {
  const change = (side === 'right' ? dx : -dx) * (align === 'center' ? 2 : 1)
  return Math.round(Math.max(MIN_IMAGE_WIDTH, Math.min(max, start + change)))
}

/** Icona di un allineamento: tre righe allineate a sinistra, al centro o a destra. */
function AlignIcon({ align }: { align: Align }) {
  const x = { left: [2.5, 2.5, 2.5], center: [2.5, 4.5, 3.5], right: [2.5, 6.5, 4.5] }[align]
  const width = [11, 7, 9]
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
      {[4, 8, 12].map((y, i) => (
        <path key={y} d={`M${x[i]} ${y}h${width[i]}`} />
      ))}
    </svg>
  )
}

/** Icona della vista ingrandita: due frecce verso gli angoli. */
function ExpandIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.5 2.5h4v4M13.5 2.5l-4.5 4.5M6.5 13.5h-4v-4M2.5 13.5l4.5-4.5" />
    </svg>
  )
}

/** Immagine grande quanto la finestra, sopra la pagina; un clic o Esc la chiudono. */
function ZoomedImage({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  return createPortal(
    <div className="image-zoom" role="dialog" aria-label="Image" onClick={onClose}>
      <img src={src} alt={alt} />
    </div>,
    document.body,
  )
}

/**
 * Disegno di un'immagine nel testo (13 dicembre 2026, su richiesta
 * dell'utente): l'immagine è allineata al centro, a sinistra o a destra
 * (attributo `align`) e ha sotto una didascalia facoltativa (`caption`). Al
 * passaggio del mouse, o con l'immagine selezionata, compaiono le barrette per
 * ridimensionarla, sui due lati, e in alto a destra il menu dell'immagine:
 * allineamento, «Caption» e vista ingrandita. La larghezza si salva
 * nell'attributo `width`; l'altezza segue le proporzioni dell'immagine.
 */
function ImageView({ node, updateAttributes, selected }: NodeViewProps) {
  const attrs = node.attrs as { src: string | null; alt: string | null; width: number | null; align: Align; caption: string | null }
  const [liveWidth, setLiveWidth] = useState<number | null>(null)
  const [writingCaption, setWritingCaption] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  // Vero se l'immagine non si carica: per esempio un indirizzo `blob:` incollato su Linux, che dopo la chiusura dell'app
  // non vale più. Al suo posto si vede un riquadro, perché un'immagine rotta era invisibile ma restava nel testo.
  const [missing, setMissing] = useState(false)
  const figure = useRef<HTMLDivElement>(null)
  const src = fileUrl(attrs.src)
  const width = liveWidth ?? attrs.width
  const align = ALIGNS.includes(attrs.align) ? attrs.align : 'center'

  const startResize = (side: 'left' | 'right') => (e: ReactPointerEvent) => {
    const box = figure.current
    const column = box?.parentElement
    if (!box || !column) return
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const start = box.getBoundingClientRect().width
    const max = column.clientWidth
    const image = box.querySelector('img')
    const ratio = image && image.naturalHeight > 0 ? image.naturalWidth / image.naturalHeight : 0
    let current = start
    const move = (ev: PointerEvent) => {
      current = resizedWidth(start, ev.clientX - startX, side, align, max)
      setLiveWidth(current)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setLiveWidth(null)
      if (Math.round(current) !== Math.round(start))
        updateAttributes({ width: current, height: ratio ? Math.round(current / ratio) : null })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const tool = (key: string, label: ReactNode, title: string, run: () => void, active = false, className = '') => (
    <button
      key={key}
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={`image__tool${active ? ' image__tool--active' : ''} ${className}`}
      onClick={run}
    >
      {label}
    </button>
  )

  return (
    <NodeViewWrapper className={`image image--${align}${selected ? ' image--selected' : ''}`}>
      <div className="image__figure" ref={figure} style={width ? { width: `${width}px` } : undefined}>
        <div className="image__frame">
          <img
            src={src}
            alt={attrs.alt ?? ''}
            draggable={false}
            hidden={missing}
            onError={() => setMissing(true)}
            onLoad={() => setMissing(false)}
          />
          {missing && <div className="image__missing">This image can no longer be loaded</div>}
          <span className="image__handle image__handle--left" contentEditable={false} onPointerDown={startResize('left')} />
          <span className="image__handle image__handle--right" contentEditable={false} onPointerDown={startResize('right')} />
          {/* I pulsanti non devono togliere la selezione all'immagine. */}
          <div className="image__toolbar" contentEditable={false} onMouseDown={(e) => e.preventDefault()}>
            {ALIGNS.map((a) =>
              tool(a, <AlignIcon align={a} />, `Align ${a}`, () => updateAttributes({ align: a }), align === a, 'image__tool--align'),
            )}
            {tool('caption', 'Caption', 'Add a caption', () => setWritingCaption(true), false, 'image__tool--text')}
            {tool('zoom', <ExpandIcon />, 'View the image full size', () => setZoomed(true))}
          </div>
        </div>
        {(attrs.caption || writingCaption) && (
          <div className="image__caption-box" contentEditable={false}>
            <input
              className="image__caption"
              value={attrs.caption ?? ''}
              placeholder="Write a caption"
              aria-label="Caption"
              autoFocus={writingCaption}
              onChange={(e) => updateAttributes({ caption: e.target.value || null })}
              onBlur={() => setWritingCaption(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  e.currentTarget.blur()
                }
              }}
            />
          </div>
        )}
      </div>
      {zoomed && <ZoomedImage src={src} alt={attrs.alt ?? ''} onClose={() => setZoomed(false)} />}
    </NodeViewWrapper>
  )
}

/**
 * Immagine nel testo (passo 4.7). L'attributo `src` contiene `files/<nome>`
 * per i file delle note, che nella pagina diventano indirizzi del protocollo
 * `mdfile`. Dal 13 dicembre 2026 ha anche l'allineamento (`align`, al centro
 * se manca) e la didascalia (`caption`), e si disegna con ImageView.
 */
export const NoteImage = Image.extend({
  addAttributes() {
    const parent = this.parent?.() ?? {}
    return {
      ...parent,
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => fileRef(element.getAttribute('src')),
        renderHTML: (attributes: Record<string, unknown>) => ({ src: fileUrl(attributes.src as string | null) }),
      },
      align: {
        default: 'center',
        parseHTML: (element: HTMLElement) => {
          const align = element.getAttribute('data-align')
          return ALIGNS.includes(align as Align) ? align : 'center'
        },
        renderHTML: (attributes: Record<string, unknown>) => ({ 'data-align': attributes.align }),
      },
      caption: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-caption') || null,
        renderHTML: (attributes: Record<string, unknown>) =>
          attributes.caption ? { 'data-caption': attributes.caption } : {},
      },
    }
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },
})

/** Salva i file nella cartella dei file e li inserisce come immagini, nel punto `pos` o al cursore. */
export async function insertImages(editor: Editor, files: File[], pos?: number) {
  for (const file of files) {
    try {
      const src = await backend.saveFile(file)
      const image = { type: 'image', attrs: { src, alt: file.name.replace(/\.[^.]+$/, '') } }
      if (pos === undefined) editor.chain().focus().insertContent(image).run()
      else editor.chain().insertContentAt(pos, image).run()
    } catch (e) {
      useStore.setState({ error: `image not saved: ${String(e)}` })
    }
  }
}

/** Chiede un'immagine sul disco e la inserisce al cursore. */
export async function insertImageFromDisk(editor: Editor) {
  try {
    const src = await backend.pickImage()
    if (src) editor.chain().focus().insertContent({ type: 'image', attrs: { src } }).run()
  } catch (e) {
    useStore.setState({ error: `image not saved: ${String(e)}` })
  }
}

/**
 * Immagini incollate nel testo: si salvano nella cartella dei file. Le
 * immagini trascinate da Esplora file non arrivano qui, perché la finestra
 * di Tauri le intercetta: le riceve src/fileDrop.ts.
 */
/** Il testo HTML senza le immagini. */
export function withoutImages(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, '')
}

/**
 * Immagini incollate due volte (segnalazione dell'utente del 20 dicembre 2026,
 * su Debian): quando negli appunti c'è un file immagine, gli appunti hanno
 * spesso anche un testo HTML con la stessa immagine; su Linux WebKitGTK ci
 * mette un indirizzo `blob:`, da un browser c'è l'indirizzo web. L'estensione
 * dei file (`ImageFiles`) inserisce l'immagine del file e lascia incollare
 * anche il testo HTML: l'immagine compariva due volte, e quella `blob:`,
 * illeggibile, restava invisibile nel testo e finiva negli appunti copiando
 * («blob:…» in LibreOffice Writer e in Google Docs). Qui, quando negli appunti
 * c'è un file immagine, il testo HTML si incolla senza le immagini.
 */
export const NoDuplicatePastedImages = Extension.create({
  name: 'noDuplicatePastedImages',

  addProseMirrorPlugins() {
    let withFiles = false
    return [
      new Plugin({
        key: new PluginKey('noDuplicatePastedImages'),
        props: {
          handleDOMEvents: {
            paste: (_view, event) => {
              withFiles = [...(event.clipboardData?.files ?? [])].some((file) => IMAGE_TYPES.includes(file.type))
              return false
            },
          },
          transformPastedHTML: (html) => (withFiles ? withoutImages(html) : html),
        },
      }),
    ]
  },
})

export const ImageFiles = FileHandler.configure({
  allowedMimeTypes: IMAGE_TYPES,
  onDrop: (editor, files, pos) => void insertImages(editor, files, pos),
  onPaste: (editor, files) => void insertImages(editor, files),
})
