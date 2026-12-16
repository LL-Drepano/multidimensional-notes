import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'katex/dist/katex.min.css'
import './index.css'
import App from './App.tsx'
import { applyTheme, savedTheme } from './theme'
import { watchMathStep } from './mathGrid'

// Il tema si applica prima del primo disegno, così la finestra non cambia colore all'avvio.
applyTheme(savedTheme())
// Passo della grandezza delle formule per lo schermo della finestra (vedi src/mathGrid.ts).
watchMathStep()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
