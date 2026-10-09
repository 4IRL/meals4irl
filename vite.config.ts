import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from "@tailwindcss/vite";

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
    proxy: {
      '/api': 'http://localhost:3000'
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './frontend/test-setup.ts',
  },
})