import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from "@tailwindcss/vite";

// https://vite.dev/config/
export default defineConfig({
  base: '/',
  plugins: [react(),
    tailwindcss()],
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