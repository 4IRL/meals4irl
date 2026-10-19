import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from "@tailwindcss/vite";
import basicSsl from '@vitejs/plugin-basic-ssl'

// Same-origin API access: the app calls `/api/...` (frontend/api/baseAPI.ts)
// and the dev/preview server forwards it to the backend with the prefix
// stripped (`/api/pantry_items/` -> `/pantry_items/`). `127.0.0.1`, not
// `localhost`: uvicorn binds IPv4 only and Node may resolve `localhost` to
// `::1`. No `changeOrigin`: the backend never inspects Host.
const apiProxy = {
  '/api': {
    target: 'http://127.0.0.1:8000',
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // `npm run dev:lan` (= `vite --mode lan`) binds every interface and serves
  // HTTPS with a self-signed cert so phones on the household LAN get a secure
  // context for getUserMedia (root README "Mobile dev (LAN + HTTPS)"). Gated on
  // mode so `npm run dev` stays plain http://localhost:5173 and Vitest
  // (command 'serve', mode 'test') never instantiates the SSL plugin. Do not
  // gate on `process.env`: this file is type-checked without @types/node.
  const lan = command === 'serve' && mode === 'lan'
  return {
    base: '/',
    plugins: [react(), tailwindcss(), ...(lan ? [basicSsl()] : [])],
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
      ...(lan ? { host: true } : {}),
      proxy: apiProxy,
    },
    preview: { proxy: apiProxy },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: './frontend/test-setup.ts',
    },
  }
})
