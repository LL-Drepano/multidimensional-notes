# Multidimensional Notes

App per appunti in cui un blocco di testo compare in più pagine senza essere duplicato. Ogni pagina di argomento mostra il blocco con la sua prospettiva, cioè un testo aggiuntivo specifico per quell'argomento.

Questa è la Fase 1: un prototipo web con i dati salvati nel `localStorage` del browser.

## Avvio

```powershell
npm install
npm run dev
```

Poi apri l'indirizzo che compare nel terminale (di solito http://localhost:5173).

## Comandi

- `npm run dev`: avvia l'app in modalità sviluppo.
- `npm test`: esegue i test delle operazioni sui dati.
- `npm run build`: controlla i tipi e crea la versione di produzione in `dist`.

## Struttura

- `src/model.ts`: tipi dei dati (blocchi e collegamenti) e dati di esempio.
- `src/operations.ts`: operazioni sui dati, come funzioni pure.
- `src/store.ts`: stato dell'app (Zustand), salvato nel `localStorage`.
- `src/components/`: barra laterale, pagina, blocco ed editor (Tiptap).

## Modello dati

- **Blocco**: l'unica unità di contenuto. Anche le pagine degli argomenti sono blocchi, con un titolo. I blocchi fissati compaiono nella barra laterale.
- **Collegamento**: unisce un blocco a un argomento e contiene la prospettiva del blocco per quell'argomento.

## Licenza

MIT: vedi il file [LICENSE](LICENSE).
