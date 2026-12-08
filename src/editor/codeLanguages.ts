/**
 * Linguaggi che si possono scegliere per un blocco di codice (passo 4.4):
 * identificativo di highlight.js e nome mostrato nel menu. L'identificativo
 * si salva nell'attributo `language` del blocco di codice e finisce
 * nell'esportazione dopo «```», dove lo riconoscono anche Obsidian e GitHub.
 */
export const CODE_LANGUAGES: [id: string, label: string][] = [
  ['plaintext', 'Testo semplice'],
  ['bash', 'Bash'],
  ['c', 'C'],
  ['cpp', 'C++'],
  ['csharp', 'C#'],
  ['css', 'CSS'],
  ['diff', 'Diff'],
  ['dockerfile', 'Dockerfile'],
  ['go', 'Go'],
  ['xml', 'HTML e XML'],
  ['ini', 'INI e TOML'],
  ['java', 'Java'],
  ['javascript', 'JavaScript'],
  ['json', 'JSON'],
  ['kotlin', 'Kotlin'],
  ['latex', 'LaTeX'],
  ['lua', 'Lua'],
  ['makefile', 'Makefile'],
  ['markdown', 'Markdown'],
  ['php', 'PHP'],
  ['powershell', 'PowerShell'],
  ['python', 'Python'],
  ['r', 'R'],
  ['ruby', 'Ruby'],
  ['rust', 'Rust'],
  ['sql', 'SQL'],
  ['swift', 'Swift'],
  ['typescript', 'TypeScript'],
  ['yaml', 'YAML'],
]

/** Linguaggio da mostrare per l'attributo salvato: senza attributo è il testo semplice. */
export function codeLanguage(attribute: unknown): string {
  return typeof attribute === 'string' && attribute.trim() ? attribute.trim().toLowerCase() : 'plaintext'
}
