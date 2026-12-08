# Multidimensional Notes

App per appunti in cui un blocco di testo compare in più pagine senza essere duplicato. Ogni pagina di argomento mostra il blocco con la sua prospettiva, cioè un testo aggiuntivo specifico per quell'argomento.

Stato: Fase 2 completata, comprese le evidenziazioni: ogni prospettiva può evidenziare un passaggio del testo principale, e l'app avvisa quando lo si modifica. Fase 3: vista «Grafo» di tutti i blocchi e grafo della pagina, disegnati con Cytoscape.js (passo 3.1); tag sui blocchi, elencati nella barra laterale (passo 3.2); pagine dinamiche, che mostrano i blocchi che soddisfano una condizione (passo 3.3); importazione di una cartella di file Markdown, per esempio esportata da Notion o presa da Obsidian (passo 3.4). L'app desktop (Tauri) salva i dati in un database SQLite; lo strumento a riga di comando `mdnotes` permette anche a un'AI di leggere e modificare le note. I collegamenti hanno un tipo (per esempio «implementazione») e la barra laterale ha una ricerca che usa un indice di testo salvato nel database.

## Esportazione

Dopo ogni modifica l'app e `mdnotes` aggiornano la cartella `Documenti\Multidimensional Notes`: un file Markdown per ogni pagina, con i blocchi, le prospettive e i collegamenti scritti come `[[Pagina]]` (leggibili anche in Obsidian), e `notes.json` con tutti i dati. La cartella è solo una copia: le modifiche fatte lì non tornano nell'app. La variabile d'ambiente `MDNOTES_EXPORT` permette di usare un'altra cartella.

## Installazione

`npm run desktop:build` crea il programma di installazione in `target\release\bundle\nsis\`. Dopo l'installazione l'app si apre dal menu Start come ogni altro programma.

## Avvio

Servono Node.js, Rust e, su Windows, gli strumenti di compilazione C++ di Visual Studio.

```powershell
npm install
npm run desktop
```

Il primo avvio compila la parte in Rust e richiede qualche minuto. I dati sono salvati in `%APPDATA%\multidimensional-notes\notes.db`; la variabile d'ambiente `MDNOTES_DB` permette di usare un altro file.

## Importazione

Il pulsante «Importa da Markdown…» della barra laterale, o il comando `mdnotes import CARTELLA`, importa i file `.md` di una cartella e delle sue sottocartelle. Ogni file diventa una pagina e ogni sezione un blocco della pagina; i riferimenti `[[Pagina]]` e i link ad altri file `.md` diventano collegamenti. Se esiste già una pagina con lo stesso titolo, i blocchi nuovi vanno in quella pagina; importare di nuovo la stessa cartella non crea doppioni.

## Strumento a riga di comando e AI

`mdnotes` legge e modifica le note nello stesso database dell'app; se l'app è aperta, mostra le modifiche entro un secondo. `mdnotes --help` elenca i comandi.

`npm run ai:install` compila `mdnotes` e lo installa, insieme alla skill `ai/skill/SKILL.md`, in `~/.claude/skills/multidimensional-notes`: così Claude Code sa come usarlo.

## Comandi

- `npm run desktop`: avvia l'app desktop in modalità sviluppo.
- `npm run desktop:build`: crea l'installatore dell'app desktop.
- `npm run dev`: avvia il server Vite dell'interfaccia; lo usa `npm run desktop`. Aperta in un browser normale, l'interfaccia mostra solo un avviso, perché legge le note attraverso l'app desktop.
- `npm test`: esegue i test della parte in TypeScript.
- `cargo test`: esegue i test della libreria Rust.
- `npm run build`: controlla i tipi e crea la versione di produzione dell'interfaccia in `dist`.

## Struttura

- `core/`: libreria Rust `mdnotes-core` con il modello dati, il database SQLite e tutte le operazioni. La usano l'app desktop e lo strumento `mdnotes`.
- `cli/`: strumento a riga di comando `mdnotes`.
- `ai/skill/`: skill che spiega a Claude come usare `mdnotes`.
- `scripts/install-ai-tool.ps1`: installa `mdnotes` e la skill.
- `src-tauri/`: app desktop Tauri; espone all'interfaccia le operazioni di `mdnotes-core`.
- `src/backend.ts`: comandi dell'app desktop usati dall'interfaccia.
- `src/store.ts`: stato dell'interfaccia (Zustand).
- `src/model.ts`, `src/operations.ts`: tipi dei dati e funzioni che ricavano dai dati caricati ciò che l'interfaccia mostra.
- `src/components/`: barra laterale, pagina, blocco ed editor (Tiptap).

## Modello dati

- **Blocco**: l'unica unità di contenuto. Anche le pagine degli argomenti sono blocchi, con un titolo. I blocchi fissati compaiono nella barra laterale.
- **Collegamento**: unisce un blocco a un argomento e contiene la prospettiva del blocco per quell'argomento.
- **Pagina dinamica**: una pagina con una condizione. Mostra i blocchi che la soddisfano, oltre a quelli collegati a mano. La condizione è un elenco di regole (collegato a una pagina, con un tipo di collegamento, con un tag, con certe parole, oppure il contrario di una di queste), che devono valere tutte o almeno una.

## Licenza

MIT: vedi il file [LICENSE](LICENSE).
