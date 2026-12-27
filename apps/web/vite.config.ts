import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { translateTexts } from './i18n/plugin.ts'

export default defineConfig({
  build: { target: 'es2022' },
  plugins: [translateTexts(), react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 9001,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:9000', ws: true },
    },
  },
})
