import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative paths, so the built site works at any address (GitHub Pages serves it under /grimoire/).
  base: './',
  build: {
    // Two pages: the grimoire, and the simulation lab (lab.html; the public copy has no lab).
    rollupOptions: { input: { main: 'index.html', ...(existsSync('lab.html') && { lab: 'lab.html' }) } },
  },
  worker: { format: 'es' },
  // In development, the game rooms come from the game server (npm run play, port 8787).
  server: {
    proxy: { '/room': { target: 'ws://localhost:8787', ws: true } },
    // The Python side's data (thousands of saved wiki pages) never needs watching.
    watch: { ignored: ['**/ml/**', '**/dist/**'] },
  },
})
