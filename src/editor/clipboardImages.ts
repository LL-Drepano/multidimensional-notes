import { Extension } from '@tiptap/core'
import { DOMSerializer, type Fragment, type Schema } from '@tiptap/pm/model'
import { NodeSelection, Plugin, PluginKey } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { FILE_PREFIX, fileRef, fileUrl } from '../files'

/**
 * Immagini copiate dal testo (segnalazione dell'utente del 19 dicembre 2026):
 * incollate in Word o in Google Docs erano immagini vuote, perché negli
 * appunti c'era l'indirizzo del protocollo `mdfile`
 * (`http://mdfile.localhost/<nome>`), che solo l'app sa aprire. Ora negli
 * appunti c'è l'immagine stessa, come indirizzo `data:` (i byte del file in
 * base64), che Word, Google Docs e LibreOffice leggono, e che l'app,
 * incollandolo, salva di nuovo nella cartella dei file (persistImages.ts).
 *
 * La copia dell'editor è sincrona, mentre leggere un file non lo è: le
 * immagini della selezione si leggono appena vengono selezionate
 * (`prefetch`), e di solito sono pronte quando si preme Ctrl+C. Se non lo
 * sono, dopo la copia normale gli appunti si riscrivono appena le immagini
 * sono pronte.
 */

/** Quante immagini tenere in memoria al massimo. */
const CACHE_SIZE = 30

/** Indirizzi `data:` delle immagini lette, per riferimento `files/<nome>`; le più recenti in fondo. */
const cache = new Map<string, string>()
const pending = new Map<string, Promise<string | null>>()

function remember(src: string, url: string) {
  cache.delete(src)
  cache.set(src, url)
  while (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!)
}

const readAsDataUrl = (blob: Blob) =>
  new Promise<string | null>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
    reader.onerror = () => resolve(null)
    reader.readAsDataURL(blob)
  })

/** Indirizzo `data:` dell'immagine `files/<nome>`, letto dal file la prima volta. */
export function dataUrlOf(src: string): Promise<string | null> {
  const known = cache.get(src)
  if (known) return Promise.resolve(known)
  const running = pending.get(src)
  if (running) return running
  const job = fetch(fileUrl(src))
    .then((response) => (response.ok ? response.blob() : null))
    .then((blob) => (blob ? readAsDataUrl(blob) : null))
    .then((url) => {
      if (url) remember(src, url)
      return url
    })
    .catch(() => null)
    .finally(() => pending.delete(src))
  pending.set(src, job)
  return job
}

/** Riferimenti `files/<nome>` delle immagini in un frammento del testo. */
export function imagesIn(fragment: Fragment): string[] {
  const found = new Set<string>()
  fragment.descendants((node) => {
    const src = node.attrs.src as unknown
    if (node.type.name === 'image' && typeof src === 'string' && src.startsWith(FILE_PREFIX)) found.add(src)
  })
  return [...found]
}

/**
 * Trasforma il testo da mettere negli appunti: l'indirizzo di ogni immagine
 * diventa quello che `dataUrl` restituisce per lui (un indirizzo `data:`),
 * se ne restituisce uno.
 */
export function withImageData(html: string, dataUrl: (src: string) => string | undefined): string {
  return html.replace(/(<img\b[^>]*\bsrc=")([^"]*)(")/g, (whole, before: string, src: string, after: string) => {
    const url = dataUrl(src.replace(/&amp;/g, '&'))
    return url ? before + url + after : whole
  })
}

/**
 * Se nel testo copiato `html` è rimasto l'indirizzo `mdfile` di qualche immagine, perché non era ancora stata
 * letta, riscrive gli appunti appena le immagini sono lette.
 */
export function rewriteWhenImagesReady(html: string, text: string) {
  if (!html.includes(fileUrl(FILE_PREFIX))) return
  const missing = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]*)"/g)]
    .map((m) => fileRef(m[1]))
    .filter((src): src is string => !!src && src.startsWith(FILE_PREFIX))
  void Promise.all(missing.map(dataUrlOf)).then(() => {
    const fixed = withImageData(html, (src) => cache.get(fileRef(src) ?? ''))
    if (fixed === html || typeof ClipboardItem === 'undefined') return
    const item = new ClipboardItem({
      'text/html': new Blob([fixed], { type: 'text/html' }),
      'text/plain': new Blob([text], { type: 'text/plain' }),
    })
    void navigator.clipboard.write([item]).catch(() => undefined)
  })
}

/** Come lo schema scrive il testo negli appunti, ma con le immagini già lette come indirizzi `data:`. */
function clipboardSerializer(schema: Schema): DOMSerializer {
  const base = DOMSerializer.fromSchema(schema)
  const image = base.nodes.image
  if (!image) return base
  return new DOMSerializer(
    {
      ...base.nodes,
      image: (node) => {
        // Un'immagine con un indirizzo `blob:` non si legge fuori dall'app (e spesso nemmeno dentro): non si copia.
        if (String(node.attrs.src ?? '').startsWith('blob:')) return ['span']
        const spec = image(node)
        const url = cache.get(node.attrs.src as string)
        if (!url || !Array.isArray(spec) || typeof spec[1] !== 'object' || spec[1] === null) return spec
        return [spec[0], { ...(spec[1] as Record<string, unknown>), src: url }]
      },
    },
    base.marks,
  )
}

/** Legge in anticipo le immagini della selezione. */
function prefetch(view: EditorView) {
  const { selection } = view.state
  if (selection.empty && !(selection instanceof NodeSelection)) return
  for (const src of imagesIn(selection.content().content)) void dataUrlOf(src)
}

export const ClipboardImages = Extension.create({
  name: 'clipboardImages',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('clipboardImages'),
        props: { clipboardSerializer: clipboardSerializer(this.editor.schema) },
        view: (view) => {
          prefetch(view)
          // Dopo la copia dell'editor (questo ascoltatore si registra dopo il suo): se negli appunti è rimasto
          // l'indirizzo `mdfile` di qualche immagine, perché non era ancora stata letta, gli appunti si riscrivono.
          const copied = (event: ClipboardEvent) => {
            const html = event.clipboardData?.getData('text/html')
            if (html) rewriteWhenImagesReady(html, event.clipboardData?.getData('text/plain') ?? '')
          }
          view.dom.addEventListener('copy', copied)
          view.dom.addEventListener('cut', copied)
          return {
            update: (next, previous) => {
              if (!next.state.selection.eq(previous.selection)) prefetch(next)
            },
            destroy: () => {
              view.dom.removeEventListener('copy', copied)
              view.dom.removeEventListener('cut', copied)
            },
          }
        },
      }),
    ]
  },
})
