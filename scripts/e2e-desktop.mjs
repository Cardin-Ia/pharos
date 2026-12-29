// Starts the built desktop app and checks it the way a person would meet it. On Linux run it with xvfb-run.
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright'

const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `  ${more}` : ''}`) }
const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f().catch(() => null); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 200)) } }

const app = await _electron.launch({ args: ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], env: { ...process.env, PHAROS_DATA: mkdtempSync(join(tmpdir(), 'pharos-')) } })
const problems = []
app.on('window', (w) => { w.on('pageerror', (e) => problems.push(e.message)); w.on('console', (m) => m.type() === 'error' && problems.push(m.text())) })
const page = await app.firstWindow()
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
const roles = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => ({ role: new URL(w.webContents.getURL()).searchParams.get('role'), shown: w.isVisible(), top: w.isAlwaysOnTop() })))
const has = (role) => roles().then((l) => l.find((x) => x.role === role))
const shot = async (name, w = page) => { if (shots) await w.screenshot({ path: join(shots, `${name}.png`) }) }

try {
  await page.waitForSelector('.stage', { timeout: 30000 })
  check('the main window opens', (await has('main'))?.shown)
  check('the bridge is there, and Node is not', await page.evaluate(() => window.pharos.caps.desktop && typeof require === 'undefined' && typeof process === 'undefined'))
  check('an unknown name is refused', await page.evaluate(() => window.pharos.deck.begin('nope').then((r) => !r.ok)))
  check('the page cannot load a script from elsewhere', await page.evaluate(() => new Promise((r) => { const s = document.createElement('script'); s.src = 'https://example.com/x.js'; s.onerror = () => r(true); s.onload = () => r(false); document.head.append(s) })))
  problems.length = 0
  await page.waitForTimeout(3000)
  await shot('main')

  for (const mode of ['island', 'dock']) {
    await page.evaluate((m) => window.pharos.setMode(m), mode)
    check(`${mode} floats on top and the main window hides`, await until(async () => (await has(mode))?.shown && (await has(mode)).top && !(await has('main')).shown))
    const w = app.windows().find((x) => x.url().includes(`role=${mode}`))
    await w?.waitForSelector(`.${mode}`)
    check(`${mode} may not touch settings or approvals`, await w.evaluate(async () => { const no = (p) => p.then(() => false, () => true); return await no(window.pharos.settings.get()) && await no(window.pharos.deck.approve({})) && await no(window.pharos.secrets.present()) }))
    await w.waitForTimeout(1200)
    await shot(mode, w)
    check(`the buddy floats while ${mode} is up`, await until(() => has('buddy')))
  }
  const buddy = app.windows().find((x) => x.url().includes('role=buddy'))
  await buddy?.waitForTimeout(2500)
  if (buddy) await shot('buddy', buddy)
  await page.evaluate(() => window.pharos.setMode('dashboard'))
  check('going back closes the floating windows', await until(async () => (await roles()).length === 1 && (await has('main')).shown))
  await page.evaluate(() => window.pharos.win('close'))
  check('closing hides to the tray instead of quitting', await until(async () => !(await has('main')).shown))
  check('nothing broke on the way', !problems.length, problems.slice(0, 3).join(' | ').slice(0, 400))
} catch (e) { check('the run finished', false, e.message.slice(0, 500)) }
await app.evaluate(({ app }) => app.quit()).catch(() => {})
await app.close().catch(() => {})
console.log(failed ? `${failed} failed` : 'all good')
process.exit(failed ? 1 : 0)
