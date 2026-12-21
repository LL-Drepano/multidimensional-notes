import Code from '@tiptap/extension-code'

/**
 * Codice nel testo («Mark as code», Ctrl+E). Il segno di Tiptap esclude tutti
 * gli altri segni: su un testo segnato come codice il menu di formattazione
 * compariva, ma colori, grassetto, link e gli altri segni non si applicavano
 * (segnalazione dell'utente del 21 dicembre 2026). Come in Notion, qui il
 * codice si unisce agli altri segni; esclude solo sé stesso, come i segni
 * normali. La priorità più alta di quella del colore (101, `TextStyle`) mette
 * il codice fuori dal colore, `<code><span style="color: …">`: con il colore
 * fuori, il colore proprio del codice in index.css copriva quello scelto.
 */
export const InlineCode = Code.extend({
  excludes: 'code',
  priority: 102,
})
