import { getSchema } from '@tiptap/core'
import { Fragment, Slice } from '@tiptap/pm/model'
import { describe, expect, it } from 'vitest'
import { COLORS, PALETTES, themeColorFor } from './colors'
import css from './index.css?raw'
import { withThemeColorsOnly } from './pastedColors'
import { titleExtensions } from './titleExtensions'

describe('colori del testo incollato', () => {
  it('i colori di Notion diventano i colori dell\'app più vicini, il colore normale del testo si toglie', () => {
    // Valori trovati nelle note dell'utente, incollati da Notion il 12 dicembre 2026.
    expect(themeColorFor('rgba(154, 107, 180, 1)', 'text')).toBe('var(--c-purple)')
    expect(themeColorFor('rgba(56, 125, 201, 1)', 'text')).toBe('var(--c-blue)')
    expect(themeColorFor('rgba(44, 44, 43, 1)', 'text')).toBeNull()
    expect(themeColorFor('rgba(255, 255, 255, 0.81)', 'text')).toBeNull()
    expect(themeColorFor('#fdebec', 'background')).toBe('var(--bg-red)')
    expect(themeColorFor('rgb(255, 255, 255)', 'background')).toBeNull()
    expect(themeColorFor('rgba(25, 25, 25, 1)', 'background')).toBeNull()
    expect(themeColorFor('rgba(231, 243, 248, 0.5)', 'background')).toBeNull()
    expect(themeColorFor('', 'text')).toBeNull()
    expect(themeColorFor('red', 'text')).toBeNull()
  })

  it('i colori dell\'app restano, se sono del tipo giusto', () => {
    expect(themeColorFor('var(--c-red)', 'text')).toBe('var(--c-red)')
    expect(themeColorFor('var(--bg-red)', 'background')).toBe('var(--bg-red)')
    expect(themeColorFor('var(--bg-red)', 'text')).toBeNull()
    expect(themeColorFor('var(--c-unknown)', 'text')).toBeNull()
  })

  it('nel testo incollato i colori estranei si tolgono e gli altri diventano colori dell\'app', () => {
    const schema = getSchema(titleExtensions(''))
    const style = (color: string, backgroundColor = '') => schema.marks.textStyle.create({ color, backgroundColor })
    const bold = schema.marks.bold.create()
    const paragraph = schema.nodes.paragraph.create(null, [
      schema.text('Spazio di archiviazione ', [style('rgba(44, 44, 43, 1)')]),
      schema.text('RAM', [bold, style('rgba(154, 107, 180, 1)')]),
    ])
    const pasted = withThemeColorsOnly(new Slice(Fragment.from(paragraph), 1, 1))
    expect(pasted.openStart).toBe(1)
    const [plain, ram] = [pasted.content.firstChild!.child(0), pasted.content.firstChild!.child(1)]
    expect(plain.marks).toEqual([])
    expect(ram.marks.map((m) => m.type.name).sort()).toEqual(['bold', 'textStyle'])
    expect(ram.marks.find((m) => m.type.name === 'textStyle')?.attrs.color).toBe('var(--c-purple)')
  })

  it('i valori dei colori sono gli stessi di index.css', () => {
    // Sezioni di index.css con i colori del tema chiaro (anche «carta») e di quello scuro.
    const section = (selector: string) => css.slice(css.indexOf(selector), css.indexOf('}', css.indexOf(selector)))
    const sections = { light: section(":root,\n[data-theme='light'],\n[data-theme='paper'] {"), dark: section("[data-theme='dark'] {\n  --c-") }
    for (const theme of ['light', 'dark'] as const) {
      for (const { name } of COLORS) {
        expect(sections[theme]).toContain(`--c-${name}: ${PALETTES[theme].text[name]};`)
        expect(sections[theme]).toContain(`--bg-${name}: ${PALETTES[theme].background[name]};`)
      }
    }
  })
})
