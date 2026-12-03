# Multidimensional Notes

App per appunti in cui un blocco di testo compare in più pagine senza essere duplicato. Ogni pagina di argomento mostra il blocco con la sua prospettiva, cioè un testo aggiuntivo specifico per quell'argomento.

Stato: Fase 2, passo 2.1. L'app desktop (Tauri) salva i dati in un database SQLite.

## Avvio

Servono Node.js, Rust e, su Windows, gli strumenti di compilazione C++ di Visual Studio.

```powershell
npm install
npm run desktop
```

Il primo avvio compila la parte in Rust e richiede qualche minuto. I dati sono salvati in `%APPDATA%\multidimensional-notes\notes.db`; la variabile d'ambiente `MDNOTES_DB` permette di usare un altro file.

Per lavorare solo sull'interfaccia si può usare anche il browser, con i dati nel `localStorage`:

```powershell
npm run dev
```

## Comandi

- `npm run desktop`: avvia l'app desktop in modalità sviluppo.
- `npm run desktop:build`: crea l'installatore dell'app desktop.
- `npm run dev`: avvia solo l'interfaccia nel browser.
- `npm test`: esegue i test delle operazioni sui dati in TypeScript (modalità browser).
- `cargo test`: esegue i test della libreria Rust.
- `npm run build`: controlla i tipi e crea la versione di produzione dell'interfaccia in `dist`.

## Struttura

- `core/`: libreria Rust `mdnotes-core` con il modello dati, il database SQLite e tutte le operazioni. La usano l'app desktop e, dal passo 2.2, lo strumento a riga di comando per l'AI.
- `src-tauri/`: app desktop Tauri; espone all'interfaccia le operazioni di `mdnotes-core`.
- `src/backend.ts`: sceglie dove stanno i dati (app desktop o browser).
- `src/store.ts`: stato dell'interfaccia (Zustand).
- `src/model.ts`, `src/operations.ts`: tipi dei dati e operazioni usate in modalità browser.
- `src/components/`: barra laterale, pagina, blocco ed editor (Tiptap).

## Modello dati

- **Blocco**: l'unica unità di contenuto. Anche le pagine degli argomenti sono blocchi, con un titolo. I blocchi fissati compaiono nella barra laterale.
- **Collegamento**: unisce un blocco a un argomento e contiene la prospettiva del blocco per quell'argomento.

## Licenza

MIT: vedi il file [LICENSE](LICENSE).
