import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  // VITE_BASE is "/repo/" for a GitHub Pages project site, "/" otherwise.
  const rawBase = (env.VITE_BASE || '/').trim()
  const base = `/${rawBase.replace(/^\/+/, '')}`.replace(/\/?$/, '/')
  return {
    base,
    plugins: [react(), tailwindcss(), cloudflare()],
    server: { port: 5326, strictPort: false },
  }
})
