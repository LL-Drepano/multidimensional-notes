import { FILE_PREFIX, fileUrl } from '../files'

/**
 * Icona di un blocco: un'emoji, oppure un'immagine della cartella dei file
 * (`files/<nome>`, dal 14 dicembre 2026, come in Notion). L'immagine è un
 * quadrato grande poco più del carattere del contenitore, ritagliato al centro
 * se l'immagine non è quadrata.
 */
export function BlockIcon({ icon, className }: { icon: string; className?: string }) {
  return (
    <span className={className}>
      {icon.startsWith(FILE_PREFIX) ? <img className="icon-image" src={fileUrl(icon)} alt="" draggable={false} /> : icon}
    </span>
  )
}
