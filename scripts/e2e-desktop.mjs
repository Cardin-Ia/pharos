// Starts the built desktop app and checks it the way a person would meet it. On Linux run it with xvfb-run.
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { _electron, chromium } from 'playwright'

const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `  ${more}` : ''}`) }
const until = async (f, ms = 15000) => { const end = Date.now() + ms; for (;;) { const v = await f().catch(() => null); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 200)) } }

// Made-up logs with a total worked out by hand in docs/token-check.md. Real logs on this computer are never read here.
const home = mkdtempSync(join(tmpdir(), 'pharos-logs-'))
for (const [from, to] of [['home/.claude', '.claude'], ['home/.codex', '.codex'], ['extra/gemini', '.gemini'], ['extra/grok', '.grok']]) cpSync(join('tests/fixtures', from), join(home, to), { recursive: true })
const args = ['.', ...(process.platform === 'linux' ? ['--no-sandbox', '--password-store=basic'] : [])]
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(home, '.claude'), CODEX_HOME: join(home, '.codex'), GEMINI_CLI_HOME: home, GROK_HOME: join(home, '.grok'), PHAROS_PHONE_HOST: '127.0.0.1', PHAROS_DATA: mkdtempSync(join(tmpdir(), 'pharos-')) }
const app = await _electron.launch({ args, env })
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

  const kept = await page.evaluate(async () => { const r = await window.pharos.secrets.set('github', 'not-a-real-key'); return [r.ok, (await window.pharos.secrets.present()).github, Object.keys(window.pharos.secrets).join()] })
  check('a key goes in and is never handed back', kept[0] && kept[1] && !kept[2].includes('get'))
  await page.evaluate(() => window.pharos.secrets.clear('github'))

  const hook = await page.evaluate(async () => { const r = await window.pharos.settings.set({ webhook: { enabled: true, port: 42717 } }); return r.ok ? window.pharos.webhookToken() : r.error })
  const post = (token) => fetch('http://127.0.0.1:42717/notify', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'Build finished', priority: 'high', action: 'calc' }) }).then((r) => r.status)
  check('the webhook wants its token', (await post('wrong')) === 401)
  check('a script can send a signal', (await post(hook)) === 204 && await page.getByText('Build finished').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  await shot('signal')
  await page.evaluate(() => window.pharos.settings.set({ webhook: { enabled: false, port: 42717 } }))
  check('turned off, it no longer listens', await post(hook).then(() => false, () => true))

  const used = await page.evaluate(async () => { const r = await window.pharos.tokens(); return r.ok ? r.data.buckets.reduce((a, b) => a + b.input + b.output + b.cacheRead + b.cacheWriteShort + b.cacheWriteLong, 0) : r.error })
  check('the token total is the one worked out by hand', used === 1012750, String(used))
  const stats = await page.evaluate(() => window.pharos.stats())
  check('computer figures are there', stats.ok && stats.data.memTotal > 0 && stats.data.memUsed > 0 && stats.data.memUsed < stats.data.memTotal)
  await page.waitForTimeout(2500)
  const later = await page.evaluate(() => window.pharos.stats())
  // A test computer without a real network card has no speed to tell.
  check('each core and the network are measured', later.ok && later.data.cores.length > 0 && later.data.cores.every((c) => c >= 0 && c <= 1) && (process.platform === 'linux' || (later.data.net?.down >= 0 && later.data.net?.up >= 0)), JSON.stringify(later.data?.net))
  const running = await page.evaluate(() => window.pharos.running())
  check('what is running is known, and Pharos is in it', running.ok && running.data.length > 3 && running.data.every((r) => r.name && r.mem >= 0 && r.cpu >= 0 && r.cpu <= 1) && running.data.some((r) => /electron|pharos/i.test(r.name)), running.ok ? running.data.slice(0, 5).map((r) => `${r.name} ${(r.cpu * 100).toFixed(1)}%`).join(', ') : running.error)
  if (process.platform !== 'linux') {
    const player = await page.evaluate(() => window.pharos.media.read())
    check('the music player of the computer answers', player.ok, JSON.stringify(player).slice(0, 300))
  }

  // The system dialogs are answered here, and what they would have shown is kept.
  const answer = (n) => app.evaluate(({ dialog }, n) => { globalThis.shown ??= []; dialog.showMessageBox = async (...a) => { globalThis.shown.push(a.at(-1)); return { response: n } } }, n)
  const button = { id: 'e2e', label: 'Say hi', icon: 'zap', color: '#ffaa00', steps: [{ type: 'command', command: 'echo from-pharos', showOutput: true }] }
  const run = (b) => page.evaluate(async (b) => { const d = window.pharos.deck; const r = await d.begin(b.id); return r.ok ? d.runStep(r.data, 0) : r }, b)
  await page.evaluate((b) => window.pharos.deck.sync([b]), button)
  check('a command that was not approved cannot run', !(await run(button)).ok)
  await answer(1)
  check('saying no keeps it that way', !(await page.evaluate((b) => window.pharos.deck.approve(b), button)) && !(await run(button)).ok)
  await answer(0)
  const yes = await page.evaluate((b) => window.pharos.deck.approve(b), button)
  const ran = await run(button)
  check('an approved command runs and shows its output', yes && ran.ok && JSON.stringify(ran).includes('from-pharos'), JSON.stringify([yes, ran]).slice(0, 300))
  check('the question shows the exact command', await app.evaluate(() => globalThis.shown.some((b) => b.detail.includes('echo from-pharos'))))

  // Opening a real app and a website.
  const mark = join(home, 'opened')
  const target = { win32: ['C:\\Windows\\System32\\notepad.exe', ''], darwin: ['Calculator', ''], linux: ['/usr/bin/touch', mark] }[process.platform]
  const opener = { id: 'e2e-app', label: 'Open it', icon: 'zap', color: '#ffaa00', steps: [{ type: 'app', target: target[0], args: target[1] }] }
  await page.evaluate((b) => window.pharos.deck.sync([b]), opener)
  await page.evaluate((b) => window.pharos.deck.approve(b), opener)
  const ask = (file, args) => new Promise((done) => execFile(file, args, { timeout: 20000 }, (e, out, err) => done(String(out).trim() || String(err).trim().slice(0, 200))))
  const ps = (script) => ask('powershell.exe', ['-NoProfile', '-Command', script])
  const inSight = async () => process.platform === 'linux' ? existsSync(mark)
    : process.platform === 'darwin' ? /^\d+/.test(await ask('/usr/bin/pgrep', ['-x', 'Calculator']))
      : (await ps("if (Get-Process notepad -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 }) { 'yes' }")) === 'yes'
  // More than once on Windows, so a fault that only shows now and then is caught here. How long each took is told too.
  const took = []
  let seen = true, opened
  for (let i = 0; i < (process.platform === 'win32' ? 5 : 1) && seen; i++) {
    const began = Date.now()
    opened = await run(opener)
    seen = opened.ok && await until(inSight, 45000)
    took.push(`${((Date.now() - began) / 1000).toFixed(1)}s`)
    if (!seen && process.platform === 'win32') took.push(await ps("Get-Process notepad, powershell -ErrorAction SilentlyContinue | Format-Table Id, ProcessName, MainWindowHandle, StartTime, Responding | Out-String"))
    if (process.platform === 'win32') await ask('taskkill', ['/im', 'notepad.exe', '/f']); else if (process.platform === 'darwin') await ask('/usr/bin/pkill', ['-x', 'Calculator'])
  }
  check('a button opens an app, with its window in sight', seen, `${JSON.stringify(opened)} ${took.join(' ')}`)
  check('opening an app gives back no system chatter', !JSON.stringify(opened).includes('CLIXML'))
  await app.evaluate(({ shell }) => { globalThis.sites = []; shell.openExternal = async (u) => { globalThis.sites.push(u) } })
  await page.evaluate(() => { window.pharos.openUrl('https://example.com/'); window.pharos.openUrl('file:///etc/passwd'); window.pharos.openUrl('javascript:alert(1)') })
  check('websites go to the normal browser, and nothing else does', await until(() => app.evaluate(() => globalThis.sites.length > 0)) && await app.evaluate(() => globalThis.sites.join()) === 'https://example.com/')

  // A macro, made and pressed in the real editor.
  await page.getByRole('button', { name: 'Skip setup' }).click()
  await page.getByRole('button', { name: 'Change mode' }).first().click()
  await page.getByRole('menuitemradio', { name: /^Deck/ }).click()
  const deck = page.locator('.deck-mode')
  await deck.getByRole('button', { name: 'Edit' }).click()
  await deck.getByText('Add button').click()
  const edit = page.locator('dialog[open]')
  await edit.getByLabel('Label', { exact: true }).fill('Start work')
  await edit.getByRole('button', { name: 'Remove step' }).click()
  for (const step of ['Run a command', 'Wait', 'Start a timer']) {
    await edit.getByRole('button', { name: 'Add a step' }).click()
    await page.getByRole('menuitem', { name: step }).click()
  }
  await edit.locator('.steps input, .steps textarea').first().fill('echo macro-ran')
  await edit.getByRole('switch', { name: 'Show on paired phones' }).click()
  await page.waitForTimeout(400); await shot('editor')
  await edit.getByRole('button', { name: /^Save/ }).click()
  await edit.waitFor({ state: 'detached' })
  await deck.getByRole('button', { name: 'Done' }).click()
  const asked = () => app.evaluate(() => globalThis.shown.length)
  const before = await asked()
  await deck.getByRole('button', { name: 'Start work' }).click()
  const ticking = (p) => p.getByText(/^2[45]:\d\d$/).first().waitFor({ timeout: 10000 }).then(() => true, () => false)
  check('a macro asks, then runs a command and a timer', await until(async () => (await asked()) > before) && await until(() => page.evaluate(() => document.body.innerText.match(/2[45]:\d\d/))))
  await shot('macro')

  // The phone deck, in a second browser with a phone's screen.
  const on = await page.evaluate(() => window.pharos.settings.set({ phone: { enabled: true, port: 42727 } }))
  const info = await page.evaluate(() => window.pharos.phone.info())
  if (!on.ok) check('the phone deck starts', false, on.error)
  else {
    const browser = await chromium.launch()
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage()
    phone.on('pageerror', (e) => problems.push(e.message))
    await phone.goto(info.url)
    await phone.getByLabel('Code').fill('000000' === info.code ? '111111' : '000000')
    await phone.getByRole('button', { name: 'Pair' }).click()
    check('a wrong code does not pair', await phone.getByText('That code is not right').waitFor({ timeout: 5000 }).then(() => true, () => false))
    if (shots) await phone.screenshot({ path: join(shots, 'phone-pair.png') })
    await phone.getByLabel('Code').fill(info.code)
    await phone.getByRole('button', { name: 'Pair' }).click()
    const key = phone.getByRole('button', { name: 'Start work' })
    check('the right one shows only the shared button', await key.waitFor({ timeout: 8000 }).then(() => true, () => false) && await phone.locator('.key').count() === 1)
    check('and the running timer', await ticking(phone))
    if (shots) await phone.screenshot({ path: join(shots, 'phone.png') })
    const n = await asked()
    await key.click()
    check('a press on the phone runs it on the computer, which still asks', await until(async () => (await asked()) > n))
    const { devices } = await page.evaluate(() => window.pharos.phone.info())
    await page.evaluate((id) => window.pharos.phone.revoke(id), devices[0].id)
    check('a removed phone is locked out', await phone.getByText('This device was removed').waitFor({ timeout: 8000 }).then(() => true, () => false))
    await browser.close()
    await page.evaluate(() => window.pharos.settings.set({ phone: { enabled: false, port: 42727 } }))
  }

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

  // A pop-out is a real window that stays on top, remembers its place and is gone for good once closed.
  const popWindow = (n) => app.evaluate(({ BrowserWindow }, n) => { const w = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(`show=${n}`)); return w && { shown: w.isVisible(), top: w.isAlwaysOnTop(), size: w.isResizable(), move: w.isMovable(), box: w.getBounds() } }, encodeURIComponent(n))
  await page.evaluate(() => window.pharos.pop.open('m:island', { width: 420, height: 480 }))
  check('a mode pops out on top', await until(async () => { const w = await popWindow('m:island'); return w?.shown && w.top && w.size && w.move }))
  const pop = await until(async () => app.windows().find((x) => x.url().includes('role=pop')))
  await pop.locator('.island-do').waitFor(); await pop.waitForTimeout(600); await shot('pop', pop)
  check('a pop-out may not touch settings or approvals', await pop.evaluate(async () => { const no = (p) => p.then(() => false, () => true); return await no(window.pharos.settings.get()) && await no(window.pharos.deck.approve({})) && await no(window.pharos.secrets.present()) }))
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('role=pop')).setBounds({ x: 90, y: 110, width: 500, height: 520 }) }); await page.waitForTimeout(700)
  await pop.getByRole('button', { name: 'Close this window' }).click()
  check('closed, nothing of it is left', await until(async () => !(await popWindow('m:island')) && (await roles()).length === 1))
  await page.evaluate(() => window.pharos.pop.open('m:island', { width: 420, height: 480 }))
  check('it comes back where it was', await until(async () => { const b = (await popWindow('m:island'))?.box; return b && b.width === 500 && b.height === 520 && Math.abs(b.x - 90) < 40 && Math.abs(b.y - 110) < 60 }), JSON.stringify((await popWindow('m:island'))?.box))
  await page.evaluate(() => window.pharos.pop.close('m:island')); await until(async () => !(await popWindow('m:island')))
  await page.evaluate(() => window.pharos.pop.open('javascript:alert(1)', {})); await page.waitForTimeout(500); check('and only shows what Pharos has', (await roles()).length === 1)
  // Figures only the main window may read reach a widget in a window of its own.
  const command = async (q) => { await page.keyboard.press('Control+k'); await page.locator('.palette input').fill(q); await page.waitForTimeout(400); await page.keyboard.press('Enter') }
  await page.getByRole('button', { name: 'Change mode' }).first().click(); await page.getByRole('menuitemradio', { name: /^Full dashboard/ }).click()
  await page.getByRole('button', { name: 'Edit layout' }).click(); await page.getByRole('button', { name: 'Add a widget' }).click(); await page.getByLabel('Find a widget').fill('memory'); await page.locator('.picker button').first().click(); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Done', exact: true }).click(); await page.locator('.w-stats').first().waitFor()
  await command('pop out: mini'); check('the mini player is a small window on top', await until(async () => { const w = await popWindow('x:player'); return w?.shown && w.top && w.box.height < 170 && w.box.width < 420 }), JSON.stringify(await popWindow('x:player')))
  const mini = await until(async () => app.windows().find((x) => x.url().includes('x%3Aplayer'))); check('that says when nothing is on, and is not cut off', await mini.locator('.mini .p-words b').innerText().then((t) => t.length > 3) && await mini.evaluate(() => { const m = document.querySelector('.mini'); return m.scrollHeight <= m.clientHeight + 1 })); await shot('mini', mini)
  await page.evaluate(() => window.pharos.pop.close('x:player')); await until(async () => !(await popWindow('x:player')))
  await command('pop out: system'); const sys = await until(async () => app.windows().find((x) => x.url().includes('role=pop') && x.url().includes('w%3A')))
  check('a widget in a pop-out gets its figures from the main window', !!sys && await sys.locator('.w-stats .sys-head b', { hasText: /\d%/ }).waitFor({ timeout: 12000 }).then(() => true, () => false)); if (sys) { await sys.getByRole('button', { name: 'What is using it?' }).click(); check('and can say what is using the computer', await sys.locator('.sys-list li').first().waitFor({ timeout: 12000 }).then(() => true, () => false)) }; if (sys) { await shot('pop-stats', sys); await sys.getByRole('button', { name: 'Close this window' }).click() }
  await until(async () => (await roles()).length === 1)

  await page.evaluate(() => window.pharos.win('close'))
  check('closing hides to the tray instead of quitting', await until(async () => !(await has('main')).shown))
  // Hidden in the tray, it should be close to asleep. The first reading only starts the count.
  const busy = () => app.evaluate(({ app }) => app.getAppMetrics().map((m) => ({ part: m.name ?? m.type, use: m.cpu.percentCPUUsage })))
  const rest = async (name, most) => {
    await page.waitForTimeout(1500); await busy(); await page.waitForTimeout(6000)
    const parts = await busy(), all = parts.reduce((n, p) => n + p.use, 0)
    const seen = await Promise.all(app.windows().map((w) => w.evaluate(() => `${document.documentElement.dataset.role} ${document.visibilityState}`)))
    check(name, all < most, `${all.toFixed(1)}% processor (${parts.map((p) => `${p.part} ${p.use.toFixed(1)}`).join(', ')}; ${seen.join(', ')})`)
  }
  // The buddy walks the desktop while the window is away. That is drawing, so it is measured apart from resting.
  // Build machines have no graphics card and draw it with the processor, so there the figure is only shown.
  await rest('the buddy out on its own', Infinity)
  await page.evaluate(() => window.pharos.floating({ buddy: false, dock: 'left' }))
  check('turning the buddy off closes its window', await until(async () => !(await has('buddy'))))
  // The browser tool behind these checks keeps pages awake, so this figure is only shown. The strict one is at the end.
  await rest('hidden, kept awake by this test', Infinity)
  // Started again in island mode, the island stands in for the main window from the first moment.
  await page.evaluate(() => window.pharos.win('show')); await until(async () => (await has('main')).shown); await page.keyboard.press('Control+k'); await page.locator('.palette input').fill('mode island'); await page.waitForTimeout(400); await page.keyboard.press('Enter'); await until(async () => (await has('island'))?.shown); await page.waitForTimeout(600)
  check('nothing broke on the way', !problems.length, problems.slice(0, 3).join(' | ').slice(0, 400))
} catch (e) { await shot('stuck').catch(() => {}); check('the run finished', false, e.message.slice(0, 500)) }
await app.evaluate(({ app }) => app.quit()).catch(() => {})
await app.close().catch(() => {})

const again = await _electron.launch({ args, env }).catch(() => null)
if (again) {
  const look = () => again.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => `${new URL(w.webContents.getURL()).searchParams.get('role')}${w.isVisible() ? '' : ' hidden'}`).sort().join())
  // The buddy was switched off above for that run only.
  check('started in island mode, only the island and the buddy are in sight', await until(async () => (await look()) === 'buddy,island,main hidden'), await look())
  await new Promise((r) => setTimeout(r, 5000)); check('and it stays that way', (await look()) === 'buddy,island,main hidden', await look())
  await again.evaluate(({ app }) => app.quit()).catch(() => {}); await again.close().catch(() => {})
}

// The same app once more, on its own. See rest-hook.cjs.
const alone = await new Promise((done) => execFile(createRequire(import.meta.url)('electron'), ['-r', './scripts/rest-hook.cjs', '.', ...(process.platform === 'linux' ? ['--no-sandbox', '--password-store=basic'] : [])], { timeout: 90000, env: { ...process.env, CLAUDE_CONFIG_DIR: join(home, '.claude'), CODEX_HOME: join(home, '.codex'), GEMINI_CLI_HOME: home, GROK_HOME: join(home, '.grok'), PHAROS_DATA: mkdtempSync(join(tmpdir(), 'pharos-')) } }, (e, out) => {
  const line = /^REST (.*)$/m.exec(String(out))?.[1]
  done(line ? JSON.parse(line) : { error: String(e ?? 'no figures') })
}))
const use = alone.parts?.reduce((n, p) => n + p.use, 0)
check('closed to the tray, it stops drawing', alone.drawn > 0 && alone.frames === 0 && alone.page === 'hidden' && !alone.shown, JSON.stringify({ ...alone, parts: undefined }))
check('it rests while hidden', use < 5, alone.parts ? `${use.toFixed(1)}% processor (${alone.parts.map((p) => `${p.part} ${p.use.toFixed(1)}`).join(', ')})` : '')
console.log(failed ? `${failed} failed` : 'all good')
process.exit(failed ? 1 : 0)
