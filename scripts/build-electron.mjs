// Bundles the desktop side into plain CommonJS files. Electron itself stays outside the bundle.
import { build as renderer } from 'vite'
import { extname } from 'node:path'
import { cpSync, existsSync, readdirSync } from 'node:fs'
import { build } from 'esbuild'

// The phone page is one file with everything in it. Nothing in it may end its own script or style.
const dir = 'dist-electron/mirror'
await renderer({ mode: 'mirror', publicDir: false, build: { outDir: dir, rollupOptions: { input: 'mirror.html' } } })
const types = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png' }
const assets = { '/': 'text/html; charset=utf-8' }
for (const file of readdirSync(dir + '/assets')) {
  if (types[extname(file)]) assets['/assets/' + file] = types[extname(file)]
}

cpSync("public/buddies", dir + "/buddies", { recursive: true })
for (const file of readdirSync(dir + "/buddies")) {
  if (/\.(png|webp)$/.test(file)) assets["/buddies/" + file] = "image/" + extname(file).slice(1)
}
const made = await build({
  entryPoints: ['src/phone/hosted.tsx'], outdir: 'phone', bundle: true, minify: true, format: 'iife', target: ['safari16', 'chrome111', 'firefox113'], jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none', charset: 'utf8', write: false, logLevel: 'error',
})
const text = (end) => made.outputFiles.find((f) => f.path.endsWith(end)).text.trim()
const js = text('.js').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')
const css = text('.css').replace(/<\/(style)/gi, '<\\/$1')

/** The client IDs a build may bring, the same ones Vite puts in the page. */
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^VITE_\w+_CLIENT$/.test(k)))
const entries = ['main', 'preload', 'logs-worker'].filter((n) => existsSync(`electron/${n}.ts`))
await build({
  entryPoints: Object.fromEntries(entries.map((n) => [n, `electron/${n}.ts`])),
  outdir: 'dist-electron', outExtension: { '.js': '.cjs' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', define: { __ASSETS__: JSON.stringify(assets), __PHONE__: JSON.stringify({ js, css }), 'import.meta.env': JSON.stringify(env) }, external: ['electron'], legalComments: 'none', logLevel: 'info',
})
