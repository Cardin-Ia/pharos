import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import pkg from './package.json' with { type: 'json' }

// The website's own rules for what it may load. Only its own scripts run. The desktop app sends stricter ones itself.
// Frames are for the web player alone, where people put a page of their choice, so any host has to do, but only over https.
// Such a page runs in a sandbox and on its own address, so it cannot read or reach Pharos. See src/core/embed.ts.
const policy: Plugin = {
  name: 'policy', apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', injectTo: 'head-prepend', attrs: { 'http-equiv': 'Content-Security-Policy', content: "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob: https: http:; worker-src 'self' blob:; manifest-src 'self'; frame-src 'self' https:; base-uri 'none'; form-action 'none'" } }],
}

/**
 * Writes the worker that keeps the website working offline, see src/offline. It lists every file of the build, and its
 * version is made from what is in them, so it changes exactly when something else did.
 */
const offline: Plugin = {
  name: 'offline', apply: 'build',
  writeBundle: {
    order: 'post', sequential: true,
    handler({ dir }, bundle) {
      const code = readFileSync('src/offline/sw.js', 'utf8')
      const files = readdirSync(dir!, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(dir!.length + 1).split(sep).join('/')).filter((f) => f !== 'sw.js').sort()
      // The pictures in the install window are only ever for the browser, and the legal pages are only for reading online. The engine of the natural voices comes with their download.
      const skip = (f: string) => f.startsWith('screens/') || f.startsWith('signin.') || f === 'privacy.html' || f === 'terms.html' || f.endsWith('.wasm') || f === 'index.html'
      const hash = createHash('sha256').update(code)
      for (const f of files) hash.update(f).update(readFileSync(join(dir!, f)))
      // What the page asks for by itself: its script, everything that one cannot start without, and the styles.
      const first = new Set<string>()
      const need = (f: string) => {
        const c = bundle[f]
        if (first.has(f) || c?.type !== 'chunk') return
        first.add(f)
        c.viteMetadata?.importedCss.forEach((x) => first.add(x))
        c.imports.forEach(need)
      }
      for (const c of Object.values(bundle)) if (c.type === 'chunk' && c.isEntry) need(c.fileName)
      for (const f of ['manifest.webmanifest', 'icon.svg', 'icon-192.png']) first.add(f)
      const list = (x: string[]) => JSON.stringify(x)
      const entry = Object.values(bundle).find((c) => c.type === 'chunk' && c.isEntry)!.fileName
      writeFileSync(join(dir!, 'sw.js'), `const VERSION = '${hash.digest('hex').slice(0, 16)}'
const ENTRY = ${JSON.stringify(entry)}
const FIRST = ${list(['./', ...first])}
const REST = ${list(files.filter((f) => !first.has(f) && !skip(f)))}
${code}`)
    },
  },
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), mode !== 'mirror' && mode !== 'desktop' && [policy, offline]],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    outDir: mode === 'desktop' ? 'dist-desktop' : 'dist',
    target: 'es2023',
    chunkSizeWarningLimit: 1200,
  },
  worker: { format: 'es' },
  server: { port: 5173, strictPort: true },
  test: { environment: 'node', include: ['tests/**/*.test.{ts,tsx}'] },
}))
