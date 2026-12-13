import { convertFileSrc } from '@tauri-apps/api/core'

/**
 * File delle note (passo 4.7): immagini e copertine stanno nella cartella
 * `files` accanto al database, e nei dati si indicano con `files/<nome>`.
 * L'interfaccia li mostra attraverso il protocollo `mdfile` dell'app
 * (`serve_file` in `src-tauri/src/lib.rs`).
 */
export const FILE_PREFIX = 'files/'

// Calcolato solo quando serve: fuori dall'app desktop `convertFileSrc` non funziona.
const protocolRoot = () => convertFileSrc('', 'mdfile')

/** Indirizzo con cui l'interfaccia mostra un'immagine; gli indirizzi esterni restano come sono. */
export function fileUrl(src: string | null | undefined): string {
  if (!src) return ''
  return src.startsWith(FILE_PREFIX) ? convertFileSrc(src.slice(FILE_PREFIX.length), 'mdfile') : src
}

/** Inverso di `fileUrl`: da un indirizzo del protocollo `mdfile` al riferimento `files/<nome>`. */
export function fileRef(url: string | null | undefined): string | null {
  if (!url) return null
  const root = protocolRoot()
  if (!url.startsWith(root)) return url
  try {
    return FILE_PREFIX + decodeURIComponent(url.slice(root.length))
  } catch {
    return url
  }
}

/** Estensioni dei file immagine, per i file scelti dal disco o trascinati da Esplora file. */
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']

/** Vero se il percorso è quello di un file immagine (lo dice l'estensione). */
export function isImagePath(path: string): boolean {
  const extension = path.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]
  return !!extension && IMAGE_EXTENSIONS.includes(extension)
}

/** Nome di un file senza cartelle ed estensione, per esempio «schema» per `C:\Foto\schema.png`. */
export function fileTitle(path: string): string {
  const file = path.split(/[\\/]/).pop() ?? ''
  return file.replace(/\.[^.]+$/, '') || file
}
