import { useMemo } from 'react'
import { EMPTY_RULE, ruleIsComplete, type Block, type Condition, type Rule } from '../model'
import { allTags } from '../operations'
import { useStore } from '../store'

/** Voci del primo menu di una regola: tipo di regola e negazione insieme. */
const RULE_TYPES: { value: string; label: string; type: Rule['type']; not: boolean }[] = [
  { value: 'linked', label: 'is linked to', type: 'linked', not: false },
  { value: '!linked', label: 'is not linked to', type: 'linked', not: true },
  { value: 'tag', label: 'has the tag', type: 'tag', not: false },
  { value: '!tag', label: 'does not have the tag', type: 'tag', not: true },
  { value: 'text', label: 'contains the words', type: 'text', not: false },
  { value: '!text', label: 'does not contain the words', type: 'text', not: true },
]

function emptyRule(type: Rule['type'], not: boolean): Rule {
  if (type === 'linked') return { type, topic: '', kind: '', not }
  if (type === 'tag') return { type, tag: '', not }
  return { type, words: '', not }
}

/** Regole della condizione di una pagina dinamica. Ogni modifica si salva subito. */
export function ConditionEditor({ page, condition }: { page: Block; condition: Condition }) {
  const blocks = useStore((s) => s.blocks)
  const kinds = useStore((s) => s.kinds)
  const store = useStore.getState()

  const topics = useMemo(
    () =>
      Object.values(blocks)
        .filter((b) => b.title.trim() && b.id !== page.id)
        .sort((a, b) => a.title.localeCompare(b.title)),
    [blocks, page.id],
  )
  const tags = useMemo(() => allTags({ blocks, links: {}, kinds: [] }).map(([t]) => t), [blocks])

  const save = (next: Partial<Condition>) => store.setCondition(page.id, { ...condition, ...next })
  const setRule = (i: number, rule: Rule) => save({ rules: condition.rules.map((r, j) => (j === i ? rule : r)) })
  const tagListId = `condition-tags-${page.id}`

  return (
    <section className="condition" aria-label="Condition of the dynamic page">
      <p className="condition__intro">
        Dynamic page: shows the blocks that match{' '}
        <select
          value={condition.mode}
          aria-label="How to combine the rules"
          onChange={(e) => save({ mode: e.target.value as Condition['mode'] })}
        >
          <option value="all">all the rules</option>
          <option value="any">at least one rule</option>
        </select>
      </p>
      <ul className="condition__rules">
        {condition.rules.map((rule, i) => (
          <li key={i} className="condition__rule">
            <select
              value={(rule.not ? '!' : '') + rule.type}
              aria-label="Rule type"
              onChange={(e) => {
                const choice = RULE_TYPES.find((t) => t.value === e.target.value)
                if (!choice) return
                // Cambiando solo la negazione, il resto della regola resta com'era.
                setRule(i, choice.type === rule.type ? { ...rule, not: choice.not } : emptyRule(choice.type, choice.not))
              }}
            >
              {RULE_TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
            {rule.type === 'linked' && (
              <>
                <select
                  value={rule.topic}
                  aria-label="Page"
                  onChange={(e) => setRule(i, { ...rule, topic: e.target.value })}
                >
                  <option value="">any page</option>
                  {topics.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                  {rule.topic && !blocks[rule.topic] && <option value={rule.topic}>a deleted page</option>}
                </select>
                <select
                  value={rule.kind}
                  aria-label="Link type"
                  onChange={(e) => setRule(i, { ...rule, kind: e.target.value })}
                >
                  <option value="">with or without a type</option>
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      with type “{k}”
                    </option>
                  ))}
                  {rule.kind && !kinds.includes(rule.kind) && <option value={rule.kind}>with type “{rule.kind}”</option>}
                </select>
              </>
            )}
            {rule.type === 'tag' && (
              <input
                value={rule.tag}
                list={tagListId}
                placeholder="tag"
                aria-label="Tag"
                onChange={(e) => setRule(i, { ...rule, tag: e.target.value })}
              />
            )}
            {rule.type === 'text' && (
              <input
                value={rule.words}
                placeholder="words to search"
                aria-label="Words"
                onChange={(e) => setRule(i, { ...rule, words: e.target.value })}
              />
            )}
            {!ruleIsComplete(rule) && <span className="condition__incomplete">incomplete rule</span>}
            <button
              type="button"
              className="condition__remove"
              title="Remove this rule"
              aria-label="Remove this rule"
              onClick={() => save({ rules: condition.rules.filter((_, j) => j !== i) })}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <datalist id={tagListId}>
        {tags.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <button type="button" onClick={() => save({ rules: [...condition.rules, EMPTY_RULE] })}>
        + Add a rule
      </button>
    </section>
  )
}
