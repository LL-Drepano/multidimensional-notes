import type { CSSProperties } from 'react'
import { FILE_PREFIX, fileUrl } from './files'

/** Numero delle sfumature che si possono scegliere come copertina (come `GRADIENTS` nella libreria Rust). */
export const GRADIENTS = 8

/** Una sfumatura a caso, per «Aggiungi copertina». */
export const randomGradient = () => `gradient:${1 + Math.floor(Math.random() * GRADIENTS)}`

/** Classe CSS e stile di una copertina: un'immagine della cartella dei file o una sfumatura. */
export function coverStyle(cover: string): { className: string; style?: CSSProperties } {
  if (cover.startsWith(FILE_PREFIX)) return { className: 'cover', style: { backgroundImage: `url("${fileUrl(cover)}")` } }
  return { className: `cover cover--${cover.replace(':', '-')}` }
}
