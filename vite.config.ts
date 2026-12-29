import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import pkg from './package.json' with { type: 'json' }

// The website's own rules for what it may load. Only its own scripts run. The desktop app sends stricter ones itself.
const policy: Plugin = {
  name: 'policy', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob: https: http:; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'" } }],
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), mode !== 'desktop' && policy],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: mode === 'desktop' ? 'dist-desktop' : 'dist',
    target: 'es2023',
    chunkSizeWarningLimit: 1200,
  },
  server: { port: 5173, strictPort: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
}))
