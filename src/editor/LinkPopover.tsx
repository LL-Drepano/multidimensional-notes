import { openUrl } from '@tauri-apps/plugin-opener'
import { useEditorState, type Editor } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import { blockLabel } from '../model'
import { useStore } from '../store'

/**
 * Riquadro che compare sotto un riferimento o un link quando il cursore è
 * dentro: mostra la pagina o l'indirizzo a cui rimanda, con «Open» e
 * «Remove» (per i link anche «Edit»). Ctrl e un clic aprono senza riquadro.
 */
export function LinkPopover({ editor }: { editor: Editor }) {
  const blocks = useStore((s) => s.blocks)
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      reference: e.isActive('reference') ? ((e.getAttributes('reference').id as string | undefined) ?? '') : null,
      href: e.isActive('link') ? ((e.getAttributes('link').href as string | undefined) ?? '') : null,
    }),
  })

  const button = (label: string, run: () => void, disabled = false) => (
    <button type="button" className="link-popover__button" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={run}>
      {label}
    </button>
  )

  const editLink = () => {
    const href = prompt('Link address (empty to remove the link):', state.href ?? '')
    if (href === null) return
    const chain = editor.chain().focus().extendMarkRange('link')
    if (!href.trim()) chain.unsetLink().run()
    else chain.setLink({ href: href.trim() }).run()
  }

  const target = state.reference !== null ? blocks[state.reference] : undefined

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="linkPopover"
      className="link-popover"
      options={{ placement: 'bottom-start', offset: 6 }}
      shouldShow={({ editor: e, state: s }) => s.selection.empty && (e.isActive('reference') || e.isActive('link'))}
    >
      {state.reference !== null ? (
        <>
          <span className={target ? 'link-popover__target' : 'link-popover__target link-popover__target--broken'}>
            {target ? `↗ ${blockLabel(target)}` : 'Deleted block'}
          </span>
          {button('Open', () => state.reference && useStore.getState().show(state.reference), !target)}
          {button('Remove', () => editor.chain().focus().unsetReference().run())}
        </>
      ) : (
        <>
          <span className="link-popover__target" title={state.href ?? ''}>
            {state.href}
          </span>
          {button('Open', () =>
            openUrl(state.href ?? '').catch((e: unknown) => useStore.setState({ error: `cannot open the link: ${String(e)}` })),
          )}
          {button('Edit', editLink)}
          {button('Remove', () => editor.chain().focus().extendMarkRange('link').unsetLink().run())}
        </>
      )}
    </BubbleMenu>
  )
}
