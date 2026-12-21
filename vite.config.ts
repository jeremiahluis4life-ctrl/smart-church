import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
// @ts-expect-error plain JS module shared with server.mjs
import { api } from './api.mjs'

// The local relay (OBS lyrics, phone remote, Stream Deck) also runs inside the dev server.
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'smart-church-api',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!(await api(req, res, server.config.server.port ?? 5173))) next()
        })
      },
    },
  ],
  server: { host: true },
  worker: { format: 'es' }, // the Whisper worker loads its model code in pieces
  base: './', // relative paths so the build also works from a GitHub Pages subfolder
})
