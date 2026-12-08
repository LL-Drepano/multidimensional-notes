/** Tema dell'interfaccia: «system» segue l'impostazione chiaro/scuro di Windows. */
export type Theme = 'system' | 'light' | 'dark' | 'paper'

export const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: 'Come Windows' },
  { value: 'light', label: 'Chiaro' },
  { value: 'dark', label: 'Scuro' },
  { value: 'paper', label: 'Carta' },
]

/** Caratteri di una pagina, come le opzioni Default, Serif e Mono di Notion. */
export const FONTS: { value: string; label: string }[] = [
  { value: '', label: 'Predefinito' },
  { value: 'serif', label: 'Con grazie' },
  { value: 'mono', label: 'Monospaziato' },
]

const KEY = 'multidimensional-notes-theme'

/** Tema scelto l'ultima volta; il tema è una preferenza dell'interfaccia, non fa parte delle note. */
export function savedTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY)
    return THEMES.some((x) => x.value === t) ? (t as Theme) : 'system'
  } catch {
    return 'system'
  }
}

/** Applica il tema alla pagina (attributo `data-theme`, usato dal CSS) e lo ricorda. */
export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    // Senza localStorage il tema vale fino alla chiusura dell'app.
  }
}
