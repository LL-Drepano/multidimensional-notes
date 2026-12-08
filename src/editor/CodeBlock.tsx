import { CodeBlockLowlight } from '@tiptap/extension-code-block-lowlight'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
import latex from 'highlight.js/lib/languages/latex'
import powershell from 'highlight.js/lib/languages/powershell'
import { common, createLowlight } from 'lowlight'
import { useState } from 'react'
import { CODE_LANGUAGES, codeLanguage } from './codeLanguages'

// Le grammatiche dei linguaggi più comuni, più tre che highlight.js tiene a parte.
const lowlight = createLowlight(common)
lowlight.register({ dockerfile, latex, powershell })

/** Blocco di codice con il menu del linguaggio e il pulsante «Copia», come in Notion. */
function CodeBlockView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const language = codeLanguage(node.attrs.language)
  const [copied, setCopied] = useState(false)
  const known = CODE_LANGUAGES.some(([id]) => id === language)

  const copy = () => {
    void navigator.clipboard.writeText(node.textContent).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <NodeViewWrapper className="code-block">
      <div className="code-block__bar" contentEditable={false}>
        <select
          className="code-block__language"
          aria-label="Linguaggio del codice"
          value={language}
          disabled={!editor.isEditable}
          onChange={(e) => updateAttributes({ language: e.target.value })}
        >
          {!known && <option value={language}>{language}</option>}
          {CODE_LANGUAGES.map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        <button type="button" className="code-block__copy" onClick={copy}>
          {copied ? 'Copiato' : 'Copia'}
        </button>
      </div>
      <pre>
        <NodeViewContent<'code'> as="code" />
      </pre>
    </NodeViewWrapper>
  )
}

/**
 * Blocco di codice con i colori della sintassi (passo 4.4). I colori sono
 * decorazioni calcolate da lowlight a ogni modifica: non si salvano nel testo,
 * che contiene solo il codice e il linguaggio. Tab inserisce quattro spazi.
 */
export const CodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView)
  },
}).configure({ lowlight, defaultLanguage: 'plaintext', enableTabIndentation: true, tabSize: 4 })
