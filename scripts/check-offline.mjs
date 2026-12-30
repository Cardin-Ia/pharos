// Proves that the built site works without a connection, offers new versions politely and shows system notifications.
// Run it after npm run build: node scripts/check-offline.mjs
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer, preview } from 'vite'

// A copy under a sub path, like on GitHub Pages, so that a "newer version" can be put in its place.
const work = mkdtempSync(join(tmpdir(), 'pharos-offline-'))
const dist = join(work, 'dist')
cpSync('dist', dist, { recursive: true })
const serve = () => preview({ base: '/pharos/', build: { outDir: dist }, preview: { port: 4181, strictPort: true }, logLevel: 'error' })
const at = 'http://localhost:4181/pharos/'
let server = await serve()
const down = async () => { server.httpServer.closeAllConnections?.(); await server.close() }

let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${process.uptime().toFixed(0).padStart(3)}s ${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `  ${more}` : ''}`) }
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 150))) if (await f().catch(() => false)) return true; return false }
// The whole browser without a window. The smaller one that Playwright picks by itself never allows notifications.
const browser = await chromium.launch({ channel: 'chromium' })
const problems = []
const open = async (context, url = at) => {
  const p = await context.newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  await p.goto(url)
  await p.waitForSelector('.stage')
  return p
}
const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
await context.route((u) => u.hostname !== 'localhost', (r) => r.abort())
const cached = (p) => p.evaluate(async () => { const all = []; for (const k of await caches.keys()) all.push(...(await (await caches.open(k)).keys()).map((r) => r.url)); return all })

try {
  const p = await open(context)
  await p.evaluate(() => navigator.serviceWorker.ready)
  check('the worker is in charge after the first visit', await until(() => p.evaluate(() => !!navigator.serviceWorker.controller)))
  await p.evaluate(() => new Promise((ok, no) => {
    const r = indexedDB.open('pharos:state')
    r.onsuccess = () => {
      const tx = r.result.transaction('stores', 'readwrite'), shelf = tx.objectStore('stores')
      const q = shelf.getAll(), k = shelf.getAllKeys()
      tx.oncomplete = () => ok(r.result.close())
      tx.onabort = () => no(tx.error)
      k.onsuccess = () => { const set = (n, patch) => { const d = q.result[k.result.indexOf(n)]; shelf.put({ rev: crypto.randomUUID(), version: d?.version ?? 1, state: { ...d?.state, ...patch } }, n) }; set('settings', { welcomed: true }); set('data', { tasks: [{ id: 'x', title: 'Row to the island', done: false, createdAt: 1 }] }) }
    }
  }))
  const files = readFileSync(join(dist, 'sw.js'), 'utf8')
  const list = (n) => JSON.parse(files.match(new RegExp(`const ${n} = (\\[.*\\])`))[1])
  const all = [...list('FIRST'), ...list('REST')]
  check('the rest is fetched once it is quiet', await until(async () => (await cached(p)).length >= all.length, 20_000), `${(await cached(p)).length} of ${all.length} files`)

  // The server is really gone, not only the browser told so.
  await context.setOffline(true)
  await down()
  await p.reload()
  await p.waitForSelector('.stage')
  check('offline it opens with what was saved', await p.getByText('Row to the island').first().waitFor({ timeout: 6000 }).then(() => true, () => false))
  check('Settings opens offline', await p.keyboard.press('Control+k').then(() => p.locator('.palette input').fill('settings')).then(() => p.keyboard.press('Enter')).then(() => p.locator('dialog.settings').waitFor({ timeout: 20_000 })).then(() => true, () => false))
  await p.keyboard.press('Escape')
  const odd = await p.evaluate(async (urls) => (await Promise.all(urls.map(async (u) => (await fetch(u).catch(() => null))?.ok ? null : u))).filter(Boolean), all.map((f) => new URL(f, at).href))
  check('every file of the app is there offline', !odd.length, odd.join(' '))
  const q = await open(context, `${at}?open=signals`)
  check('a shortcut works offline', await q.getByRole('heading', { name: /signals/i }).first().waitFor({ timeout: 5000 }).then(() => true, () => false) && !q.url().includes('open='))
  await q.close()

  // A newer version: one more file, so another list and another number.
  server = await serve()
  await context.setOffline(false)
  await p.reload(); await p.waitForSelector('.stage')
  // Half way through going online: the new worker is there, and the page the server gives out is still the old one.
  const names = () => p.evaluate(() => caches.keys())
  const before = (await names()).join()
  writeFileSync(join(dist, 'sw.js'), files.replace(/VERSION = '\w+'/, "VERSION = 'halfway'").replace(/ENTRY = "[^"]+"/, 'ENTRY = "assets/index-other.js"'))
  await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update().catch(() => {}); await new Promise((ok) => { const w = r.installing; if (!w) return ok(); w.onstatechange = () => w.state === 'redundant' && ok(); setTimeout(ok, 5000) }) })
  check('a page and scripts of two versions are never kept together', (await names()).join() === before && !(await p.getByText('A new version is ready').isVisible()))
  writeFileSync(join(dist, 'sw.js'), files.replace(/VERSION = '\w+'/, "VERSION = 'newer'").replace(/(const FIRST = .*?)assets\/index-[\w-]+\.js/, '$1icon-512.png'))
  await p.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).update() })
  await p.evaluate(() => { window.stillHere = true })
  const strip = p.getByText('A new version is ready')
  check('a new version is offered', await strip.waitFor({ timeout: 8000 }).then(() => true, () => false))
  check('and nothing reloads by itself', await p.evaluate(() => window.stillHere === true))
  if (process.env.SHOTS) await p.screenshot({ path: join(process.env.SHOTS, 'new-version.png') })
  await p.getByRole('button', { name: 'Load it' }).click()
  check('Load it loads it, and the old copy goes', await until(async () => { const names = await p.evaluate(() => window.stillHere ? [] : caches.keys()); return names.length === 1 && names[0].endsWith(':newer') }, 10_000), (await p.evaluate(() => caches.keys())).join(' '))
  // A page that came fresh over the network can already be the new version. Then there is nothing to say.
  await p.waitForSelector('.stage')
  writeFileSync(join(dist, 'sw.js'), files.replace(/VERSION = '\w+'/, "VERSION = 'newest'"))
  await p.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).update() })
  check('a page that is already new takes over without a word', await until(async () => (await p.evaluate(() => caches.keys())).join().endsWith(':newest'), 8000) && !(await strip.isVisible()))
  await p.close()

  // Notifications. Without a screen there is nothing to look at, so the worker is asked what it is showing.
  await context.grantPermissions(['notifications'], { origin: 'http://localhost:4181' })
  const n = await context.newPage()
  await n.addInitScript(() => { localStorage.setItem('pharos:alerts.system', 'on'); Document.prototype.hasFocus = () => window.looking === true })
  await n.goto(at); await n.waitForSelector('.stage')
  const showing = () => n.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => `${x.title}|${x.body}`))
  const test = async () => { await n.keyboard.press('Control+k'); await n.locator('.palette input').fill('send a test signal'); await n.keyboard.press('Enter') }
  await n.evaluate(() => { window.looking = true })
  await test(); await n.waitForTimeout(1200)
  check('someone who is looking at Pharos gets no system notification', (await showing()).length === 0)
  await n.evaluate(() => { window.looking = false })
  await test()
  check('someone who is not gets one', await until(async () => (await showing()).length === 1), (await showing()).join(' '))
  await n.evaluate(() => localStorage.setItem('pharos:alerts.system', 'off'))
  await test(); await n.waitForTimeout(1200)
  check('and none once it is turned off', (await showing()).length === 1)
  const worker = context.serviceWorkers()[0]
  await worker.evaluate(async () => { const [x] = await self.registration.getNotifications(); self.dispatchEvent(new NotificationEvent('notificationclick', { notification: x })) }).catch(() => {})
  check('pressing it opens the signals and takes it away', await n.getByRole('heading', { name: /signals/i }).first().waitFor({ timeout: 5000 }).then(() => true, () => false) && (await showing()).length === 0)
  await n.close()

  // While developing there must be no worker, or it would serve old files.
  const dev = await createServer({ server: { port: 4182, strictPort: true, hmr: false, watch: null }, logLevel: 'error', cacheDir: join(work, 'vite') })
  await dev.listen()
  const d = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage()
  await d.goto('http://localhost:4182/'); await d.waitForSelector('.stage', { timeout: 20_000 }); await d.waitForTimeout(800)
  check('there is no worker while developing', (await d.evaluate(() => navigator.serviceWorker.getRegistrations())).length === 0)
  await d.close()
  await dev.close()
  check('nothing broke on the way', !problems.length, problems.join(' | '))
} finally {
  await browser.close()
  await down().catch(() => {})
  rmSync(work, { recursive: true, force: true })
}
console.log(failed ? `${failed} failed` : 'All good')
process.exit(failed ? 1 : 0)
