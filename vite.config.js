import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Loaded only on import; without this the dev server finds it late and reloads the page mid-import.
  optimizeDeps: { include: ['ical.js'] },
})
