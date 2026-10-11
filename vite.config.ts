import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from "@tailwindcss/vite";

// Same-origin API access: the app calls `/api/...` (frontend/api/baseAPI.ts)
// and the dev/preview server forwards it to the backend, which has no path
// prefix (`/api/pantry_items/` -> `/pantry_items/`). `127.0.0.1` rather than
// `localhost` because uvicorn binds IPv4 only and Node may resolve `localhost`
// to `::1`. Deliberately no `changeOrigin`: the backend never inspects Host,
// and forwarding the browser's Host keeps any Starlette 307 `Location` on
// this host instead of `localhost:8000` (the redirect would still lose the
// `/api` prefix and, under `dev:lan`, the `https` scheme — uvicorn sees plain
// http — so endpoint literals must match the backend's slash form: no 307
// may ever fire).
const apiProxy = {
  '/api': {
    target: 'http://127.0.0.1:8000',
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
}

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  plugins: [react(),
    tailwindcss()],
  resolve: {
    // Root-relative on purpose: Vite resolves a leading '/' against `root` (this
    // directory), so no Node path APIs -- and therefore no @types/node -- are
    // needed to type-check this file. MUST stay in sync with `paths` in
    // shared/tsconfig.app.json, which is what `npm run typecheck` (tsc -b)
    // resolves through. Vitest inherits this block.
    alias: {
      '@': '/frontend',
    },
  },
  server: {
    port: 5173,
    proxy: apiProxy,
  },
  preview: { proxy: apiProxy },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './frontend/test-setup.ts',
  },
})