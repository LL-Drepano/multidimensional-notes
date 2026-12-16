import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'katex/dist/katex.min.css'
import './index.css'
import App from './App.tsx'
import { applyTheme, savedTheme } from './theme'
import { watchMathSizes } from './mathGrid'

// Il tema si applica prima del primo disegno, così la finestra non cambia colore all'avvio.
applyTheme(savedTheme())
// Grandezza delle formule con cui le linee di «=» si vedono uguali (vedi src/mathGrid.ts).
watchMathSizes()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
