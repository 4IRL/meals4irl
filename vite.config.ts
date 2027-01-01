import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from "@tailwindcss/vite";
import basicSsl from '@vitejs/plugin-basic-ssl'
import type { Plugin } from 'vite'

// Same-origin API access: the app calls `/api/...` (frontend/api/baseAPI.ts)
// and the dev/preview server forwards it to the backend with the prefix
// stripped (`/api/pantry_items/` -> `/pantry_items/`). `127.0.0.1`, not
// `localhost`: uvicorn binds IPv4 only and Node may resolve `localhost` to
// `::1`. No `changeOrigin`: the backend compares `Host` with `Origin` on writes.
const apiProxy = {
  '/api': {
    target: 'http://127.0.0.1:8000',
    rewrite: (path: string) => path.replace(/^\/api/, ''),
  },
}

// `dev:lan` puts the whole unauthenticated API on the LAN (via the proxy), so
// say so at startup. `configureServer` runs only for the dev server, never for
// `vite build` or `vite preview`.
export const LAN_EXPOSURE_WARNING =
  'lan mode: the unauthenticated API is reachable from every device on this LAN ' +
  '(via the /api proxy). Run it only on the household network.'

const lanExposureWarning: Plugin = {
  name: 'm4i:lan-exposure-warning',
  configureServer(server) {
    server.config.logger.warn(LAN_EXPOSURE_WARNING)
  },
}

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // `npm run dev:lan` (= `vite --mode lan`) binds every interface and serves
  // HTTPS with a self-signed cert so phones on the household LAN get a secure
  // context for getUserMedia (root README "Mobile dev (LAN + HTTPS)"). Gated on
  // mode so `npm run dev` stays plain http://localhost:5173 and Vitest
  // (command 'serve', mode 'test') never instantiates the SSL plugin. Do not
  // gate on `process.env`, and keep Node APIs out of this file: @types/node is
  // installed for the Playwright suite and is visible here, so tsc will not
  // catch them.
  const lan = command === 'serve' && mode === 'lan'
  return {
    base: '/',
    plugins: [react(), tailwindcss(), ...(lan ? [basicSsl(), lanExposureWarning] : [])],
    resolve: {
      // Root-relative on purpose: Vite resolves a leading '/' against `root` (this
      // directory), so no Node path APIs are needed (keep it that way, see the
      // `lan` comment above). MUST stay in sync with `paths` in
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
      // Playwright specs (`e2e/`) run under `npm run e2e` with their own config
      // and must not be collected by Vitest.
      exclude: [...configDefaults.exclude, 'e2e/**'],
    },
  }
})
