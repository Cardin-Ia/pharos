// Starts the built desktop app and checks it the way a person would meet it. On Linux run it with xvfb-run.
import { execFile } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { _electron, chromium } from 'playwright'

// Always around noon for the app, whatever the hour is: quiet hours and the end of the day would change what there is to see.
process.env.TZ = `Etc/GMT${((h) => (h > 0 ? `-${h}` : `+${-h}`))(12 - new Date().getUTCHours())}`
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `  ${more}` : ''}`) }
/** What stands in the menu of the top bar. */
const fromMenu = async (p, name) => { await p.getByRole('button', { name: 'Menu', exact: true }).first().click(); await p.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click() }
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
  // Ask and Tell share a field. Browser automation alone can type even into
  // an unfocused renderer, so also check where native keystrokes would go.
  const typeToMate = async (w, role) => {
    await w.locator('.mate:not([data-gone="1"]):not([data-under="1"]) .mate-touch').first().click()
    const input = w.getByRole('textbox', { name: /^Ask or tell / })
    await input.click()
    const focused = () => app.evaluate(({ BrowserWindow }, roleName) => BrowserWindow.getFocusedWindow()?.webContents.getURL().includes('role=' + roleName), role)
    check(`the ${role} window receives keyboard focus`, await until(focused, 3000))
    for (const text of ['What is due today?', 'Set a timer for 10 minutes']) {
      await w.keyboard.type(text)
      check(`${role} accepts "${text}"`, await input.inputValue() === text)
      await w.keyboard.press('ControlOrMeta+a')
      await w.keyboard.press('Backspace')
    }
    await w.keyboard.press('Escape')
    await input.waitFor({ state: 'detached' })
  }
  await typeToMate(page, 'main')
  await page.evaluate(() => window.pharos.win('close'))
  const floating = await until(async () => app.windows().find(w => w.url().includes('role=buddy')))
  await typeToMate(floating, 'buddy')
  check('typing leaves the dashboard in the tray', !(await has('main')).shown)
  await page.evaluate(() => window.pharos.win('show'))
  await until(async () => (await has('main')).shown)
  // Use the saved settings, not a synthetic floating-window request.
  const desktopBuddies = async (count, area) => {
    await fromMenu(page, 'Settings')
    const dialog = page.locator('dialog[open]')
    await dialog.getByRole('tab', { name: /Desktop/ }).or(dialog.getByRole('button', { name: 'Desktop', exact: true })).first().click()
    await dialog.getByLabel('Desktop buddies', { exact: true }).selectOption(count)
    await dialog.getByRole('radio', { name: area, exact: true }).click()
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'detached' })
    await page.waitForTimeout(800)
  }
  const crewBefore = await page.locator('.mate').count()
  await desktopBuddies('0', 'Bottom')
  await page.evaluate(() => window.pharos.setMode('island'))
  await until(async () => (await has('island'))?.shown)
  check('zero desktop buddies leaves the island alone', !(await has('buddy')))
  await page.evaluate(() => window.pharos.setMode('dashboard'))
  await desktopBuddies('1', 'Surfaces only')
  await page.evaluate(() => window.pharos.setMode('dock'))
  const dock = await until(async () => app.windows().find(w => w.url().includes('role=dock')))
  const seated = w => w.locator('.crew[data-surface] .mate:not([data-gone="1"])')
  await seated(dock).first().waitFor()
  check('only the main buddy sits on the side dock', await seated(dock).count() === 1 && await seated(dock).first().getAttribute('data-mate') === 'wick' && !(await has('buddy')))
  await page.evaluate(() => window.pharos.setMode('dashboard'))
  await desktopBuddies('3', 'Surfaces only')
  await page.evaluate(() => window.pharos.setMode('island'))
  const island = await until(async () => app.windows().find(w => w.url().includes('role=island')))
  await seated(island).first().waitFor()
  await island.waitForTimeout(1200)
  const small = await seated(island).first().boundingBox()
  const edge = await island.locator('.island').boundingBox()
  check('feet rest on the visible island', Math.abs(small.y + small.height * 62 / 72 - edge.y) < 2 && !(await has('buddy')))
  await shot('buddy-small', island)
  await typeToMate(island, 'island')
  await page.evaluate(() => window.pharos.setMode('tray'))
  const bar = await until(async () => app.windows().find(w => w.url().includes('role=buddy')))
  await seated(bar).nth(2).waitFor()
  check('three larger buddies fit on the taskbar', await seated(bar).count() === 3 && (await seated(bar).first().boundingBox()).width > small.width)
  await shot('buddy-large', bar)
  await page.evaluate(() => window.pharos.setMode('dashboard'))
  await desktopBuddies('', 'Bottom')
  check('the dashboard still has the full crew', await until(async () => await page.locator('.mate').count() === crewBefore))
  await page.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click()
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
  const free = edit.getByRole('switch', { name: 'Also run it from my phone without asking' })
  check('a shared command asks here for a press on a phone, and that has a switch of its own', await free.isDisabled() && await free.getAttribute('aria-checked') === 'false')
  await edit.getByRole('switch', { name: 'Ask before running' }).click()
  check('which only counts once pressing it here does not ask', await free.isEnabled() && await free.getAttribute('aria-checked') === 'false')
  await edit.getByRole('switch', { name: 'Ask before running' }).click()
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

  /** Makes a switch in the editor, the way a person does. */
  const shareQuiet = async () => {
    await deck.getByRole('button', { name: 'Edit' }).click()
    await deck.getByText('Add button').click()
    await edit.getByRole('radio', { name: 'Switch' }).or(edit.getByRole('button', { name: 'Switch', exact: true })).first().click()
    await edit.getByLabel('Label', { exact: true }).fill('Quiet')
    await edit.getByLabel('It is on when this is').selectOption('dnd')
    await edit.getByRole('switch', { name: 'Show on paired phones' }).click()
    await page.waitForTimeout(300); await shot('editor-switch')
    await edit.getByRole('button', { name: /^Save/ }).click()
    await edit.waitFor({ state: 'detached' })
    await deck.getByRole('button', { name: 'Done' }).click()
  }

  // The phone deck, in a second browser with a phone's screen.
  const on = await page.evaluate(() => window.pharos.settings.set({ phone: { enabled: true, port: 42727 } }))
  const info = await page.evaluate(() => window.pharos.phone.info())
  if (!on.ok) check('the phone deck starts', false, on.error)
  else {
    const browser = await chromium.launch()
    check('mirror starts off', !(await page.evaluate(() => window.pharos.settings.get())).mirror.enabled)
    const enable = enabled => page.evaluate(enabled => window.pharos.settings.set({ mirror: { port: 42747, enabled } }), enabled)
    const mirrorInfo = () => page.evaluate(() => window.pharos.mirror.info())
    await enable(true)
    const m = await mirrorInfo()
    const screen = await browser.newPage({ viewport: { width: 390, height: 844 } })
    screen.on('pageerror', e => problems.push(e.stack))
    screen.on('console', msg => { if (msg.type() === 'error') problems.push(msg.text()) })
    await screen.goto(m.url)
    if (!m.url.includes('127.0.0.1')) check('plain HTTP without secure APIs', await screen.evaluate(() => !isSecureContext && !crypto.randomUUID && !crypto.subtle))
    check('unpaired browser has no dashboard', !await screen.locator('.stage').count())
    await screen.getByLabel('Mirror code').fill(m.code)
    await screen.getByRole('button', { name: 'Pair' }).click()
    await screen.waitForSelector('.stage', { timeout: 15000 })
    check("dashboard controls are inert", await screen.locator("[data-item]").first().evaluate(el => !!el.closest("[inert]")))
    for (const width of [390, 1280]) {
      await screen.setViewportSize({ width, height: 844 })
      await screen.waitForTimeout(1400)
      await shot('mirror-' + width, screen)
    }
    const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage()
    phone.on('pageerror', (e) => problems.push(e.message))
    await phone.goto(info.url)
    await phone.getByLabel('Code').fill('000000' === info.code ? '111111' : '000000')
    await phone.getByRole('button', { name: 'Pair' }).click()
    check('a wrong code does not pair', await phone.getByText('That code is not right').waitFor({ timeout: 5000 }).then(() => true, () => false))
    if (shots) await phone.screenshot({ path: join(shots, 'phone-pair.png') })
    const [old] = await page.evaluate(() => window.pharos.phone.info()).then((i) => [i.devices.length])
    check('and the computer knows of no device yet', old === 0)
    await phone.getByLabel('Code').fill(info.code)
    await phone.getByRole('button', { name: 'Pair' }).click()
    const key = phone.getByRole('button', { name: 'Start work' })
    check('the right one shows only the shared button', await key.waitFor({ timeout: 8000 }).then(() => true, () => false) && await phone.locator('.key').count() === 1)
    check('and the running timer', await ticking(phone))
    if (shots) await phone.screenshot({ path: join(shots, 'phone.png') })
    await phone.getByRole('navigation').getByRole('button', { name: 'Deck' }).click()
    if (shots) { await phone.waitForTimeout(600); await phone.screenshot({ path: join(shots, 'phone-deck.png') }) }
    const n = await asked()
    await key.click()
    check('a press on the phone runs it on the computer, which still asks', await until(async () => (await asked()) > n))
    check('and it knows that it came from a device', await app.evaluate(() => globalThis.shown.at(-1).detail.includes('Pressed on a paired device.')))
    const { devices } = await page.evaluate(() => window.pharos.phone.info())
    await page.evaluate((id) => window.pharos.phone.revoke(id), devices[0].id)
    check('a removed phone is locked out', await phone.getByText('This device was removed').waitFor({ timeout: 8000 }).then(() => true, () => false))

    // A second phone, this time by what the QR code holds. It presses a harmless switch and sees it change.
    const wire = []
    const two = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage()
    two.on('pageerror', (e) => problems.push(e.message))
    two.on('request', (r) => { if (r.url().includes('/link/')) wire.push([r.url(), r.postData() ?? '']) })
    two.on('response', (r) => { if (/link\/(say|open|pair)/.test(r.url())) void r.text().then((t) => wire.push([r.url(), t])).catch(() => {}) })
    await shareQuiet()
    await two.goto((await page.evaluate(() => window.pharos.phone.info(true))).scan)
    const deckTab = two.getByRole('navigation').getByRole('button', { name: 'Deck' })
    check('a scanned code pairs without typing', await deckTab.waitFor({ timeout: 8000 }).then(() => true, () => false))
    check('and is gone from the address', !two.url().includes('#'))
    await deckTab.click()
    const sw = two.getByRole('button', { name: 'Quiet' })
    await sw.waitFor({ timeout: 8000 })
    check('a switch says how things are', await sw.getAttribute('aria-pressed') === 'false')
    await sw.click()
    check('pressing it changes the computer, and the phone shows it', await until(async () => await sw.getAttribute('aria-pressed') === 'true'))
    if (shots) { await two.waitForTimeout(600); await two.screenshot({ path: join(shots, 'phone-switch.png') }) }
    await sw.click()
    check('and pressing it again does the other half', await until(async () => await sw.getAttribute('aria-pressed') === 'false'))
    await two.getByRole('navigation').getByRole('button', { name: 'Today' }).click()
    await two.getByRole('textbox', { name: 'Add a task' }).fill('Bring the umbrella')
    await two.keyboard.press('Enter')
    const back = await two.getByRole('checkbox', { name: 'Bring the umbrella' }).waitFor({ timeout: 6000 }).then(() => true, () => false)
    if (!back && shots) await two.screenshot({ path: join(shots, 'phone-failed.png') })
    check('a task added on the phone comes back from the computer', back)
    check('a desktop task update reaches the mirror', await until(() => screen.getByText('Bring the umbrella').first().isVisible()))
    const blank = () => screen.getByText('Not connected').waitFor({ timeout: 5000 })
    await enable(false)
    await blank()
    await enable(true)
    await screen.waitForSelector('.stage')
    await page.evaluate(id => window.pharos.mirror.revoke(id), (await mirrorInfo()).devices[0].id)
    await blank()
    check('mirror clears on disable and revoke', !await screen.locator('.stage').count())
    await screen.close()
    await enable(false)
    // Two changes to the pages, the second before the first has come back.
    await two.getByRole('button', { name: 'More', exact: true }).first().click()
    await two.getByRole('button', { name: /^Arrange/ }).click()
    await two.getByRole('textbox', { name: 'Name of this page' }).first().fill('Now')
    await two.getByRole('button', { name: 'Move Tasks up' }).click()
    if (shots) await two.screenshot({ path: join(shots, 'phone-arrange.png') })
    await two.keyboard.press('Escape')
    const nav = two.getByRole('navigation').getByRole('button', { name: 'Now' })
    check('two quick changes to the pages both stay', await nav.waitFor({ timeout: 5000 }).then(() => true, () => false) && await until(async () => (await two.locator('.pp-page').first().locator('h2').allInnerTexts()).join().toLowerCase() === 'up next,tasks,timer,dates'))
    check('nothing of it can be read on the wire', wire.length > 5 && !wire.some(([, t]) => /umbrella|Quiet|press|dnd/.test(t)), wire.length)
    // Somebody who recorded a press and sends it again.
    const said = wire.filter(([u, t]) => u.endsWith('/link/say') && t.includes('"n"')).at(-1)
    const again = await fetch(said[0], { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: said[1] })
    check('a recorded message sent again is refused', again.status === 409, again.status)
    check('and so is a page of somebody else', (await fetch(said[0], { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' }, body: said[1] })).status === 403)
    const left = (await page.evaluate(() => window.pharos.phone.info())).devices
    await page.evaluate((id) => window.pharos.phone.revoke(id), left[0].id)
    check('taking its access away works at once', await two.getByText('This device was removed').waitFor({ timeout: 8000 }).then(() => true, () => false))
    await browser.close()
    await page.evaluate(() => window.pharos.settings.set({ phone: { enabled: false, port: 42727 } }))
  }

  // The website, at its real https address, in a browser on this same computer. Its files come from dist when that was built.
  if (existsSync('dist/index.html')) {
    const on = await page.evaluate(() => window.pharos.settings.set({ site: { enabled: true, port: 4273 } }))
    check('the link for the website starts', on.ok, on.error)
    const browser = await chromium.launch()
    const at = 'https://cardin-ia.github.io'
    const web = await browser.newContext({ viewport: { width: 1360, height: 860 }, serviceWorkers: 'block' })
    const files = async (r) => { const p = new URL(r.request().url()).pathname.replace(/^\/pharos\//, '') || 'index.html'; await (existsSync(join('dist', p)) ? r.fulfill({ path: join('dist', p) }) : r.fulfill({ status: 404 })) }
    await web.route(`${at}/**`, files)
    const site = await web.newPage()
    site.on('pageerror', (e) => problems.push(e.message))
    const loud = []
    site.on('console', (m) => { if (m.type() === 'error') loud.push(m.text()) })
    if (shots) {
      await page.evaluate(() => window.pharos.settings.set({ phone: { enabled: true, port: 42727 } }))
      await page.getByRole('button', { name: /^(Menu|Change mode)$/ }).click(); await page.getByRole('menuitemradio', { name: /^Full dashboard/ }).click()
      await fromMenu(page, 'Settings')
      await page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Phone' }).click(); await page.waitForTimeout(1500); await shot('settings-phone')
      await page.keyboard.press('Escape')
      await page.evaluate(() => window.pharos.settings.set({ phone: { enabled: false, port: 42727 } }))
    }
    const pairSite = async () => {
      await site.goto(`${at}/pharos/`)
      const skip = site.getByRole('button', { name: /skip|start with|empty/i }).first()
      if (await skip.waitFor({ timeout: 6000 }).then(() => true, () => false)) await skip.click()
      await fromMenu(site, 'Settings')
      await site.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Phone' }).click()
      await site.getByRole('button', { name: 'Pair', exact: true }).first().click()
      await site.getByLabel('Code').fill((await page.evaluate(() => window.pharos.phone.info())).code)
      await site.locator('.pp-go').click()
    }
    await web.grantPermissions([], { origin: at })
    await pairSite()
    const refused = await site.getByText(/did not answer/).waitFor({ timeout: 8000 }).then(() => true, () => false)
    check('without the permission of the browser it says what to do', refused, loud.at(-1))
    if (shots) await site.screenshot({ path: join(shots, 'site-refused.png') })
    await web.grantPermissions(['local-network-access'], { origin: at }).catch((e) => check('the browser knows the permission', false, e.message))
    await site.getByLabel('Code').fill((await page.evaluate(() => window.pharos.phone.info())).code)
    const n = await asked()
    await site.locator('.pp-go').click()
    check('the website pairs from https, after a yes on the desktop', await site.getByText('Paired with your computer').first().waitFor({ timeout: 10000 }).then(() => true, () => false) && (await asked()) === n + 1, loud.at(-1))
    check('and that question names the site', await app.evaluate(() => globalThis.shown.at(-1).detail.includes('https://cardin-ia.github.io')))
    check('and says all it gets, notes and music too', await app.evaluate(() => ['notes', 'reminders', 'signals with their text', 'music', 'clear signals'].every((w) => globalThis.shown.at(-1).detail.includes(w))))
    if (shots) await site.screenshot({ path: join(shots, 'site-paired.png') })
    await site.keyboard.press('Escape')
    await site.getByRole('button', { name: /^(Menu|Change mode)$/ }).click()
    await site.getByRole('menuitemradio', { name: /^Deck/ }).click()
    await site.getByRole('button', { name: 'Your computer' }).click()
    const sw = site.getByRole('button', { name: 'Quiet' })
    await sw.waitFor({ timeout: 8000 })
    await sw.click()
    check('it presses a button of the desktop app and sees it change', await until(async () => await sw.getAttribute('aria-pressed') === 'true'))
    if (shots) await site.screenshot({ path: join(shots, 'site-deck.png') })
    await sw.click()
    await until(async () => await sw.getAttribute('aria-pressed') === 'false')
    // The whole phone view on top of the page, and back.
    await site.getByRole('button', { name: /^(Menu|Change mode)$/ }).click(); await site.getByRole('menuitemradio', { name: /^Full dashboard/ }).click()
    await fromMenu(site, 'Settings')
    await site.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Phone' }).click()
    await site.getByText(/^Connected to 127/).waitFor({ timeout: 8000 })
    await site.getByRole('button', { name: 'Open', exact: true }).click()
    const seen = site.locator('.pp').getByText('Bring the umbrella')
    check('the browser shows what the computer has', await seen.waitFor({ timeout: 8000 }).then(() => true, () => false))
    if (shots) await site.screenshot({ path: join(shots, 'site-view.png') })
    await site.getByRole('button', { name: 'Back to Pharos on this device' }).click()
    check('and goes back to its own page', await site.locator('.pp').count() === 0)
    // Switched off and on again on the computer. It stays paired.
    const link = (on) => page.evaluate((on) => window.pharos.settings.set({ site: { enabled: on, port: 4273 } }), on)
    await link(false)
    await fromMenu(site, 'Settings')
    await site.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Phone' }).click()
    check('switched off here, the website is cut off at once', await site.getByText('It does not answer right now.').waitFor({ timeout: 8000 }).then(() => true, () => false))
    await link(true)
    check('and switched on it is back without pairing again', await site.getByText(/^Connected to 127/).waitFor({ timeout: 20000 }).then(() => true, () => false))
    // Another website gets nowhere, with the same permission.
    const evil = await browser.newContext()
    await evil.route('https://evil.example/**', (r) => r.fulfill({ contentType: 'text/html', body: '<p>hello' }))
    await evil.grantPermissions(['local-network-access'], { origin: 'https://evil.example' })
    const other = await evil.newPage()
    await other.goto('https://evil.example/')
    check('no other website gets an answer', await other.evaluate(() => fetch('http://127.0.0.1:4273/link/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}', targetAddressSpace: 'loopback' }).then(() => false, () => true)))
    await browser.close()
    await page.evaluate(() => window.pharos.settings.set({ site: { enabled: false, port: 4273 } }))
  }

  for (const mode of ['island', 'dock']) {
    await page.evaluate((m) => window.pharos.setMode(m), mode)
    check(`${mode} floats on top and the main window hides`, await until(async () => (await has(mode))?.shown && (await has(mode)).top && !(await has('main')).shown))
    const w = app.windows().find((x) => x.url().includes(`role=${mode}`))
    await w?.waitForSelector(`.${mode}`)
    check(`${mode} may not touch settings or approvals`, await w.evaluate(async () => { const no = (p) => p.then(() => false, () => true); return await no(window.pharos.settings.get()) && await no(window.pharos.deck.approve({})) && await no(window.pharos.secrets.present()) }))
    await w.waitForTimeout(1200)
    await shot(mode, w)
    if (mode === 'island') {
      const top = async () => (await w.locator('.island').boundingBox()).y
      const { x, width } = await w.locator('.island').boundingBox(), was = await top(), middle = x + width / 2
      await w.mouse.move(middle, was + 200); await w.mouse.move(middle, 2)
      check('a pointer above the island sends it down', await until(async () => await top() >= was + 49)); await shot('island-down', w)
      await w.mouse.move(middle + 10, 30); await w.waitForTimeout(800)
      check('it stays down while something behind it is used, and clicks go through there', await top() >= was + 49 && !(await w.evaluate(([a, b]) => !!document.elementFromPoint(a, b)?.closest('.island'), [middle + 10, 30])))
      await w.mouse.move(middle, was + 300)
      check('and it comes back up afterwards', await until(async () => await top() <= was + 1))
      await w.locator('.island-rest').click(); await w.getByRole('button', { name: 'Choose what is in here' }).click()
      const pick = w.locator('dialog.contents'); await pick.getByLabel('Find something to add').fill('notes'); await pick.locator('.gallery-see').first().click()
      await w.locator('dialog.look').getByRole('button', { name: /^Add / }).click()
      check('the island is filled in its own window, with a preview first', await until(async () => (await pick.locator('.part-rows').innerText()).includes('Notes')) && !(await has('main')).shown); await shot('island-edit', w)
      await pick.getByRole('button', { name: 'Done' }).click()
    }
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
  await page.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click(); await page.getByRole('menuitemradio', { name: /^Full dashboard/ }).click()
  await page.getByRole('button', { name: 'Edit layout' }).click(); await page.getByRole('button', { name: 'Add a widget' }).click(); await page.getByLabel('Find a widget').fill('memory'); await page.locator('.picker button').first().click(); await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'Done', exact: true }).click(); await page.locator('.w-stats').first().waitFor()
  await command('pop out: mini'); check('the mini player is a small window on top', await until(async () => { const w = await popWindow('x:player'); return w?.shown && w.top && w.box.height < 170 && w.box.width < 420 }), JSON.stringify(await popWindow('x:player')))
  const mini = await until(async () => app.windows().find((x) => x.url().includes('x%3Aplayer'))); check('that says when nothing is on, and is not cut off', await mini.locator('.mini .p-words b').innerText().then((t) => t.length > 3) && await mini.evaluate(() => { const m = document.querySelector('.mini'); return m.scrollHeight <= m.clientHeight + 1 })); await shot('mini', mini)
  await page.evaluate(() => window.pharos.pop.close('x:player')); await until(async () => !(await popWindow('x:player')))
  await command('pop out: system'); const sys = await until(async () => app.windows().find((x) => x.url().includes('role=pop') && x.url().includes('w%3A')))
  check('a widget in a pop-out gets its figures from the main window', !!sys && await sys.locator('.w-stats .sys-head b', { hasText: /\d%/ }).waitFor({ timeout: 12000 }).then(() => true, () => false)); if (sys) { await sys.getByRole('button', { name: 'What is using it?' }).click(); { /* As long as the app waits itself: the system is asked twice, for up to 25 seconds each. */ const seen = await sys.locator('.sys-list li').first().waitFor({ timeout: 55000 }).then(() => true, () => false); check('and can say what is using the computer', seen, seen ? '' : await sys.locator('.w-stats').innerText()) } }; if (sys) { await shot('pop-stats', sys); await sys.getByRole('button', { name: 'Close this window' }).click() }
  await until(async () => (await roles()).length === 1)

  await page.evaluate(() => window.pharos.win('close'))
  // A school with a sign-in page of its own, which knows nothing of tokens.
  const says = (r, body, more = {}) => { r.writeHead(200, { 'content-type': 'application/json', ...more }); r.end('while(1);' + JSON.stringify(body)) }
  const canvas = createServer((q, r) => {
    const inside = /school=in/.test(q.headers.cookie ?? ''), path = q.url.split('?')[0]
    if (path === '/login') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('<form action="/enter"><button>Let me in</button></form>') }
    if (path === '/enter') { r.writeHead(302, { location: '/', 'set-cookie': 'school=in; Path=/; HttpOnly' }); return r.end() }
    if (path === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end('Dashboard') }
    if (!inside || q.headers.authorization) { r.writeHead(401); return r.end() }
    return says(r, path.endsWith('/self') ? { id: 1 } : path.endsWith('/courses') ? [{ id: 5, name: 'Rowing', course_code: 'ROW 1' }] : [])
  })
  await new Promise((ok) => canvas.listen(0, '127.0.0.1', ok)); const school = `http://127.0.0.1:${canvas.address().port}`
  await page.evaluate(() => window.pharos.win('show')); await page.keyboard.press('Escape'); await fromMenu(page, 'Settings')
  await page.getByRole('tab', { name: /Connections/ }).or(page.getByRole('button', { name: 'Connections' })).first().click(); await page.locator('.sources button').filter({ has: page.getByText('Canvas', { exact: true }) }).click()
  const setup = page.locator('dialog.connect'); await setup.getByLabel('Your school').fill(school); await setup.getByRole('button', { name: /As typed/ }).click()
  check('Canvas asks for no token', !(await setup.getByLabel('Access token').count())); await shot('canvas-signin')
  const gate = app.waitForEvent('window', { timeout: 15000 }); await setup.getByRole('button', { name: 'Sign in to Canvas' }).click()
  const door = await gate; check('the school page has no way into Pharos', await door.evaluate(() => typeof window.pharos === 'undefined' && typeof require === 'undefined'))
  await door.getByRole('button', { name: 'Let me in' }).click()
  check('signing in at the school connects Canvas and closes the window', await setup.waitFor({ state: 'detached', timeout: 15000 }).then(() => true, () => false) && door.isClosed(), await setup.innerText().catch(() => ''))
  // Another address is tried and given up on. The one that works is not touched by that.
  const second = app.waitForEvent('window', { timeout: 15000 }); const other = page.evaluate((u) => window.pharos.school(u), school.replace('127.0.0.1', 'localhost'))
  const shut = await second; await shut.getByRole('button', { name: 'Let me in' }).waitFor({ timeout: 10000 }); await shut.close()
  check('a second school that is given up on is not taken', !(await other).ok); await page.evaluate(() => window.pharos.school(false))
  const windows = app.windows().length
  check('and the first one still works, without signing in again', (await page.evaluate((u) => window.pharos.school(u), school)).ok && app.windows().length === windows)
  canvas.close(); problems.splice(0, problems.length, ...problems.filter((x) => !/401/.test(x)))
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
} catch (e) {
  await shot('failed').catch(() => {})
  check('the run finished', false, e.message.slice(0, 500))
}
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
