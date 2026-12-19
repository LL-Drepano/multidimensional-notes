import { Extension } from '@tiptap/core'
import type { Node as PmNode } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { backend } from '../backend'

/**
 * Indirizzi che valgono solo finché la pagina resta aperta (`blob:`) o che
 * mettono l'immagine dentro il testo (`data:`).
 */
const TEMPORARY = /^(blob:|data:image\/)/i

/** Vero se l'immagine ha un indirizzo da sostituire con un file della cartella dei file. */
export function hasTemporarySrc(node: PmNode): boolean {
  return node.type.name === 'image' && typeof node.attrs.src === 'string' && TEMPORARY.test(node.attrs.src)
}

/** Estensione del file per un tipo di immagine, per esempio «png» per `image/png`. */
export function extensionFor(type: string): string {
  const sub = type.toLowerCase().replace(/^image\//, '').split(/[;+]/)[0]
  return { jpeg: 'jpg', 'svg+xml': 'svg' }[sub] ?? (/^[a-z0-9]+$/.test(sub) ? sub : 'png')
}

/**
 * Immagini con un indirizzo temporaneo (19 dicembre 2026). Su Linux il
 * browser dell'app (WebKitGTK) può incollare un'immagine degli appunti come
 * `<img src="blob:…">`, senza passare dall'estensione che salva le immagini
 * incollate: l'immagine si vedeva finché l'app restava aperta e alla
 * riapertura mancava (segnalazione di un utente di Linux). Questa estensione
 * salva nella cartella dei file ogni immagine del testo con un indirizzo
 * `blob:` o `data:` e la fa puntare al file salvato (`files/<nome>`).
 */
export const PersistImages = Extension.create({
  name: 'persistImages',

  addProseMirrorPlugins() {
    const editor = this.editor
    // Indirizzi che si stanno salvando: ogni immagine si salva una volta sola.
    const saving = new Set<string>()

    const save = async (src: string) => {
      saving.add(src)
      try {
        const blob = await (await fetch(src)).blob()
        if (!blob.type.startsWith('image/')) return
        const file = new File([blob], `image.${extensionFor(blob.type)}`, { type: blob.type })
        const ref = await backend.saveFile(file)
        if (editor.isDestroyed) return
        const { tr, doc } = editor.state
        doc.descendants((node, pos) => {
          if (node.type.name === 'image' && node.attrs.src === src) tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: ref })
        })
        if (tr.docChanged) editor.view.dispatch(tr.setMeta('addToHistory', false))
      } catch (e) {
        console.warn('image not saved:', e)
      } finally {
        saving.delete(src)
      }
    }

    const scan = (doc: PmNode) =>
      doc.descendants((node) => {
        if (hasTemporarySrc(node) && !saving.has(node.attrs.src as string)) void save(node.attrs.src as string)
      })

    return [
      new Plugin({
        key: new PluginKey('persistImages'),
        view: (view) => {
          scan(view.state.doc)
          return {
            update: (view, previous) => {
              if (!view.state.doc.eq(previous.doc)) scan(view.state.doc)
            },
          }
        },
      }),
    ]
  },
})
