import { useCallback, useState } from 'react'
import type { Id } from '../model'
import { linkCandidates, linksOfBlock, titleTaken } from '../operations'
import { useStore } from '../store'
import { BlockPicker } from './ExistingBlockPicker'

/**
 * «+ Add link» (richiesta dell'utente del 14 dicembre 2026): un pulsante che
 * apre una casella di ricerca delle pagine a cui il blocco non è collegato.
 * La pagina scelta riceve il blocco in fondo, con la prospettiva vuota; se
 * nessun blocco ha già il nome scritto, «Create block “…”» crea una pagina
 * con quel nome e vi collega il blocco, come si aggiunge un'etichetta.
 * C'è dopo le etichette dei collegamenti di un blocco e nella testata della
 * pagina del blocco.
 */
export function AddLink({ blockId, className }: { blockId: Id; className: string }) {
  const blocks = useStore((s) => s.blocks)
  const links = useStore((s) => s.links)
  const kinds = useStore((s) => s.kinds)
  const [adding, setAdding] = useState(false)
  const close = useCallback(() => setAdding(false), [])

  if (!adding)
    return (
      <button
        type="button"
        className={className}
        title="Link this block to another page, or to a new page"
        onClick={() => setAdding(true)}
      >
        + Add link
      </button>
    )

  const data = { blocks, links, kinds }
  const store = useStore.getState()
  return (
    <BlockPicker
      className="existing existing--link"
      candidates={linkCandidates(data, blockId)}
      onPick={(topic) => store.link(blockId, topic.id)}
      onCreate={(title) => store.linkToNewPage(blockId, title)}
      canCreate={(title) => !titleTaken(data, title)}
      emptyText={(title) => {
        const same = linksOfBlock(data, blockId).find(
          (l) => blocks[l.topicId]?.title.trim().toLowerCase() === title.toLowerCase(),
        )
        return same ? `Already linked to “${blocks[same.topicId].title}”` : 'No blocks with this name'
      }}
      onDone={close}
      placeholder="Page to link to…"
      label="Add link"
      autoFocus
    />
  )
}
