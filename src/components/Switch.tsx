/**
 * Riga di un menu con un interruttore, come le impostazioni di Notion: il nome
 * a sinistra, l'interruttore a destra. Si usa nel menu «⋯» della pagina e nel
 * menu dei blocchi. Con `disabled` l'interruttore non si può cambiare, e
 * `title` dice perché.
 */
export function Switch({
  label,
  title,
  on,
  disabled = false,
  onChange,
}: {
  label: string
  title: string
  on: boolean
  disabled?: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      title={title}
      disabled={disabled}
      className="menu__item menu__switch"
      onClick={() => onChange(!on)}
    >
      <span className="menu__switch-label">{label}</span>
      <span className={on ? 'switch switch--on' : 'switch'} aria-hidden="true" />
    </button>
  )
}
