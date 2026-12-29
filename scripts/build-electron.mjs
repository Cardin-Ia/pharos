// Bundles the desktop side into plain CommonJS files. Electron itself stays outside the bundle.
import { existsSync } from 'node:fs'
import { build } from 'esbuild'

const entries = ['main', 'preload', 'logs-worker'].filter((n) => existsSync(`electron/${n}.ts`))
await build({
  entryPoints: Object.fromEntries(entries.map((n) => [n, `electron/${n}.ts`])),
  outdir: 'dist-electron', outExtension: { '.js': '.cjs' },
  bundle: true, platform: 'node', format: 'cjs', target: 'node22', external: ['electron'], legalComments: 'none', logLevel: 'info',
})
