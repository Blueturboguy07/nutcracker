import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
//
// Dev proxy for the Luma event endpoint. `src/modules/luma/fetchEvent.ts`
// always calls our own `/api/luma?slug=<slug>`:
//   - in production on Vercel that path is served by `api/luma.ts`;
//   - in `vite dev` there is no serverless runtime, so we proxy the same
//     shape straight through to `https://api.lu.ma/url?url=<slug>` (Luma
//     sends no CORS headers, which is exactly why the browser can't call it
//     directly);
//   - in a static deploy (GitHub Pages) neither exists, the fetch 404s,
//     `fetchEvent` resolves to null, and the Event screen falls back to the
//     baked-in snapshot + the paste flows. That fallback is the shipped
//     path, not an error state.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api/luma': {
        target: 'https://api.lu.ma',
        changeOrigin: true,
        rewrite: (path) => {
          const query = path.split('?')[1] ?? ''
          const slug = new URLSearchParams(query).get('slug') ?? ''
          return `/url?url=${encodeURIComponent(slug)}`
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test-setup.ts'],
  },
})
