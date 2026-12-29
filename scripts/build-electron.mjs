// Bundles the desktop side into plain CommonJS files. Electron itself stays outside the bundle.
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { build } from 'esbuild'

// The phone page has no React, so it gets the icons as plain SVG text.
const made = await build({
  stdin: { contents: "import { createElement } from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { ICONS } from './src/ui/Icon'; export default Object.fromEntries(Object.entries(ICONS).map(([k, C]) => [k, renderToStaticMarkup(createElement(C, { size: 34 }))]))", resolveDir: process.cwd(), loader: 'tsx' },
  bundle: true, platform: 'node', format: 'cjs', write: false, logLevel: 'error',
})
const box = { exports: {} }
new Function('module', 'exports', 'require', made.outputFiles[0].text)(box, box.exports, createRequire(import.meta.url))

const entries = ['main', 'preload', 'logs-worker'].filter((n) => existsSync(`electron/${n}.ts`))
await build({
  entryPoints: Object.fromEntries(entries.map((n) => [n, `electron/${n}.ts`])),
  outdir: 'dist-electron', outExtension: { '.js': '.cjs' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', define: { __ICONS__: JSON.stringify(box.exports.default) }, external: ['electron'], legalComments: 'none', logLevel: 'info',
})
