import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  base: './', // funciona em usuario.github.io/nome-do-repositorio/
  plugins: [react()],
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1100 }, // o mapa vetorial é carregado à parte
  server: { proxy: { '/api': 'http://localhost:3001' } },
})
