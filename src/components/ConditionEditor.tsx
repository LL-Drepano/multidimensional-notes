import { useMemo } from 'react'
import { EMPTY_RULE, ruleIsComplete, type Block, type Condition, type Rule } from '../model'
import { allTags } from '../operations'
import { useStore } from '../store'

/** Voci del primo menu di una regola: tipo di regola e negazione insieme. */
const RULE_TYPES: { value: string; label: string; type: Rule['type']; not: boolean }[] = [
  { value: 'linked', label: 'è collegato a', type: 'linked', not: false },
  { value: '!linked', label: 'non è collegato a', type: 'linked', not: true },
  { value: 'tag', label: 'ha il tag', type: 'tag', not: false },
  { value: '!tag', label: 'non ha il tag', type: 'tag', not: true },
  { value: 'text', label: 'contiene le parole', type: 'text', not: false },
  { value: '!text', label: 'non contiene le parole', type: 'text', not: true },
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
    <section className="condition" aria-label="Condizione della pagina dinamica">
      <p className="condition__intro">
        Pagina dinamica: mostra i blocchi che soddisfano{' '}
        <select
          value={condition.mode}
          aria-label="Come combinare le regole"
          onChange={(e) => save({ mode: e.target.value as Condition['mode'] })}
        >
          <option value="all">tutte le regole</option>
          <option value="any">almeno una regola</option>
        </select>
      </p>
      <ul className="condition__rules">
        {condition.rules.map((rule, i) => (
          <li key={i} className="condition__rule">
            <select
              value={(rule.not ? '!' : '') + rule.type}
              aria-label="Tipo di regola"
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
                  aria-label="Pagina"
                  onChange={(e) => setRule(i, { ...rule, topic: e.target.value })}
                >
                  <option value="">una pagina qualunque</option>
                  {topics.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title}
                    </option>
                  ))}
                  {rule.topic && !blocks[rule.topic] && <option value={rule.topic}>una pagina eliminata</option>}
                </select>
                <select
                  value={rule.kind}
                  aria-label="Tipo del collegamento"
                  onChange={(e) => setRule(i, { ...rule, kind: e.target.value })}
                >
                  <option value="">con o senza tipo</option>
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      con tipo «{k}»
                    </option>
                  ))}
                  {rule.kind && !kinds.includes(rule.kind) && <option value={rule.kind}>con tipo «{rule.kind}»</option>}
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
                placeholder="parole da cercare"
                aria-label="Parole"
                onChange={(e) => setRule(i, { ...rule, words: e.target.value })}
              />
            )}
            {!ruleIsComplete(rule) && <span className="condition__incomplete">regola da completare</span>}
            <button
              type="button"
              className="condition__remove"
              title="Togli questa regola"
              aria-label="Togli questa regola"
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
        + Aggiungi una regola
      </button>
    </section>
  )
}
