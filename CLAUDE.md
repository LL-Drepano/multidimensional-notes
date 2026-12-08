# Multidimensional Notes: contesto per Claude Code

Questo file dà a una sessione nuova il contesto del progetto. Le regole personali di lavoro dell'utente sono in `CLAUDE.local.md`, che non è nel repository. Comandi, struttura delle cartelle ed esportazione sono descritti nel `README.md`.

## Che cos'è

App desktop per appunti in cui un blocco di testo compare in più pagine senza essere duplicato. Ogni argomento a cui il blocco è collegato lo mostra con una prospettiva propria di quell'argomento (descritta sotto, in «Modello dati e decisioni prese»). L'idea e il piano iniziale sono nella pagina Notion «Multidimensional Notes — Knowledge Management App», sotto «Progetti Personali». Il repository è pubblico, con licenza MIT: https://github.com/LL-Drepano/multidimensional-notes.

## Modello dati e decisioni prese

- **Blocco**: l'unico tipo di oggetto. Anche le pagine sono blocchi: un blocco con un titolo è una pagina. I blocchi che l'utente ha fissato compaiono nella barra laterale.
- **Collegamento** da un blocco a un argomento, cioè a un altro blocco, di solito una pagina. Il collegamento contiene la **prospettiva** del blocco per quell'argomento. La prospettiva ha tre parti:
  - un testo aggiuntivo, che si aggiunge al testo principale e non lo riscrive;
  - un **tipo** (`kind`), scelto da un elenco che l'utente può ampliare (l'elenco iniziale contiene «implementazione», «fondamento matematico», «esempio», «parte di»);
  - un **passaggio evidenziato** del testo principale, salvato come testo e non come posizione. Se il testo principale non lo contiene più, l'evidenziazione è «da rivedere» e il vecchio passaggio resta visibile; se il passaggio compare più volte, si evidenzia la prima occorrenza. Quando il cursore è dentro un passaggio evidenziato, l'app avvisa che il passaggio è evidenziato in certe prospettive e che, se lo si modifica, quelle evidenziazioni andranno riviste; l'avviso lascia comunque scrivere.
- **Tag**: etichette libere dei blocchi, salvate in forma normalizzata («#Da Studiare» diventa «da-studiare») nella tabella `block_tags`.
- **Pagina dinamica**: pagina con una **condizione** (`Condition`), salvata in JSON nella colonna `condition` della tabella `blocks` (vuota per le pagine normali). La condizione è un elenco di regole combinate con `mode` (`all`: tutte; `any`: almeno una). Ogni regola può essere negata (`not`) ed è di tre tipi: `linked` (collegato a un argomento, o a uno qualunque, con un tipo o con qualunque tipo), `tag`, `text` (parole cercate con l'indice FTS5). Le regole incomplete (tag o parole vuoti) non contano; senza regole complete la pagina non trova blocchi. I blocchi trovati si calcolano in `Store::matching_blocks`; l'interfaccia li chiede con il comando `dynamic_blocks` 200 ms dopo l'ultima modifica dei dati. I blocchi collegati a mano a una pagina dinamica restano collegati e compaiono in una sezione a parte.
- **Importazione da Markdown** (`core/src/import.rs`, `Store::import_markdown`; nell'app il pulsante «Importa da Markdown…», in `mdnotes` il comando `import`): ogni file `.md` della cartella e delle sottocartelle diventa una pagina. Il titolo è la prima riga `# ` del file, altrimenti il nome del file senza l'identificativo di 32 cifre esadecimali che Notion aggiunge.
  - File normali (per esempio Obsidian): le sezioni cominciano con i titoli del livello più alto usato nel file (di solito `##`); il testo che le precede è il testo della pagina; ogni sezione diventa un blocco collegato alla pagina.
  - File di Notion (riconosciuti dall'identificativo nel nome): ogni titolo e ogni toggle diventa un blocco, nell'ordine del file. L'esportazione Markdown di Notion scrive i toggle come voci di elenco puntato con contenuto rientrato (verificato con un'esportazione vera dell'utente, 8 dicembre 2026). Il contenuto dopo un toggle o una riga `---` va in un blocco senza titolo. Una prima riga di toggle lunga più di 100 caratteri o con « = » (le definizioni dei glossari) non diventa titolo: resta nel testo del blocco. I riquadri `<aside>` diventano citazioni, `<u>` diventa sottolineato.
  - Sottopagine: un file dentro una cartella con lo stesso nome di un file accanto alla cartella (così Notion esporta le sottopagine) è collegato a quel file con il tipo «parte di»; i riferimenti della pagina madre alle sue sottopagine non diventano collegamenti.
  - Riferimenti: `[[Pagina]]` e i link ad altri file `.md` diventano collegamenti con la prospettiva vuota. In ogni pagina compaiono, nell'ordine: i blocchi del suo file, le sottopagine, i blocchi di altri file che la citano.
  - Altro: i tag dell'intestazione YAML diventano tag della pagina; i file con `mdnotes-id` (esportati dall'app) e le cartelle il cui nome comincia con un punto vengono saltati; vengono fissate le pagine dei file meno annidati. Una pagina esistente con lo stesso titolo riceve i blocchi nuovi (il testo solo se vuoto); un blocco con stesso titolo e stesso testo già nella pagina non si ricrea. Tutto avviene in una transazione. Il Markdown si legge con pulldown-cmark e si converte nei nodi dello schema di Tiptap; gli a capo semplici diventano a capo dell'editor; il testo dei blocchi HTML si legge a sua volta come Markdown.
- **Dati**: database SQLite in `%APPDATA%\multidimensional-notes\notes.db`; il percorso si può cambiare con la variabile d'ambiente `MDNOTES_DB`. Lo schema è alla versione 5; le migrazioni sono in `Store::migrate` (`core/src/lib.rs`).
- **Ricerca**: indice FTS5 (la ricerca a testo completo di SQLite) nel database, su titoli, testi e prospettive. La ricerca non distingue le maiuscole dalle minuscole né le lettere accentate da quelle senza accento; ogni parola cercata trova anche le parole del testo che cominciano con essa.
- **Esportazione**: dopo ogni modifica, l'app e lo strumento a riga di comando `mdnotes` riscrivono la cartella `Documenti\Multidimensional Notes`, con un file Markdown per pagina (riferimenti `[[Pagina]]` e tag leggibili in Obsidian) e `notes.json`. Il percorso si cambia con la variabile d'ambiente `MDNOTES_EXPORT`. Se il database è indicato con `MDNOTES_DB` o con l'opzione `--db`, l'esportazione va invece nella cartella `export` accanto al database. L'esportazione cancella solo i file creati dall'esportazione stessa, cioè quelli con `mdnotes-id` nell'intestazione.
- **Architettura**: tutte le operazioni sui dati stanno nella libreria Rust `core/` (`mdnotes-core`). La usano l'app desktop Tauri (`src-tauri/`) e `mdnotes` (`cli/`). L'interfaccia (`src/`) è scritta in TypeScript con React, Tiptap e Zustand. In modalità browser (`npm run dev`) i dati stanno nel `localStorage` e le operazioni le esegue `src/operations.ts`: questa modalità serve solo per lavorare sull'interfaccia.
- **Aggiornamento dall'esterno**: ogni secondo l'app controlla `PRAGMA data_version`. Se un altro programma, per esempio `mdnotes` usato da un'AI, ha cambiato il database, l'app manda all'interfaccia l'evento `data-changed`, l'interfaccia ricarica i dati e l'app rifà l'esportazione.
- **AI**: la skill `ai/skill/SKILL.md` spiega a Claude come usare `mdnotes`. `npm run ai:install` compila `mdnotes` e lo installa, con la skill, in `~/.claude/skills/multidimensional-notes`. Non c'è un server MCP (Model Context Protocol) per `mdnotes`: si aggiungerà solo se servirà.

## Stato e prossimi passi

- **Fase 1** (prototipo web) e **Fase 2** (passi da 2.1 a 2.5: app desktop con SQLite, `mdnotes` e skill, tipi di collegamento e ricerca, esportazione, evidenziazioni) sono complete.
- **Fase 3**: completati il passo 3.1 (grafo con Cytoscape.js, con i nodi disposti automaticamente dall'algoritmo a forze `cose`, filtro per tipo di collegamento e, in ogni pagina, un grafo piccolo con la pagina, i suoi blocchi e le altre pagine a cui quei blocchi sono collegati), il passo 3.2 (tag), il passo 3.3 (pagine dinamiche) e il passo 3.4 (importazione da Markdown), descritti sopra. Il passo 3.5 si decide con l'utente.
  - **3.5 Tela** (il «Canvas» della pagina Notion): una superficie su cui spostare liberamente i blocchi e collegarli tracciando una freccia da un blocco all'altro, come i canvas di Obsidian. Si decide se farla dopo che l'utente avrà usato il grafo per un po'.
- **Decisioni**: le «collezioni» della pagina Notion non diventano una funzione separata, perché si ottengono con le pagine e con le pagine dinamiche. Le «formulazioni alternative» della pagina Notion, cioè testi che riscrivevano il blocco per una prospettiva, sono state tolte dal piano e sostituite dal testo aggiuntivo. Le questioni estetiche si affrontano alla fine del piano.

## Come provare le modifiche

- Controlli: `cargo test`, `npm test`, `npx tsc -b`, `npm run lint`, `npm run build`.
- `mdnotes` su un database di prova: `target/debug/mdnotes.exe --db <cartella temporanea>/notes.db <comando>`.
- App desktop su un database di prova, guidata con il protocollo di debug di WebView2:
  1. impostare `MDNOTES_DB=<cartella temporanea>/notes.db` e `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9333`, poi avviare `npm run desktop` in background;
  2. aspettare che `http://127.0.0.1:9333/json/list` elenchi la pagina `localhost:5173`;
  3. da uno script Node, collegarsi al WebSocket della pagina e usare `Runtime.evaluate`, `Input.insertText`, `Input.dispatchMouseEvent` e `Page.captureScreenshot`. I dati si leggono con `window.__TAURI_INTERNALS__.invoke('load')`; per il grafo, l'istanza di Cytoscape.js è in `elemento._cyreg.cy`, dove `elemento` è il `div` che contiene il grafo (classe `graph`);
  4. alla fine chiudere l'app con `taskkill //IM multidimensional-notes.exe //F`.
- Prima di `npm run desktop` non deve esserci un altro server Vite avviato su questo progetto, altrimenti Vite si ferma con «Found another Vite dev process».
- Dopo una modifica a `cli/` o ad `ai/skill/SKILL.md`, rieseguire `npm run ai:install`.

## Insidie note

- Negli heredoc di Bash le sequenze `\\` e `\n` scritte dentro uno script Python finiscono alterate nel file: per il codice che contiene barre rovesciate usare gli strumenti Write ed Edit.
- I file del repository hanno fine riga LF; gli avvisi di Git su CRLF sono normali.
- Durante la compilazione di `npm run desktop` compaiono righe «file watcher error: EBUSY» su file di `target\debug`: sono innocue, quindi uno script che aspetta l'avvio dell'app non deve considerarle un errore.
- Il programma di installazione (`npm run desktop:build`) si crea solo quando l'utente lo chiede.
