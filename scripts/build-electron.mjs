// Bundles the desktop side into plain CommonJS files. Electron itself stays outside the bundle.
import { existsSync } from 'node:fs'
import { build } from 'esbuild'

// The phone page is one file with everything in it. Nothing in it may end its own script or style.
const made = await build({
  entryPoints: ['src/phone/hosted.tsx'], outdir: 'phone', bundle: true, minify: true, format: 'iife', target: ['safari16', 'chrome111', 'firefox113'], jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none', charset: 'utf8', write: false, logLevel: 'error',
})
const text = (end) => made.outputFiles.find((f) => f.path.endsWith(end)).text.trim()
const js = text('.js').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')
const css = text('.css').replace(/<\/(style)/gi, '<\\/$1')

const entries = ['main', 'preload', 'logs-worker'].filter((n) => existsSync(`electron/${n}.ts`))
await build({
  entryPoints: Object.fromEntries(entries.map((n) => [n, `electron/${n}.ts`])),
  outdir: 'dist-electron', outExtension: { '.js': '.cjs' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', define: { __PHONE__: JSON.stringify({ js, css }) }, external: ['electron'], legalComments: 'none', logLevel: 'info',
})
