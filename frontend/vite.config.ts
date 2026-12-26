/// <reference types="vitest/config" />
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  server: {
    // One origin in development: the browser talks only to Vite, and Vite
    // passes /api to the backend. So the refresh cookie and CORS just work.
    proxy: { '/api': 'http://localhost:8000' },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    // Each worker starts jsdom and MSW. Keep parallel runs within the local memory budget.
    maxWorkers: process.env.CI ? 2 : 4,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
})
