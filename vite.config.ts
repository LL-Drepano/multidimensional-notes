/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Nei test index.css si legge come testo (src/pastedColors.test.ts confronta i suoi colori con quelli di colors.ts).
  test: { css: { include: [/index\.css/] } },
})
