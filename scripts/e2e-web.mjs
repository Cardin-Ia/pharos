// Opens the built site in a real browser and uses it: first start, saving, demo mode, every mode and a phone.
// The parts do not depend on each other and run two at a time. Name some to run only those: node scripts/e2e-web.mjs start buddy
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { infront, under } from './check-buddy.mjs'

// Always around noon for the app, whatever the hour is: quiet hours and the end of the day would change what there is to see.
process.env.TZ = `Etc/GMT${((h) => (h > 0 ? `-${h}` : `+${-h}`))(12 - new Date().getUTCHours())}`
/** What takes more than a sign-in is folded away. */
const advanced = async (at) => { await at.locator('form, .advanced').first().waitFor(); const d = at.locator('details.advanced:not(.wrong)').first(); if (await d.count() && !(await d.evaluate((x) => x.open))) await d.locator('> summary').click() }
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const PORT = +(process.env.PORT ?? 4173)
// By number: where a machine takes localhost for its newer address, the sign-in pages that come back to 127.0.0.1 would find nobody.
const server = await preview({ preview: { host: '127.0.0.1', port: PORT, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch()
// SLOW=6 holds every page to a sixth of its speed, to see here what only goes wrong on a slow machine.
if (process.env.SLOW) {
  const fresh = browser.newContext.bind(browser)
  browser.newContext = async (o) => { const c = await fresh(o); c.on('page', (p) => void c.newCDPSession(p).then((s) => s.send('Emulation.setCPUThrottlingRate', { rate: +process.env.SLOW })).catch(() => {})); return c }
}
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `  ${more}` : ''}`) }
const problems = []
/** What stands in the menu of the top bar. */
const fromMenu = async (p, name) => { await p.getByRole('button', { name: 'Menu', exact: true }).first().click(); await p.getByRole('menuitem', { name: new RegExp(`^${name}`) }).click() }
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (await f()) return true; return false }
async function open(options, demo) {
  const c = await browser.newContext(options)
  // Nothing leaves the machine during a test. A made-up service (https) may refuse or not know something, a file of the app itself (http) may not.
  await c.route((u) => u.hostname !== 'localhost', (r) => r.abort())
  // This runs in frames as well, and a framed page may not have any storage.
  if (demo) await c.addInitScript(() => { try { localStorage.setItem('pharos:demo', '1') } catch { /* Not one of ours. */ } })
  const p = await c.newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|WebGL/.test(m.text()) && !(/status of 40[34]/.test(m.text()) && /^https:/.test(m.location().url))) problems.push(m.text()) })
  await p.goto(`http://localhost:${PORT}/`)
  await p.waitForSelector('.stage')
  return p
}
const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, `${n}.png`) }) }

async function start() {
  // Without a graphics card a moving 3D scene leaves no time for anything else, so saving is timed with it standing still.
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  // Through the setup one step at a time, leaving some of it empty.
  await p.getByLabel('Your name').fill('Sam')
  const next = p.getByRole('button', { name: 'Next' })
  await next.click(); await p.getByLabel('GitHub username').waitFor()
  await next.click(); await p.getByRole('radiogroup', { name: 'Buddy' }).getByRole('radio').nth(2).click()
  await next.click(); await p.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio').nth(1).click(); await shot(p, 'setup-look')
  await next.click(); await shot(p, 'setup-layout'); await p.getByRole('button', { name: 'Back' }).click(); await next.click()
  await p.getByRole('radiogroup', { name: 'Layout' }).getByRole('radio', { name: /^School/ }).click()
  await p.getByRole('button', { name: 'Done' }).click()
  check('setup keeps what was picked', await p.getByRole('button', { name: /School/ }).first().waitFor({ timeout: 8000 }).then(() => true, () => false) && await p.locator('dialog[open]').count() === 0)
  const task = p.getByPlaceholder(/Add a task/)
  await until(async () => (await task.count()) === 1); await p.waitForTimeout(400)
  await task.fill('Call home friday 6pm'); await task.press('Enter')
  check('a new task shows up', await p.getByText('Call home').first().waitFor({ timeout: 3000 }).then(() => true, () => false))
  // Closed as soon as it is on the disk, however slow this machine is.
  const kept = () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('pharos:state'); r.onsuccess = () => { const q = r.result.transaction('stores').objectStore('stores').get('data'); q.onsuccess = () => { r.result.close(); ok(JSON.stringify(q.result ?? '').includes('Call home')) } } }))
  check('a new task is saved right away', await until(kept, 5000))
  await p.reload(); await p.waitForSelector('.stage')
  check('it is still there after a restart', await p.getByText('Call home').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  await shot(p, 'fresh')
  // Questions are answered. Writing things down takes the command words off.
  const ask = async (q) => {
    // Whatever the last answer opened is closed first. It may take a moment to appear.
    await p.waitForTimeout(500)
    await until(async () => { if (!(await p.locator('dialog[open]').count())) return true; await p.keyboard.press('Escape'); return false })
    await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(q); await p.waitForTimeout(350)
  }
  const tasks = () => p.evaluate(() => [...document.querySelectorAll('.w-tasks li')].map((l) => l.innerText))
  const before = (await tasks()).length
  await ask('what is due'); const due = await p.locator('.palette .answer').first().innerText().catch(() => '')
  check('"what is due" is answered', /1 thing due/.test(due) && /Call home/.test(due), due.replace(/\n/g, ' ').slice(0, 80))
  await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); await ask('weather')
  check('"weather" is answered', await p.locator('.palette .answer').first().isVisible()); await p.keyboard.press('Enter'); await p.keyboard.press('Escape')
  await ask('read chapter 3'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  check('and none of that makes a task', (await tasks()).length === before)
  await ask('read chapter 2'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  check('a guess that is picked does', (await tasks()).some((t) => /^read chapter 2/i.test(t)))
  await ask('add task read chapter 3'); await p.keyboard.press('Enter'); await p.waitForTimeout(400)
  check('"add task read chapter 3" makes "read chapter 3"', (await tasks()).some((t) => /^read chapter 3/i.test(t)))
  await p.keyboard.press('Escape')
  check('no made-up numbers when nothing is connected', !(await p.locator('.stage').innerText()).includes('$'))
  await p.keyboard.press('Control+k')
  check('the command palette opens from the keyboard', await p.locator('.palette').waitFor({ timeout: 8000 }).then(() => true, () => false))
  await p.keyboard.press('Escape')
  await p.context().close()

}
/** What changes how something looks shows it where the option is. */
async function peeks() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  await fromMenu(d, 'Settings')
  const box = d.getByRole('dialog', { name: 'Settings' }); await box.waitFor({ timeout: 8000 })
  const row = (t) => box.locator('.row').filter({ has: d.locator('.row-text > b', { hasText: new RegExp(`^${t}\\s*$`) }) }), says = (t) => row(t).locator('.peek > small').innerText()
  const names = ['Buddy visits', 'Lighthouse keeper', 'Day overview', 'Free placement', 'Leave space between widgets', 'Text size', 'Battery saver', 'Background detail', 'Buddy detail', 'Performance', 'Movement', 'Draw everything in', 'Mini player', 'Deck buttons across']
  const none = []; for (const n of names) if (!await row(n).locator('.peek [role=img]').isVisible().catch(() => false)) none.push(n)
  check('every setting that changes how something looks has a picture', !none.length, none.join(', '))
  if (shots) for (const n of ['Lighthouse keeper', 'Performance', 'Mini player']) { await row(n).scrollIntoViewIfNeeded(); await shot(d, `peek-${n.split(' ')[0]}`) }
  const same = []
  for (const n of ['Buddy visits', 'Day overview', 'Free placement', 'Leave space between widgets', 'Mini player']) { const was = await says(n); await row(n).getByRole('switch').click(); if (!await until(async () => await says(n) !== was, 2000)) same.push(n) }
  const text = await says('Text size'); await row('Text size').locator('select').selectOption('larger'); if (await says('Text size') === text) same.push('Text size')
  await row('Text size').locator('select').selectOption('normal')
  await row('Draw everything in').getByRole('radio', { name: '2D' }).click(); if (!/pixel/.test(await says('Draw everything in'))) same.push('Draw everything in')
  await row('Mini player').scrollIntoViewIfNeeded(); await shot(d, 'peek-on')
  check('and it changes as the setting does', !same.length, same.join(', '))
  check('nothing in them moves with reduced motion', await box.evaluate((x) => x.getAnimations({ subtree: true }).filter((a) => /^peek-/.test(a.animationName ?? '')).length) === 0 && /still/.test(await says('Movement')))
  await d.keyboard.press('Escape'); await box.waitFor({ state: 'detached' })
  await fromMenu(d, 'Looks'); const looks = d.getByRole('dialog', { name: 'Looks' })
  await looks.getByRole('radio', { name: 'Background', exact: true }).click(); await looks.locator('.peek-dim').waitFor({ timeout: 5000 }); await shot(d, 'peek-background')
  const dim = () => looks.locator('.peek-dim').evaluate((x) => x.style.opacity), dimmed = await dim(); await looks.getByLabel('Dim the background').fill('0.6')
  check('the dimming shows next to its slider', dimmed !== '0.6' && await until(async () => await dim() === '0.6', 2000), `${dimmed} to ${await dim()}`); await looks.locator('.world-set').scrollIntoViewIfNeeded(); await shot(d, 'peek-world')
  await looks.getByRole('radio', { name: 'Buddy', exact: true }).first().click(); const big = looks.locator('.peek-buddy.alone'); const h = (await big.boundingBox()).height; await looks.getByLabel('Buddy size').fill('1.6'); await looks.locator('.peek-buddy.alone').scrollIntoViewIfNeeded(); await d.waitForTimeout(200)
  check('and so does the size of the buddy', (await big.boundingBox()).height > h * 1.2); await shot(d, 'peek-buddy')
  await looks.getByRole('radio', { name: 'Editor', exact: true }).click(); await looks.locator('.theme-peek .card').waitFor(); await shot(d, 'peek-editor')
  await d.context().close()
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, true)
  await fromMenu(m, 'Settings'); await m.locator('.settings .peek').first().waitFor(); await m.locator('.settings .peek').nth(3).scrollIntoViewIfNeeded(); await shot(m, 'peek-phone')
  check('they fit on a phone', await m.locator('.settings .tab-body').evaluate((x) => x.scrollWidth <= x.clientWidth + 1))
  const settings = m.locator('dialog.settings')
  await settings.getByRole('button', { name: 'Desktop', exact: true }).click()
  for (const name of ['Notifications', 'Clipboard', 'File watching', 'Window info']) {
    const control = settings.getByRole('switch', { name, exact: true })
    check(`${name} is explained and unavailable on the web`, await control.isDisabled() && await control.evaluate(e => !!e.closest('.row').querySelector('.row-text small')?.textContent))
  }
  await m.context().close()
}
/** An account with nothing in it, with these widgets put on its board. */
async function bare(names) {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await d.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  await d.getByRole('button', { name: 'Edit layout' }).click(); await d.getByRole('button', { name: 'Add a widget' }).click()
  for (const name of names) {
    const w = name === 'Shared task board' ? 'Custom board' : name
    await d.getByLabel('Find a widget').fill(w)
    await d.locator('.picker button').filter({ has: d.locator('b', { hasText: new RegExp(`^${w}$`) }) }).first().click({ timeout: 4000 })
    await d.waitForTimeout(150)
  }
  if (names.includes('Shared task board')) {
    await d.getByLabel('Find a widget').fill('Kanban')
    check('Kanban finds one Custom board and no old board', await d.locator('.picker button b').allTextContents().then(names => names.filter(n => n === 'Custom board').length === 1 && !names.includes('Kanban board')))
  }
  await d.keyboard.press('Escape'); await d.locator('dialog[open]').waitFor({ state: 'detached' })
  if (names.includes('Shared task board')) {
    await last(d, 'ownboard').getByRole('button', { name: /^Options for/ }).click()
    await d.getByRole('menuitem', { name: 'Change this widget' }).click()
    const box = d.getByRole('dialog', { name: 'Custom board' })
    await box.getByLabel('Cards', { exact: true }).selectOption('shared')
    await box.getByRole('button', { name: 'Done' }).click()
  }
  await d.getByRole('button', { name: 'Done', exact: true }).click()
  return d
}
/** The words of an empty widget are there, whole, and inside its card. */
async function tells(d, name, cards) {
  for (const c of Object.values(cards)) await c.locator('.empty').waitFor({ timeout: 8000 })
  await Object.values(cards).at(-1).evaluate((x) => x.scrollIntoView({ block: 'end' })); await d.waitForTimeout(400); await shot(d, name)
  const cut = []; for (const [n, c] of Object.entries(cards)) { const [a, b] = [await c.boundingBox(), await c.locator('.empty').boundingBox()]; const more = await c.locator('.empty').evaluate((x) => x.scrollHeight - x.clientHeight); if (b.y + b.height > a.y + a.height + 1 || b.y < a.y || more > 1) cut.push(n) }
  check(`${Object.keys(cards).join(', ')} say what they do while empty`, !cut.length, cut.join(', '))
}
const last = (d, w) => d.locator(`.board .card.w-${w}`).last()
/** Small widgets with one line to type in, and what they turn into after the first step. */
async function empties2() {
  const d = await bare(['Reminders', 'Timers', 'World clock', 'Your day', 'Signals'])
  const [rem, tim, zone, day, sig] = ['reminders', 'timers', 'worldclock', 'today', 'signals'].map((w) => last(d, w))
  await tells(d, 'empties2', { Reminders: rem, Timers: tim, 'World clock': zone, Today: day, Signals: sig })
  await rem.getByRole('button', { name: /^Try/ }).click(); await d.keyboard.press('Enter')
  check('the example becomes a first reminder', await until(async () => await rem.locator('li').count() === 1 && !await rem.locator('.empty').count(), 3000))
  await tim.getByRole('button', { name: 'Start a 5 minute timer' }).click(); await zone.getByRole('button', { name: 'Tokyo' }).click()
  check('a timer and a city take the place of the words', await until(async () => !await tim.locator('.empty').count() && !await zone.locator('.empty').count(), 3000))
  await d.context().close()
}
/** The boards that sort tasks. */
async function empties3() {
  const d = await bare(['Shared task board', 'Priority matrix', 'Weekly planner'])
  const [kan, mat, week] = ['ownboard', 'eisenhower', 'weekplan'].map((w) => last(d, w))
  await tells(d, 'empties3', { 'Shared task board': kan, 'Priority matrix': mat, 'Weekly planner': week })
  await kan.getByRole('button', { name: 'Add a task' }).click(); await d.keyboard.type('Essay'); await d.keyboard.press('Enter')
  check('the first task goes in the first column', await until(async () => await kan.locator('.kan-col').first().locator('.l-card').count() === 1, 3000))
  check('and brings the other boards out', await until(async () => await mat.locator('.l-card').count() === 1 && await week.locator('.l-card').count() === 1 && !await mat.locator('.empty').count(), 3000))
  await shot(d, 'empties3-after'); await d.context().close()
}
/** Paper to write on: the words are there until the first letter. */
async function empties4() {
  const d = await bare(['Journal', 'Scratchpad', 'Sticky note'])
  const [jour, pad, note] = ['journal', 'scratchpad', 'sticky'].map((w) => last(d, w))
  await tells(d, 'empties4', { Journal: jour, Scratchpad: pad, 'Sticky note': note })
  for (const c of [jour, pad, note]) { await c.locator('.empty').click({ force: true }); await d.keyboard.type('H') }
  check('a click on the words writes, and the first letter clears them', await until(async () => { for (const c of [jour, pad, note]) if (await c.locator('textarea').inputValue() !== 'H' || await c.locator('.empty').isVisible().catch(() => false)) return false; return true }, 3000))
  await d.context().close()
}
/** Widgets about you, which fill up day by day. */
async function empties5() {
  const d = await bare(['Mood tracker', 'Sleep schedule', 'Water and meals', 'Focus garden'])
  const [mood, bed, eat, grow] = ['mood', 'sleep', 'meals', 'garden'].map((w) => last(d, w))
  await tells(d, 'empties5', { 'Mood tracker': mood, 'Sleep schedule': bed, 'Water and meals': eat })
  await grow.evaluate((x) => x.scrollIntoView({ block: 'end' })); await d.waitForTimeout(300); await shot(d, 'empties5-garden')
  check('the garden says how a plant gets there', /finish grows a plant/.test(await grow.innerText()) && await grow.locator('.gard-foot').evaluate((x) => x.scrollHeight <= x.clientHeight + 1 && x.offsetHeight < x.parentElement.offsetHeight / 2))
  await mood.getByRole('radio', { name: 'Good' }).click(); await eat.getByRole('button', { name: 'Plan a meal' }).click(); await d.keyboard.type('Oats'); await d.keyboard.press('Enter')
  check('a mood brings out the month, and a meal the week', await until(async () => await mood.locator('.mood-grid').isVisible() && !await mood.locator('.empty').count() && /Oats/.test(await eat.innerText()), 3000))
  await bed.getByRole('button', { name: 'Add last night' }).click(); await d.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()
  check('and a night brings out the chart', await until(() => bed.locator('.slp-week').isVisible(), 3000)); await d.context().close()
}
/** The board with columns and cards of its own. */
const pocketApp = () => open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce' })
/** A finger that stays where it is for a moment. */
const holder = (m, cdp) => async (l) => {
  await l.evaluate((x) => x.scrollIntoView({ block: 'center' }))
  // On a busy machine the page is still settling, and the finger would land next to it.
  let r, was, same = 0; for (let i = 0; i < 40 && same < 3; i++) { await m.waitForTimeout(100); r = await l.boundingBox(); const now = JSON.stringify(r); same = now === was ? same + 1 : 0; was = now }
  const at = [{ x: r.x + r.width / 2, y: r.y + r.height / 2 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at }); await m.waitForTimeout(700); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await m.waitForTimeout(150) }
/** Holding a row inside a widget. */
async function rows() {
  const m = await bare(['Shared task board', 'Checklist', 'Quick links', 'Timers']); m.setDefaultTimeout(9000)
  const cdp = await m.context().newCDPSession(m), hold = holder(m, cdp), menu = m.getByRole('menu'), pick = async (n) => { await menu.getByRole('menuitem', { name: n, exact: true }).click(); await menu.waitFor({ state: 'detached' }) }
  const tasks = m.locator('.board .card.w-tasks').first(), kan = last(m, 'ownboard'), list = last(m, 'checklist'), links = last(m, 'quicklinks'), time = last(m, 'timers')
  await kan.getByRole('button', { name: 'Add a task' }).click(); await m.keyboard.type('Essay'); await m.keyboard.press('Enter')
  await list.getByRole('textbox').fill('Socks'); await m.keyboard.press('Enter'); await links.getByRole('textbox').fill('Harbor example.com'); await m.keyboard.press('Enter'); await time.getByRole('textbox').fill('tea 4 min'); await m.keyboard.press('Enter')
  await m.setViewportSize({ width: 390, height: 844 }); await m.waitForTimeout(700)
  const task = tasks.locator('li', { hasText: 'Essay' })
  await hold(task.locator('.task-text')); await menu.waitFor(); await shot(m, 'rows-task')
  check('holding a task in a widget gives its own menu, and only that', await menu.count() === 1 && await menu.getAttribute('aria-label') === 'Options for Essay')
  check('letting go does not press the row', await task.locator('input').count() === 0)
  const b = await menu.boundingBox(); check('it comes up from below', b.y > 300 && b.y + b.height <= 844 && b.x >= 0 && b.x + b.width <= 390)
  await pick('Do it tomorrow'); check('and does what it says', await until(async () => /tomorrow/i.test(await task.innerText()), 3000))
  await hold(task.locator('.task-text')); await pick('Change it'); check('a task can be changed from there', await tasks.locator('li input').waitFor().then(() => true, () => false)); await m.keyboard.press('Escape'); await task.waitFor()
  await hold(kan.locator('.l-card b')); await shot(m, 'rows-card'); await pick('Move to Doing'); check('a card moves without being dragged', await until(async () => await kan.locator('.kan-col').nth(1).locator('.l-card').count() === 1, 3000))
  const sock = list.locator('li', { hasText: 'Socks' }); await hold(sock.locator('.task-text')); await pick('Done'); check('a line of a list is ticked', await until(async () => await sock.getByRole('checkbox').getAttribute('aria-checked') === 'true', 3000))
  const link = links.locator('li a'), before = m.context().pages().length; await hold(link); check('a link gives its menu and is not opened', await menu.getByRole('menuitem', { name: 'Copy the link' }).isVisible() && m.context().pages().length === before)
  await pick('Remove'); await m.getByRole('button', { name: 'Undo' }).last().click(); check('removing can be undone', await link.waitFor().then(() => true, () => false))
  await hold(time.locator('.timer-words')); await pick('Pause'); check('a timer is paused', await time.getByRole('button', { name: 'Start tea' }).waitFor().then(() => true, () => false))
  await m.setViewportSize({ width: 1360, height: 900 }); await m.waitForTimeout(500); await m.mouse.move(5, 5)
  await task.scrollIntoViewIfNeeded(); await m.waitForTimeout(400); await task.locator('.task-text').click({ button: 'right' }); await menu.waitFor().catch(() => {}); await shot(m, 'rows-mouse'); check('the other mouse button gives the same menu', await menu.count() === 1 && await menu.getAttribute('aria-label') === 'Options for Essay'); await m.keyboard.press('Escape')
  await menu.waitFor({ state: 'detached' }); await tasks.click({ button: 'right', position: { x: 6, y: 60 } }); await menu.waitFor(); check('the widget around it keeps its own', /Tasks/.test(await menu.getAttribute('aria-label'))); await m.keyboard.press('Escape')
  await m.context().close()
}
/** The deck on a phone that is held in one hand. */
async function onedeck() {
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce' }, true); m.setDefaultTimeout(9000)
  const bar = m.getByRole('navigation', { name: 'Main' }), top = async (l) => (await l.boundingBox()).y, bell = m.locator('.deck-mode .bell'), edit = m.locator('.deck-bar .link').last(), key = m.locator('.deck-mode .key').last()
  const side = async (n) => { await bar.getByRole('button', { name: 'More' }).tap(); const more = m.getByRole('dialog', { name: 'More' }); await more.getByRole('radio', { name: n }).or(more.getByRole('button', { name: n, exact: true })).first().tap(); await more.getByRole('button', { name: 'Close' }).tap(); await more.waitFor({ state: 'detached' }) }
  await bar.getByRole('button', { name: 'Deck' }).tap(); await key.waitFor(); await m.waitForTimeout(500)
  check('the deck is as it was without one hand', await top(edit) < await top(key) && await top(bell) < 150)
  await side('Right'); await m.waitForTimeout(500); await shot(m, 'onedeck-right')
  const low = await bar.boundingBox(), right = await edit.boundingBox()
  const k = await key.boundingBox(); check('with one hand the keys lie right above what is under them', right.y > k.y + k.height && right.y - k.y - k.height < 40)
  check('and the buddy keeps off all of it', await until(() => m.evaluate(() => { const b = document.querySelector('.buddy'), r = b.getBoundingClientRect(); return !b.hasAttribute('data-away') && r.width > 0 && ![...document.querySelectorAll('.deck-mode button')].some((x) => { const q = x.getBoundingClientRect(); return q.left < r.right - r.width * 0.25 && q.right > r.left + r.width * 0.25 && q.top < r.bottom - 6 && q.bottom > r.top + r.height * 0.3 }) }), 6000)); check('and Edit and the bell are by the thumb', right.y > 480 && right.y + right.height <= low.y && await top(bell) > 480 && right.x > 195)
  check('all of it is big enough', !(await m.locator('.deck-mode button').evaluateAll((l) => l.filter((b) => b.offsetHeight < 44 || b.offsetWidth < 44).map((b) => b.getAttribute('aria-label') || b.textContent))).length)
  await edit.tap(); await m.waitForTimeout(300); await shot(m, 'onedeck-edit'); check('editing still fits', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await m.locator('.deck-bar .link', { hasText: 'Done' }).tap()
  await side('Left'); await m.waitForTimeout(500); await shot(m, 'onedeck-left'); check('held in the left hand it is on that side', (await edit.boundingBox()).x < 195 && (await bell.boundingBox()).x < 195)
  await m.context().close()
}
/** The simple home, holding things, and one hand, on a new phone. */
async function thumb() {
  const m = await pocketApp(); m.setDefaultTimeout(9000)
  await m.getByRole('button', { name: /^(Skip|Close)/ }).first().tap()
  const home = m.getByRole('region', { name: 'Phone home' }), bar = m.getByRole('navigation', { name: 'Main' }), menu = m.getByRole('menu'), cdp = await m.context().newCDPSession(m)
  const hold = holder(m, cdp)
  const fits = () => m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  check('a new phone starts with the simple home', await home.waitFor().then(() => true, () => false) && await m.locator('.board').count() === 0 && await fits()); await m.waitForTimeout(600); await shot(m, 'thumb-empty')
  for (const t of ['Bring the umbrella', 'Call the harbor office']) { await bar.getByRole('button', { name: 'Add something' }).tap(); const box = m.locator('dialog.pocket'); await box.getByRole('textbox', { name: 'Task', exact: true }).fill(t); await box.getByRole('button', { name: 'Add', exact: true }).tap(); await box.waitFor({ state: 'detached' }) }
  const row = (t) => home.locator('.simple-todo > li', { hasText: t })
  await row('umbrella').waitFor(); await shot(m, 'thumb-home')
  check('everything on it is big enough for a thumb', !(await home.locator('button').evaluateAll((l) => l.filter((b) => b.offsetHeight < 44 || b.offsetWidth < 44).map((b) => b.textContent))).length)
  await hold(row('umbrella').locator('b')); await menu.waitFor(); await shot(m, 'thumb-hold')
  const r = await menu.boundingBox(); check('holding a task opens its menu under the thumb', r.y > 420 && r.y + r.height <= 844 && r.x >= 0 && r.x + r.width <= 390)
  await menu.getByRole('menuitem', { name: 'Do it tomorrow' }).tap(); check('and it can wait until tomorrow', await until(async () => !(await row('umbrella').count()), 3000))
  await row('harbor').getByRole('button').tap(); check('a tick takes one off the list', await until(async () => !(await row('harbor').count()), 3000))
  await hold(bar.getByRole('button', { name: 'Home' })); check('holding Home lists the pages', await menu.getByRole('menuitem').count() > 1); await m.keyboard.press('Escape')
  await home.getByRole('navigation', { name: 'Your widget pages' }).getByRole('button').first().tap()
  check('the widgets are one press away, as they were', await m.locator('.board [data-item]').first().waitFor().then(() => true, () => false))
  const tab = m.locator('.pages > button:not(.icon-btn)').first(); check('page names are at the top at first', (await tab.boundingBox()).y < 200)
  await hold(tab); check('holding a page name gives its menu', await menu.getByRole('menuitem', { name: 'Rename page' }).isVisible()); await shot(m, 'thumb-page'); await m.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' })
  await hold(m.locator('.board .w-weather').first()); check('and so does holding a widget', await m.getByRole('menu', { name: 'Options for Weather' }).isVisible()); await m.keyboard.press('Escape'); await menu.waitFor({ state: 'detached' })
  await bar.getByRole('button', { name: 'More' }).tap(); const more = m.getByRole('dialog', { name: 'More' }); await more.waitFor()
  await more.getByRole('radio', { name: 'Right' }).or(more.getByRole('button', { name: 'Right', exact: true })).first().tap(); await m.waitForTimeout(300); await shot(m, 'thumb-more')
  check('with one hand the cross is by the thumb', (await more.getByRole('button', { name: 'Close' }).boundingBox()).y > 700); await more.getByRole('button', { name: 'Close' }).tap(); await more.waitFor({ state: 'detached' })
  check('and so are the page names', (await tab.boundingBox()).y > 700 && await m.locator('.pages').count() === 1 && await fits()); await m.waitForTimeout(500); await shot(m, 'thumb-hand')
  await bar.getByRole('button', { name: 'Add something' }).tap(); const add = m.getByRole('dialog', { name: 'Add' }); await add.waitFor(); await m.waitForTimeout(300)
  const h = await add.locator('.sheet-grab').boundingBox(), y = h.y + h.height / 2, go = (type, by) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 120, y: y + by }] })
  await go('touchStart', 0); for (let i = 1; i <= 8; i++) { await go('touchMove', i * 20); await m.waitForTimeout(16) } await m.waitForTimeout(250); await go('touchEnd'); check('a sheet pulled down goes', await add.waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false))
  await bar.getByRole('button', { name: 'Home' }).tap(); await home.waitFor(); await m.waitForTimeout(500); await m.reload(); check('it is all kept', await home.waitFor().then(() => true, () => false) && await m.evaluate(() => document.documentElement.dataset.hand === 'right'))
  await m.setViewportSize({ width: 1360, height: 900 }); check('a wide screen has its widgets', await m.locator('.board [data-item]').first().waitFor().then(() => true, () => false) && await home.count() === 0)
  await m.context().close()
}
/** The assistant with the connection gone, after the app was opened anew without one. */
async function thumb2() {
  const m = await pocketApp(); m.setDefaultTimeout(9000)
  await m.getByRole('button', { name: /^(Skip|Close)/ }).first().tap()
  await m.evaluate(() => navigator.serviceWorker.ready); const kept = () => m.evaluate(async () => { let n = 0; for (const k of await caches.keys()) n += (await (await caches.open(k)).keys()).length; return n })
  let was = -1; check('the app keeps itself on the phone', await until(async () => { const n = await kept(); const same = n > 40 && n === was; was = n; if (!same) await m.waitForTimeout(1500); return same }, 25_000), `${was} files`)
  await m.context().setOffline(true); await m.reload()
  await m.getByRole('button', { name: /^Ask .*, or say what to do/ }).tap(); const box = m.locator('dialog.ask-sheet'); await box.waitFor()
  const ask = async (q) => { const n = await box.locator('.ask-turn').count(); await box.getByRole('textbox').fill(q); await box.getByRole('button', { name: 'Send' }).tap(); const a = box.locator('.ask-turn').nth(n).locator('.mate-reply'); await a.waitFor(); return a }
  const says = async (q, what) => { const t = await (await ask(q)).innerText(); return what.test(t) ? '' : `${q}: ${t}` }
  check('it says that there is no connection', await box.getByText('No connection right now').isVisible())
  const save = await ask('remind me to buy rope tomorrow at 5pm'); await save.getByRole('button', { name: 'Yes, save it' }).tap(); check('it writes something down after a yes', await box.getByText('Written down.').waitFor().then(() => true, () => false))
  const wrong = [await says('find rope', /rope/), await says('what is 12 * 7', /84/), await says('what is due today', /./), await says('find a unicorn', /Nothing with/), await says('blorp the zin', /did not get that/)].filter(Boolean)
  check('it finds, adds up and answers without a connection', !wrong.length, wrong.join(' | ')); await m.waitForTimeout(300); await shot(m, 'thumb-ask')
  check('and fits on the screen', await box.evaluate((x) => x.scrollWidth <= x.clientWidth && x.getBoundingClientRect().bottom <= innerHeight + 1))
  await m.context().close()
}
/** Picking who brings which alert. The buddies come from the list, whoever is on it. */
async function brings() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await d.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  const set = d.getByRole('dialog', { name: 'Settings' }), who = d.locator('.buddy'), pick = (n) => set.getByRole('combobox', { name: `Who brings ${n}`, exact: true })
  const to = async () => { await d.keyboard.press(','); await set.waitFor(); await set.getByRole('tab', { name: 'Alerts' }).or(set.getByRole('button', { name: 'Alerts', exact: true })).first().click(); await pick('builds').waitFor() }
  const attempt = async (n, words) => { await set.getByRole('button', { name: `Try ${n}`, exact: true }).click(); const card = who.locator('.brought', { hasText: words }); await card.waitFor({ timeout: 8000 }); return card }
  await who.waitFor({ timeout: 20_000 }); const main = await who.getAttribute('data-carrier')
  await to()
  const ids = await pick('builds').locator('option').evaluateAll((o) => o.map((x) => x.value).filter(Boolean)), [a, b] = ids.filter((x) => x !== main)
  check('every buddy can be picked', ids.length >= 16 && ids.includes(main) && new Set(ids).size === ids.length, `${ids.length}`)
  await pick('builds').selectOption(a); await pick('everything else').selectOption(b)
  check('the rest say who the default is now', await until(async () => (await pick('mail').locator('option').first().innerText()).startsWith('Default ('), 3000) && await pick('mail').inputValue() === '')
  await set.locator('.who-brings').scrollIntoViewIfNeeded(); await d.waitForTimeout(400); await shot(d, 'brings')
  await d.setViewportSize({ width: 390, height: 844 }); await d.waitForTimeout(400); await set.locator('.who-brings').evaluate((x) => x.scrollIntoView()); check('it fits on a phone', await set.locator('.who-brings').evaluate((x) => x.scrollWidth <= x.clientWidth + 1)); await shot(d, 'brings-phone'); await d.setViewportSize({ width: 1360, height: 900 })
  const build = await attempt('builds', 'Build failed on main')
  check('a build comes with the buddy picked for builds', await until(async () => await who.getAttribute('data-carrier') === a, 3000), `${await who.getAttribute('data-carrier')} for ${a}`)
  check('in words of its own', (await build.locator('q').innerText()).length > 5); await d.waitForTimeout(500); await shot(d, 'brings-build')
  await build.getByRole('button', { name: 'Dismiss' }).click()
  check('the main one is back afterwards', await until(async () => await who.getAttribute('data-carrier') === main, 6000))
  await to(); const mail = await attempt('mail', 'A letter from the harbor')
  check('anything else comes with the default', await until(async () => await who.getAttribute('data-carrier') === b, 3000)); await mail.getByRole('button', { name: 'Dismiss' }).click()
  await d.waitForTimeout(500); await d.reload(); await who.waitFor({ timeout: 20_000 }); await to(); check('and it is kept', await pick('builds').inputValue() === a && await pick('everything else').inputValue() === b)
  await d.context().close()
}
async function ownboard() {
  const d = await bare(['Custom board'])
  const b = last(d, 'ownboard'), col = (n) => b.locator('.kan-col').nth(n), holds = (n, t) => until(async () => (await col(n).locator('.l-open b').allInnerTexts()).join() === t, 3000)
  await tells(d, 'ownboard-empty', { 'Custom board': b })
  await b.getByRole('button', { name: 'Add a card' }).click(); for (const t of ['Logo', 'Texts', 'Photos']) { await d.keyboard.type(t); await d.keyboard.press('Enter') }
  check('cards go in the first column', await holds(0, 'Logo,Texts,Photos'))
  await col(0).getByRole('button', { name: 'Add to To do' }).click()
  await b.getByRole('button', { name: 'Change Doing' }).click(); await d.locator('dialog[open]').getByLabel('Name').fill('This week'); await d.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()
  check('a column takes the name it is given', await until(async () => await col(1).locator('h3').innerText() === 'This week', 3000))
  await b.evaluate((x) => x.scrollIntoView({ block: 'center' })); await d.waitForTimeout(300)
  const mid = async (l) => { const x = await l.boundingBox(); return [x.x + x.width / 2, x.y + x.height / 2] }
  const carry = async (from, to, name) => { const [a, z] = [await mid(from), await mid(to)]; await d.mouse.move(...a); await d.mouse.down(); await d.mouse.move(a[0] + 12, a[1] + 6, { steps: 3 }); await d.mouse.move(...z, { steps: 8 }); if (name) { await d.waitForTimeout(200); check('the column shows where a card lands', /This week/.test(await b.locator('.landing').innerText().catch(() => ''))); await shot(d, name) } await d.mouse.up(); /* The click that comes with letting go is ignored for 60 ms. */ await d.waitForTimeout(120) }
  await carry(b.locator('.l-card', { hasText: 'Logo' }), col(1), 'ownboard-carry'); check('and it lands there', await holds(1, 'Logo') && await holds(0, 'Texts,Photos'))
  await d.getByRole('button', { name: 'Undo' }).last().click(); check('and can be put back in its old place', await holds(0, 'Logo,Texts,Photos'))
  await carry(b.locator('.l-card', { hasText: 'Photos' }), b.locator('.l-card', { hasText: 'Logo' })); check('a card can go above another', await holds(0, 'Photos,Logo,Texts'))
  await b.locator('[data-grip]').first().focus(); await d.keyboard.press('ArrowRight'); check('the arrow keys move one too', await holds(1, 'Photos'))
  await b.getByRole('button', { name: 'Texts', exact: true }).click(); await d.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click(); check('a card can be deleted', await holds(0, 'Logo'))
  await d.getByRole('button', { name: 'Undo' }).last().click(); check('and brought back', await holds(0, 'Logo,Texts'))
  await col(1).getByRole('button', { name: 'Change This week' }).click(); await d.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click(); check('cards of a deleted column are not lost', await holds(0, 'Logo,Texts,Photos') && await b.locator('.kan-col').count() === 2)
  await d.getByRole('button', { name: 'Undo' }).last().click(); check('and go back with it', await holds(1, 'Photos'))
  const hand = (type) => b.evaluate((x, type) => { const t = new DataTransfer(); t.setData('text/plain', '- One\n- Two'); x.querySelector('.kan-board').dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: t })) }, type)
  await hand('dragover'); check('text in the hand shows where it lands', await b.locator('> .landing').waitFor({ timeout: 3000 }).then(() => true, () => false)); await hand('drop'); check('and each line becomes a card', await holds(0, 'Logo,Texts,One,Two'))
  await d.waitForTimeout(700); await d.reload(); check('all of it is still there after a reload', await holds(0, 'Logo,Texts,One,Two') && await holds(1, 'Photos'))
  await d.setViewportSize({ width: 390, height: 844 }); await d.waitForTimeout(500); await b.evaluate((x) => x.scrollIntoView({ block: 'center' })); await d.waitForTimeout(300); await shot(d, 'ownboard-phone')
  check('it fits on a phone', await d.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await b.getByRole('button', { name: 'Logo', exact: true }).click(); await d.locator('dialog[open]').getByLabel('Column').selectOption({ label: 'Done' }); await d.locator('dialog[open]').getByRole('button', { name: 'Save' }).click(); check('where the form moves a card', await holds(2, 'Logo'))
  await d.context().close()
}
/** The same board, filled from the tasks. */
async function owntasks() {
  const d = await bare(['Custom board', 'Shared task board'])
  const b = d.locator('.board .card.w-ownboard').first(), kan = last(d, 'ownboard'), tasks = d.locator('.board .card.w-tasks').first()
  await kan.getByRole('button', { name: 'Add a task' }).click(); await d.keyboard.type('Essay'); await d.keyboard.press('Enter')
  await b.getByRole('button', { name: 'Use my tasks' }).click(); const card = b.locator('.l-card', { hasText: 'Essay' })
  check('the board takes in the tasks', await card.waitFor({ timeout: 3000 }).then(() => true, () => false))
  await card.locator('[data-grip]').focus(); await d.keyboard.press('ArrowRight'); check('a card moved with the keys keeps the focus', await until(() => b.locator('.kan-col').nth(1).locator('[data-grip]:focus').count(), 3000)); await d.keyboard.press('ArrowRight')
  check('the last column ticks it off in Tasks', await until(async () => await tasks.getByRole('checkbox', { name: 'Essay' }).getAttribute('aria-checked') === 'true', 3000))
  await d.getByRole('button', { name: 'Undo' }).last().click(); check('and undo unticks it', await until(async () => await tasks.getByRole('checkbox', { name: 'Essay' }).getAttribute('aria-checked') === 'false' && await b.locator('.kan-col').nth(1).locator('.l-card').count() === 1, 3000))
  check('the other board keeps its own places', await kan.locator('.kan-col').first().locator('.l-card').count() === 1)
  await card.locator('.l-open').click(); await d.locator('dialog[open]').getByRole('button', { name: 'Delete' }).click(); check('deleting it there deletes the task', await until(async () => !await tasks.getByRole('checkbox', { name: 'Essay' }).count(), 3000))
  await d.getByRole('button', { name: 'Undo' }).last().click(); check('and undo brings it back', await card.waitFor({ timeout: 3000 }).then(() => true, () => false)); await d.context().close()
}
/** Three widgets that take no drops, on an account with nothing in it. */
async function empties() {
  const d = await bare(['Checklist', 'Time tracker', 'Focus streak'])
  const [list, track, streak] = ['checklist', 'timetracker', 'streak'].map((w) => d.locator(`.board .card.w-${w}`).last())
  for (const c of [list, track, streak]) await c.locator('.empty').waitFor({ timeout: 8000 })
  await streak.evaluate((x) => x.scrollIntoView({ block: 'center' })); await d.waitForTimeout(400); await shot(d, 'empties')
  const cut = []; for (const [n, c] of [['Checklist', list], ['Time tracker', track], ['Focus streak', streak]]) { const [a, b] = [await c.boundingBox(), await c.locator('.empty .btn').boundingBox()]; if (b.y + b.height > a.y + a.height) cut.push(n) }
  check('three empty widgets say what they do, and the first step is in view', !cut.length, cut.join(', '))
  await list.getByRole('button', { name: 'Add the first thing' }).click(); await d.keyboard.type('Charger'); await d.keyboard.press('Enter')
  check('the first step of a checklist leads to a first entry', await until(async () => await list.locator('li').count() === 1 && !await list.locator('.empty').count(), 3000))
  await track.getByLabel('What are you working on?').fill('Essay'); await track.getByRole('button', { name: 'Start the clock' }).click()
  check('the time tracker makes way once the clock runs', await until(async () => !await track.locator('.empty').count() && /Essay/.test(await track.innerText()), 3000))
  await streak.getByRole('button', { name: /^Focus for/ }).click(); check('and the streak starts a focus session', await until(async () => /One is running/.test(await streak.innerText()), 3000))
  await d.context().close()
}
/** A button on the deck shows where it lands, and an empty deck says what it is for. */
async function landing3() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  await d.evaluate(() => [...document.querySelectorAll('.top button')].find((x) => x.textContent.trim() === 'Build').click())
  const deck = d.locator('.board .deck').first(); await deck.waitFor(); await deck.scrollIntoViewIfNeeded(); await deck.getByRole('button', { name: 'Edit', exact: true }).click(); await d.waitForTimeout(300)
  const names = () => deck.locator('.key-wrap .key-label').allInnerTexts(), keys = deck.locator('.key-wrap'), was = await names()
  // A real drag, with the mouse.
  const [a, b] = [await keys.nth(0).boundingBox(), await keys.nth(2).boundingBox()], mid = (r) => [r.x + r.width / 2, r.y + r.height / 3]
  await d.mouse.move(...mid(a)); await d.mouse.down(); await d.mouse.move(...mid(b), { steps: 8 }); await d.mouse.move(mid(b)[0] + 2, mid(b)[1])
  const sign = deck.locator('.landing'); const seen = await until(async () => await sign.count() === 1, 2000), at = seen ? await sign.boundingBox() : null; await shot(d, 'landing-deck')
  check('a button held over another place shows that it lands there', seen && /move it here/.test(await sign.innerText()) && Math.abs(at.x - b.x) < 4 && at.width > b.width - 8)
  await d.mouse.up(); const want = [was[1], was[2], was[0], ...was.slice(3)].join()
  check('and it does', await until(async () => (await names()).join() === want, 3000) && !await sign.count(), (await names()).slice(0, 3).join(', '))
  await d.getByRole('button', { name: 'Undo', exact: true }).last().click(); check('and it can be put back', await until(async () => (await names()).join() === was.join(), 3000))
  const home = deck.locator('.deck-bar .tab').first(); await deck.getByRole('button', { name: 'Add a deck page' }).click(); await d.waitForTimeout(500); await deck.evaluate((x) => x.scrollIntoView({ block: 'center' }))
  check('an empty deck page says what goes there', await deck.locator('.empty b').innerText().then((x) => /your own buttons go here/i.test(x), () => false)); await shot(d, 'landing-deck-empty')
  await home.click(); await deck.getByRole('button', { name: /^Delete / }).click(); await d.locator('dialog[open]').getByRole('button', { name: 'Delete', exact: true }).click()
  await deck.getByRole('button', { name: 'Add a few ready-made buttons' }).click(); check('and the ready-made buttons are one press away', await until(async () => await keys.count() > 3, 3000) && !await deck.locator('.empty').count())
  await d.context().close()
}
/** Photos, Quick links and Shelf do the same as Tasks and Notes. */
async function landing2() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  await d.evaluate(() => [...document.querySelectorAll('.top button')].find((x) => x.textContent.trim() === 'Build').click())
  await d.getByRole('button', { name: 'Edit layout' }).click(); await d.getByRole('button', { name: 'Add a widget' }).click()
  for (const w of ['Photo', 'Quick links', 'Shelf']) { await d.getByLabel('Find a widget').fill(w); await d.locator('.picker button').first().click({ timeout: 4000 }); await d.waitForTimeout(150) }
  await d.keyboard.press('Escape'); await d.locator('dialog[open]').waitFor({ state: 'detached' }); await d.getByRole('button', { name: 'Done', exact: true }).click()
  const hand = (what) => d.evaluateHandle(async (w) => {
    const t = new DataTransfer(); for (const [k, v] of Object.entries(w.data ?? {})) t.setData(k, v)
    if (w.picture) { const c = new OffscreenCanvas(40, 30); c.getContext('2d').fillRect(0, 0, 40, 30); t.items.add(new File([await c.convertToBlob({ type: 'image/png' })], w.picture, { type: 'image/png' })) }
    if (w.file) t.items.add(new File(['x'], w.file, { type: 'application/pdf' })); return t
  }, what)
  const picture = await hand({ picture: 'Harbor.png' }), link = await hand({ data: { 'text/uri-list': 'https://tides.example.com/', 'text/plain': 'https://tides.example.com/' } }), text = await hand({ data: { 'text/plain': 'Gate code' } }), pdf = await hand({ file: 'a.pdf' })
  for (const [name, inside, title, good, says, bad, got] of [
    ['Photos', '.photos', 'Your pictures, up here', picture, /add it to the frame/, text, '.photos > img'],
    ['Quick links', '.qlinks', 'Pages you open a lot', link, /add a link/, pdf, '.qlinks li[data-row]'],
    ['Shelf', '.clips', 'What do you want at hand?', text, /keep it here/, pdf, '.clips li'],
  ]) {
    const card = d.locator('.board .card').filter({ has: d.locator(inside) }).last(); await card.waitFor(); await card.scrollIntoViewIfNeeded(); const sign = card.locator('.landing')
    // A widget may start with something in it in the demo.
    for (let i = 0; i < 20 && inside === '.clips' && await card.locator('li').count(); i++) { const had = await card.locator('li').count(); await card.getByRole('button', { name: /^Delete / }).first().click(); await until(async () => await card.locator('li').count() < had, 3000) }
    check(`${name}: empty, it says what it is for`, await card.locator('.empty b').innerText().then((x) => x.toLowerCase() === title.toLowerCase(), () => false)); await shot(d, `landing-${inside.slice(1)}-empty`)
    await card.dispatchEvent('dragover', { dataTransfer: good }); const [a, b] = [await card.boundingBox(), await sign.boundingBox()]
    check(`${name}: the whole card lights up and says what a drop does`, says.test(await sign.innerText()) && b.width > a.width - 8 && b.height > a.height - 8); await shot(d, `landing-${inside.slice(1)}`)
    await card.dispatchEvent('dragover', { dataTransfer: bad }); check(`${name}: what cannot land is refused in words`, await until(async () => await sign.getAttribute('data-no') !== null && /can go/.test(await sign.innerText()), 2000), await sign.innerText())
    await card.dispatchEvent('drop', { dataTransfer: bad }); const none = await card.locator(got).count() === 0 && !await sign.count()
    await card.dispatchEvent('dragover', { dataTransfer: good }); await card.dispatchEvent('drop', { dataTransfer: good })
    check(`${name}: a drop lands, and only the right one`, none && await until(async () => await card.locator(got).count() === 1, 5000))
    const undo = d.getByRole('button', { name: 'Undo', exact: true }).last(); await undo.waitFor(); await undo.click(); check(`${name}: and it can be undone`, await until(async () => await card.locator(got).count() === 0, 3000))
  }
  await d.context().close()
}
/** Tasks and Notes take what is dragged onto them, and say what they are for while they are empty. */
async function landing() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  const hand = (what) => d.evaluateHandle((w) => { const t = new DataTransfer(); if (w.text) t.setData('text/plain', w.text); for (const f of w.files ?? []) t.items.add(new File([f.body], f.name, { type: f.type })); return t }, what)
  const over = async (card, dataTransfer) => { await card.dispatchEvent('dragover', { dataTransfer }); return card.locator('.landing') }
  const tasks = d.locator('.board .card.w-tasks').first(); await tasks.waitFor()
  let t = await hand({ text: '- Buy oars\n- Paint the hull friday 6pm' }), sign = await over(tasks, t)
  const fits = async (c) => { const [a, b] = [await c.boundingBox(), await c.locator('.landing').boundingBox()]; return !!b && b.width > a.width - 8 && b.height > a.height - 8 }
  check('the whole task card shows that text can land on it', await sign.isVisible() && /each line/.test(await sign.innerText()) && await fits(tasks)); await shot(d, 'landing-tasks')
  await tasks.dispatchEvent('dragleave', { dataTransfer: t }); check('and stops when it leaves', await until(async () => !await sign.count(), 2000))
  await over(tasks, t); await tasks.dispatchEvent('drop', { dataTransfer: t })
  const list = () => tasks.locator('.task-text').allInnerTexts()
  check('each line becomes a task, with its day', await until(async () => { const l = await list(); return l[0] === 'Buy oars' && l[1] === 'Paint the hull' }, 3000) && !await sign.count(), (await list()).slice(0, 2).join(', '))
  await d.getByRole('button', { name: 'Undo', exact: true }).last().click(); check('and that can be undone', await until(async () => !(await list()).includes('Buy oars'), 3000))
  const pic = await hand({ files: [{ name: 'a.png', body: 'x', type: 'image/png' }] }), n = (await list()).length
  await over(tasks, pic); check('a file is refused in words', await sign.getAttribute('data-no') !== null && /Only text/.test(await sign.innerText())); await shot(d, 'landing-no')
  await tasks.dispatchEvent('drop', { dataTransfer: pic }); check('and nothing comes of it', (await list()).length === n && !await sign.count())
  for (let i = 0; i < 40 && await tasks.locator('li').count(); i++) { const had = await tasks.locator('li').count(); await tasks.getByRole('button', { name: /^Delete / }).first().click(); await until(async () => await tasks.locator('li').count() < had, 3000) }
  check('an empty task list says what it is for and what to do first', await tasks.getByText('What do you have to do?').isVisible() && /tick it off/.test(await tasks.innerText())); await shot(d, 'landing-empty-tasks')
  await tasks.getByRole('button', { name: /^Try/ }).click(); await d.keyboard.press('Enter'); check('its example is a real first task', await until(async () => (await list())[0] === 'Call home', 3000), (await list()).join(', '))
  await d.evaluate(() => [...document.querySelectorAll('.top button')].find((x) => x.textContent.trim() === 'Build').click())
  const notes = d.locator('.board .card.w-notes').first(); await notes.waitFor(); await notes.scrollIntoViewIfNeeded()
  t = await hand({ files: [{ name: 'Harbor.txt', body: 'Tides at noon', type: 'text/plain' }] }); sign = await over(notes, t)
  check('notes show that a text file can land', /note of each file/.test(await sign.innerText()) && await fits(notes)); await shot(d, 'landing-notes')
  await notes.dispatchEvent('drop', { dataTransfer: t }); const first = notes.locator('.note').first()
  check('and it becomes a note under its name', await until(async () => /Harbor/.test(await first.innerText()) && /Tides at noon/.test(await first.innerText()), 3000))
  for (let i = 0; i < 30 && await notes.locator('.note:not(.add)').count(); i++) { await notes.locator('.note:not(.add)').first().click(); await notes.getByRole('button', { name: 'Delete note' }).click(); await d.waitForTimeout(80) }
  check('empty notes say what they are for as well', await notes.getByText('Nothing written down yet').isVisible()); await shot(d, 'landing-empty-notes')
  t = await hand({ text: 'Rope\nTen meters' }); await over(notes, t); await notes.dispatchEvent('drop', { dataTransfer: t }); check('and take a drop right away', await until(async () => /Rope/.test(await notes.locator('.note').first().innerText()), 3000))
  await d.context().close()
}
async function freePlacement() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  const card = d.locator('.board [data-item]').filter({ has: d.locator('.w-tasks') }).first()
  const at = () => card.evaluate(el => {
    const a = el.getBoundingClientRect(), b = el.closest('.react-grid-layout').getBoundingClientRect()
    return [a.x - b.x, a.y - b.y, a.width, a.height].map(Math.round).join()
  })
  const toggle = async on => {
    await fromMenu(d, 'Settings')
    const control = d.getByRole('switch', { name: 'Free placement', exact: true })
    check('free placement starts ' + (on ? 'off' : 'on'), await control.getAttribute('aria-checked') === String(!on))
    await control.click()
    await d.keyboard.press('Escape')
    await d.locator('dialog[open]').waitFor({ state: 'detached' })
    await d.locator('.free-board').waitFor({ state: on ? 'visible' : 'detached' })
  }
  const move = card.locator('.card-move')
  const drag = async (handle, dx, dy, cancel = false) => {
    await handle.scrollIntoViewIfNeeded()
    const b = await handle.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2
    await d.mouse.move(x, y)
    await d.mouse.down()
    await d.mouse.move(x + dx, y + dy, { steps: 4 })
    if (cancel) await d.keyboard.press('Escape')
    await d.mouse.up()
  }
  await card.waitFor()
  await fromMenu(d, 'Settings')
  await d.getByRole('switch', { name: 'Leave space between widgets', exact: true }).click()
  await d.keyboard.press('Escape')
  await d.locator('dialog[open]').waitFor({ state: 'detached' })
  await d.getByRole('button', { name: 'Edit layout' }).click()
  const top = async () => Number((await at()).split(',')[1])
  const before = await top()
  await drag(move, 0, 156)
  await d.getByRole('button', { name: 'Done editing' }).click()
  const original = await at()
  const dropped = await top()
  check('the grid leaves a gap above the widget', dropped > before, before + ' to ' + dropped)
  await toggle(true)
  check('free placement keeps the gap above the widget', await top() === dropped, dropped + ' to ' + await top())
  await d.getByRole('button', { name: 'Edit layout' }).click()
  const base = await at(), [x, y, w, h] = base.split(',').map(Number)
  const dx = x > 10 ? -9 : 9
  await drag(move, dx, 11)
  check('free drop keeps both offsets', await at() === [x + dx, y + 11, w, h].join(), await at())
  await drag(move, 3, 22, true)
  check('Escape cancels the drag', await at() === [x + dx, y + 11, w, h].join())
  await drag(card.locator('[data-resize=se]'), -7, 5)
  await move.press('ArrowRight')
  await move.press('Shift+ArrowDown')
  const edited = await at()
  check('resize and keyboard changes keep single pixels', edited === [x + dx + 1, y + 11, w - 7, h + 6].join(), edited)
  await d.getByRole('button', { name: /Tidy up/ }).click()
  check('tidy returns to the starting positions', await at() === base)
  await d.getByRole('button', { name: /^Undo: Tidy up/ }).click()
  check('undo restores free positions', await at() === edited)
  await d.getByRole('button', { name: 'Done editing' }).click()
  await toggle(false)
  check('turning off restores the original grid', await at() === original)
  await toggle(true)
  check('turning on restores the free arrangement', await at() === edited)
  await fromMenu(d, 'Settings')
  await d.locator('.row').filter({ has: d.locator('.row-text > b', { hasText: /^Text size/ }) }).locator('select').selectOption('larger')
  await d.keyboard.press('Escape')
  await d.locator('dialog[open]').waitFor({ state: 'detached' })
  const enlarged = (await at()).split(',').map(Number)
  check('larger text scales free height and distance from top', enlarged[3] > h + 6 && enlarged[1] > y + 11, enlarged.join())
  await d.setViewportSize({ width: 390, height: 844 })
  await d.locator('.free-board').waitFor({ state: 'detached' })
  check('phone uses the grid', await d.locator('.board .react-grid-layout [data-item]').first().isVisible())
  await d.context().close()
}

async function deckResize() {
  for (const [width, height] of [[1440, 900], [1920, 1080]]) {
    const p = await open({ viewport: { width, height }, reducedMotion: 'reduce' }, true)
    await p.getByRole('button', { name: 'Edit layout' }).click()
    const deck = p.locator('.board [data-item]').filter({ has: p.locator('.w-deck') }).first()
    const handle = deck.locator('.card-move')
    await handle.scrollIntoViewIfNeeded()
    await handle.focus()
    const size = () => deck.evaluate(el => el.offsetHeight)
    const start = await size()
    // No waits between keys. The grid can still be reporting the previous height.
    for (let i = 0; i < 6; i++) await p.keyboard.press('Shift+ArrowUp')
    await p.waitForTimeout(500)
    const alive = await handle.count() === 1 && await handle.evaluate(el => el === document.activeElement)
    check(`the deck keeps keyboard focus at ${width} by ${height}`, alive && !await p.locator('.mishap').count())
    if (alive) {
      const small = await size()
      await p.keyboard.press('Shift+ArrowDown')
      const middle = await until(async () => await size() > small && await size() < start, 3000)
      await p.keyboard.press('Shift+ArrowDown')
      check(`the deck shrinks from four rows to two and grows back at ${width} by ${height}`,
        small < start && middle && await until(async () => await size() === start, 3000), start + ' to ' + small)
    }
    await p.context().close()
  }
}

async function edit() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  check('demo data is labeled', await d.locator('.demo-label').isVisible())
  await d.waitForTimeout(1500); await shot(d, 'dashboard')
  for (const [name, find] of [['Settings', 'Settings'], ['Looks', 'Looks']]) {
    await fromMenu(d, name)
    check(`${name} opens`, await d.getByRole('dialog', { name: find }).waitFor({ timeout: 8000 }).then(() => true, () => false))
    await d.keyboard.press('Escape'); await d.locator('dialog[open]').waitFor({ state: 'detached' })
  }
  // Widgets, moved and resized with the mouse the way a person does it.
  await d.getByRole('button', { name: 'Edit layout' }).click()
  const card = d.locator('[data-item]').filter({ has: d.locator('.w-tasks') }).first()
  const at = () => card.boundingBox()
  const drag = async (x, y, dx, dy) => { await d.mouse.move(x, y); await d.mouse.down(); for (let i = 1; i <= 8; i++) await d.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8); await d.waitForTimeout(250); await d.mouse.up(); await d.waitForTimeout(700) }
  await card.scrollIntoViewIfNeeded()
  const was = await at()
  const grip = await card.locator('.card-move').boundingBox()
  await drag(grip.x + 30, grip.y + 12, -480, 0)
  const moved = await at()
  check('a widget moves where it is dragged', Math.abs(moved.x - was.x) > 100, `${Math.round(was.x)} to ${Math.round(moved.x)}`)
  await shot(d, 'moved')
  const corner = await card.locator('.react-resizable-handle').last().boundingBox()
  await drag(corner.x + 8, corner.y + 8, 0, 160)
  const sized = await at()
  check('and grows when its corner is pulled', sized.height > moved.height + 50, `${Math.round(moved.height)} to ${Math.round(sized.height)}`)
  await shot(d, 'resized')
  const count = await d.locator('[data-item]').count()
  // Undo goes back one step at a time, and the arrow keys and tidying work too.
  await d.getByRole('button', { name: /^Undo: Resize/ }).click(); await d.waitForTimeout(400)
  await d.keyboard.press('Control+z'); await d.waitForTimeout(400)
  const back = await at()
  check('undo puts both back', Math.abs(back.x - was.x) < 3 && Math.abs(back.height - was.height) < 3, `${Math.round(back.x)}, ${Math.round(back.height)} high`)
  // Near a line the card is drawn toward it, a little further on it is free again, and nothing is left when it is let go.
  const board = await d.locator('.board').boundingBox(), hand = await card.locator('.card-move').boundingBox(), here = await at()
  const near = (board.x + board.width / 2) - (here.x + here.width / 2), hx = hand.x + 30, hy = hand.y + 12
  await d.mouse.move(hx, hy); await d.mouse.down(); for (let i = 1; i <= 8; i++) await d.mouse.move(hx + (near + 10) * i / 8, hy)
  await d.mouse.move(hx + near + 9, hy)
  const off = async () => { const r = await at(); return Math.abs(r.x + r.width / 2 - board.x - board.width / 2) }
  const middle = d.locator('.guide-line[data-mid="page"]')
  const [lit, close] = [await until(() => middle.isVisible(), 2000), await off()], drawn = await middle.boundingBox(); await shot(d, 'guides')
  await d.mouse.move(hx + near + 3, hy); const on = await off()
  await d.mouse.move(hx + near + 24, hy); await d.mouse.move(hx + near + 25, hy); const free = await off()
  await d.mouse.move(hx, hy, { steps: 6 }); await d.mouse.up(); await d.waitForTimeout(500)
  check('a line shows the middle of the page and draws the card to it', lit && close > 1 && close < 8 && on < 2, `9 px away it is ${close.toFixed(1)}, 3 px away ${on.toFixed(1)}`)
  check('the line is where it says', !!drawn && Math.abs(drawn.x + drawn.width / 2 - board.x - board.width / 2) < 2, `${Math.round((drawn?.x ?? 0) - board.x - board.width / 2)} px off`)
  check('and the card can be dragged past it', Math.abs(free - 25) < 2 && await d.locator('.guide-line').count() === 0, `25 px away it is ${free.toFixed(1)}`)
  const cells = () => d.evaluate(() => [...document.querySelectorAll('.react-grid-item[data-item], .react-grid-item')].filter((x) => !x.classList.contains('react-grid-placeholder')).map((x) => { const r = x.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom] }))
  // While a card is held the rest already sits where it will be, and no two ever overlap once it is let go.
  const g2 = await card.locator('.card-move').boundingBox()
  await d.mouse.move(g2.x + 30, g2.y + 12); await d.mouse.down(); for (let i = 1; i <= 8; i++) await d.mouse.move(g2.x + 30 - 60 * i, g2.y + 12 - 20 * i)
  await d.waitForTimeout(500)
  const ghost = await d.locator('.react-grid-placeholder').boundingBox(); await shot(d, 'dragging')
  await d.mouse.up(); await d.waitForTimeout(500)
  const landed = await at()
  check('the preview is where it lands', !!ghost && Math.abs(ghost.x - landed.x) < 4 && Math.abs(ghost.y - landed.y) < 4)
  const all = await cells()
  check('no two widgets overlap', !all.some((a, i) => all.some((b, j) => j > i && a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1)), `${all.length} widgets`)
  // The buddy starts to talk while a card is in the hand, and needs a row for its words. The page waits with that until the card is down and has been seen.
  const g3 = await card.locator('.card-move').boundingBox()
  await d.mouse.move(g3.x + 30, g3.y + 12); await d.mouse.down(); for (let i = 1; i <= 8; i++) await d.mouse.move(g3.x + 30 + 50 * i, g3.y + 12 + 10 * i)
  await d.evaluate(() => { for (const p of ['pharos:', 'pharos-demo:']) new BroadcastChannel(`${p}windows`).postMessage({ speak: 'The kettle is on, and there is a long story that goes with it' }) })
  await d.locator('.says').first().waitFor({ state: 'attached', timeout: 8000 }); await d.waitForTimeout(400)
  const shown = await d.locator('.react-grid-placeholder').boundingBox()
  await d.mouse.up(); await d.waitForTimeout(600)
  const stays = await at()
  check('and the page stays still under it when the buddy has something to say', !!shown && Math.abs(shown.x - stays.x) < 4 && Math.abs(shown.y - stays.y) < 4, `${Math.round(shown?.y ?? -1)} to ${Math.round(stays.y)}`)
  // A long line has a high row. When a short one follows while a card is in the hand, the row must not shrink under the card as it lands.
  const row = () => d.evaluate(() => parseFloat(document.querySelector('.top').style.getPropertyValue('--says')) || 0)
  await d.evaluate(() => { for (const p of ['pharos:', 'pharos-demo:']) { const c = new BroadcastChannel(`${p}windows`); c.postMessage({ speak: 'There once was a lighthouse keeper with a very large kettle, and every evening it told all of the ships to come in for some tea' }); c.postMessage({ speak: 'And that was the end of the long story about the kettle' }) } })
  const line = (words) => d.locator('.says').filter({ hasText: words }).first()
  await line('lighthouse keeper').waitFor({ timeout: 15_000 }); await until(async () => await row() > 0, 5000); const high = await row()
  const g4 = await card.locator('.card-move').boundingBox()
  await d.mouse.move(g4.x + 30, g4.y + 12); await d.mouse.down(); for (let i = 1; i <= 8; i++) await d.mouse.move(g4.x + 30 - 40 * i, g4.y + 12 + 8 * i)
  await line('the end of').waitFor({ state: 'attached', timeout: 20_000 }); await d.waitForTimeout(400)
  const held = await d.locator('.react-grid-placeholder').boundingBox()
  await d.mouse.up(); await d.waitForTimeout(600)
  const lies = await at()
  check('and when a shorter line follows a longer one', high > 0 && !!held && Math.abs(held.x - lies.x) < 4 && Math.abs(held.y - lies.y) < 4, `${Math.round(held?.y ?? -1)} to ${Math.round(lies.y)}, row ${high}`)
  check('the row fits the shorter one afterwards', await until(async () => { const now = await row(); return now < high }, 5000), `${high} to ${await row()}`)
  await d.getByRole('button', { name: /Tidy up/ }).click()
  await card.getByRole('button', { name: /^Options for/ }).click()
  await d.getByRole('menuitem', { name: /^Stack onto/ }).first().click()
  check('widgets stack', await d.locator('[data-item]').count() === count - 1 && await d.getByRole('navigation', { name: 'Stacked widgets' }).first().isVisible())
  await d.getByRole('button', { name: 'Done editing' }).click()

  await d.context().close()
}
async function signal() {
  const d = await open({ viewport: { width: 1360, height: 900 } }, true)
  // A message, brought by a buddy.
  await d.evaluate(() => scrollTo(0, 0))
  await d.keyboard.press('Control+k'); await d.locator('.palette input').fill('send a test signal'); await d.waitForTimeout(300); await d.keyboard.press('Enter')
  check('a signal arrives, brought by the buddy', await d.getByText('Ship on the horizon').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  await d.waitForTimeout(700); await shot(d, 'buddy')
  const quiet = d.locator('.key', { hasText: 'Quiet' }).first()
  await quiet.hover()
  check('a key keeps its label on top while pointed at', await quiet.locator('.key-label').evaluate((l) => { const r = l.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + 9) === l }))
  await d.locator('.key', { hasText: 'Focus 25' }).first().click()
  check('a button starts its timer', await until(() => d.evaluate(() => /24:\d\d/.test(document.body.innerText))))

  await d.context().close()
}
async function looks() {
  // Standing still, so that a machine without a graphics card gets through every look. The signal part has it moving.
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  // Every look and every mode.
  const paint = () => d.evaluate(() => JSON.stringify([getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color, getComputedStyle(document.body).fontFamily]))
  const looks = new Set([await paint()])
  await fromMenu(d, 'Looks')
  const themes = d.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio')
  await themes.first().waitFor({ timeout: 20_000 })
  const n = await themes.count()
  for (let i = 0; i < n; i++) { await themes.nth(i).click(); await d.waitForTimeout(900); looks.add(await paint()); await shot(d, `theme-${i + 1}`) }
  check('every theme changes the page', n >= 6 && looks.size >= n, `${n} themes`)
  await themes.first().click()
  await d.keyboard.press('Escape'); await d.waitForTimeout(900)
  check('the background is a live 3D or shader canvas', await d.locator('canvas').count() > 0)
  // The battery saver reaches an animation that nobody told about it, and lets go of it again.
  const saver = async () => { await d.keyboard.press('Control+k'); await d.locator('.palette input').fill('settings'); await d.locator('.palette').getByRole('option', { name: 'Settings', exact: true }).first().click(); const sw = d.getByRole('switch', { name: 'Battery saver' }); if (!(await sw.isVisible().catch(() => false))) for (const t of await d.getByRole('tab').all()) { await t.click(); if (await sw.count()) break } await sw.click(); await d.waitForTimeout(400); const on = await sw.getAttribute('aria-checked'); await d.keyboard.press('Escape'); await d.waitForTimeout(600); return on }
  const fresh = () => d.evaluate(() => { document.documentElement.dataset.calm = 'false'; const e = document.createElement('i'), st = document.createElement('style'); st.textContent = '@keyframes brandnew { to { rotate: 360deg } } .brandnew { animation: brandnew 1s infinite }'; e.className = 'brandnew'; document.head.append(st); document.body.append(e); const x = [document.documentElement.dataset.quality, getComputedStyle(e).animationIterationCount]; e.remove(); st.remove(); document.documentElement.dataset.calm = 'true'; return x.join(' ') })
  const before = await fresh(), on = await saver(), during = await fresh(), off = await saver(), after = await fresh()
  check('the battery saver ends endless animations it never heard of', on === 'true' && during === 'saver 1' && off === 'false' && !before.startsWith('saver') && before.endsWith('infinite') && after === before, [before, on, during, off, after].join(' > '))
  for (const [name, sel] of [['Minimal', '.minimal'], ['Island', '.island'], ['Side dock', '.dock'], ['Deck', '.deck-mode']]) {
    await d.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click()
    await d.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click()
    check(`${name} mode`, await d.locator(sel).first().waitFor({ timeout: 8000 }).then(() => true, () => false))
    await d.waitForTimeout(900); await shot(d, `mode-${name.toLowerCase().replace(' ', '-')}`)
    await d.keyboard.press('Control+k'); await d.locator('.palette input').fill('full dashboard'); await d.waitForTimeout(300); await d.keyboard.press('Enter')
    await d.locator('.top').first().waitFor({ timeout: 8000 })
  }
  // Every ready-made button works here. What a browser cannot do says so before anyone builds it.
  await d.locator('.keys').first().scrollIntoViewIfNeeded()
  check('no ready-made button is greyed out on the web', await d.locator('.key').count() > 4 && !(await d.locator('.key.locked').count()))
  await d.locator('.deck').first().getByRole('button', { name: 'Edit', exact: true }).click()
  await d.locator('.key.new').first().click()
  await d.getByRole('button', { name: 'Add a step' }).click()
  check('steps for the desktop app say so', await d.getByRole('menuitem', { name: /command/i }).first().innerText().then((t) => /Desktop app/.test(t)))
  await d.context().close()

}
/** Every widget can wear its own color, letters and corners, or a photo. */
async function dress() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true); p.setDefaultTimeout(9000)
  const css = (sel, prop) => p.locator(sel).first().evaluate((e, k) => getComputedStyle(e).getPropertyValue(k).trim(), prop)
  const themes = async (name) => { await fromMenu(p, 'Looks'); await p.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: new RegExp(name) }).click(); await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' }) }
  for (const [name, look] of [['Harbor Arcade', 'pixel'], ['Ferry Ticket', 'ticket'], ['Aesthetic', 'pastel']]) { await themes(name); check(`${name} is put on`, await until(() => p.evaluate((l) => document.documentElement.dataset.look === l, look))); await p.waitForTimeout(400); await shot(p, `theme-${look}`) }
  check('every widget gets a pastel of its own', new Set(await p.locator('.board .card').evaluateAll((l) => l.map((e) => e.style.getPropertyValue('--surface')))).size > 3)
  const tasks = '.board .card.w-tasks', before = await css(tasks, '--surface')
  await p.getByRole('button', { name: 'Edit layout' }).click(); await p.locator(tasks).getByRole('button', { name: /^Options for/ }).click(); await p.getByRole('menuitem', { name: 'Change this widget' }).click()
  const panel = p.locator('dialog[open]')
  await panel.getByRole('radio', { name: 'Cocoa' }).click(); await panel.getByLabel('Letters').selectOption('hand'); await panel.getByLabel('Corners').selectOption('sharp')
  check('one widget is dressed by itself', await css(tasks, '--surface') === '#54362f' && /Shantell/.test(await css(tasks, 'font-family')) && await css(tasks, 'border-top-left-radius') === '3px' && await p.locator(tasks).getAttribute('data-tone') === 'dark')
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), panel.getByRole('button', { name: 'Choose', exact: true }).click()])
  await chooser.setFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') })
  check('or gets a photo behind it', await until(async () => await p.locator(tasks).getAttribute('data-skin') === 'photo' && /blob:/.test(await css(tasks, 'background-image'))))
  await panel.getByRole('button', { name: 'Done' }).click(); await panel.waitFor({ state: 'detached' })
  await p.keyboard.press('Control+z'); check('one step back undoes all of it', await until(async () => await css(tasks, '--surface') === before)); await p.keyboard.press('Control+Shift+z')
  await p.getByRole('button', { name: 'Done', exact: true }).click(); await p.waitForTimeout(600); await p.reload(); await p.waitForSelector('.stage')
  check('it stays that way', await until(async () => await p.locator(tasks).getAttribute('data-skin') === 'photo') && /Shantell/.test(await css(tasks, 'font-family'))); await shot(p, 'dressed')
  await p.context().close()
}
/** Every word and button of the page that is behind what the buddy says. */
const covered = (p) => p.evaluate(() => {
  const says = document.querySelector('.buddy-card > *')?.getBoundingClientRect(); if (!says?.width) return ['nothing is said']
  const out = [], bar = document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0
  const at = (r, what, inBar) => { if (r.width > 1 && r.height > 1 && r.left < says.right - 1 && r.right > says.left + 1 && (inBar ? r.top : Math.max(r.top, bar)) < says.bottom - 1 && r.bottom > says.top + 1) out.push(what) }
  if (says.left < 0 || says.right > innerWidth || says.top < 0 || says.bottom > innerHeight) out.push('off the screen')
  const stage = document.querySelector('.stage')
  for (const el of stage.querySelectorAll('button, a, input, .card, .key')) at(el.getBoundingClientRect(), (el.getAttribute('aria-label') ?? el.innerText ?? el.className).slice(0, 24), !!el.closest('.top'))
  const words = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT), range = document.createRange()
  while (words.nextNode()) { const t = words.currentNode; if (!t.data.trim() || t.parentElement.closest('.sr, style, script') || !t.parentElement.checkVisibility({ visibilityProperty: true })) continue; range.selectNodeContents(t); for (const r of range.getClientRects()) at(r, t.data.trim().slice(0, 24), !!t.parentElement.closest('.top')) }
  return [...new Set(out)]
})
/** What the buddy says keeps clear of the page as well, wherever it is and whatever is going on. */
const bubble = () => Promise.all([[1360, 900], [820, 1180], [390, 844]].map(([w, h]) => bubbleAt(w, h)))
async function bubbleAt(w, h) {
  {
    const p = await open({ viewport: { width: w, height: h }, reducedMotion: 'reduce', hasTouch: w < 900 }, true)
    await p.locator('.buddy').waitFor({ timeout: 20000 })
    // What it brings by itself goes first, and the row it had closes a moment later.
    const quiet = async () => { await until(async () => { if (!(await p.locator('.buddy-card > *').count())) return p.evaluate(() => ![...document.querySelectorAll('.top, .deck-mode > header')].some((e) => parseFloat(e.style.getPropertyValue('--says')) > 0)); if (await p.locator('.says').count()) { await p.locator('.buddy-touch').focus({ timeout: 2000 }).catch(() => {}); await p.keyboard.press('Escape') } const x = p.locator('.brought').getByRole('button', { name: /^(Dismiss|Close|Got it)/ }).first(); if (await x.count()) await x.click({ timeout: 4000 }).catch(() => {}); return false }, 25_000) }
    const tell = async (what) => {
      // Looked at in one go: it may say something by itself between two looks.
      let was = null; const rest = () => p.evaluate(() => (document.querySelector('.buddy-card > *') || [...document.querySelectorAll('.top, .deck-mode > header')].some((e) => parseFloat(e.style.getPropertyValue('--says')) > 0) ? null : document.querySelector('.page, .deck-mode, .minimal').getBoundingClientRect().top))
      await until(async () => { await quiet(); return (was = await rest()) !== null }, 25_000)
      await p.locator('.buddy-touch').dispatchEvent('click'); await p.locator('.says').waitFor({ timeout: 8000 }).catch(() => {})
      let over = []; await until(async () => !(over = await covered(p)).length, 1500)
      // And it holds still: a row that opens and closes again would show up here.
// Other words may need a row of another height, so this goes by what is being said, once that has been there for a moment.
      const moved = await p.evaluate(async () => { const by = new Map(); let said = null, since = 0; for (const end = performance.now() + 1200; performance.now() < end; await new Promise(requestAnimationFrame)) { const x = document.querySelector('.buddy-card')?.textContent ?? ''; if (x !== said) { said = x; since = performance.now() } if (performance.now() - since < 250) continue; by.set(x, (by.get(x) ?? new Set()).add(Math.round(document.querySelector('.page, .deck-mode, .minimal')?.getBoundingClientRect().top))) } return [...by].filter(([, s]) => s.size > 1).map(([x, s]) => `${[...s].join(' and ')} during "${x.slice(0, 40)}"`) }); if (moved.length) over.push(`moves between ${moved.join(', ')}`)
      await shot(p, `bubble-${w}-${what.replace(/ /g, '-')}`)
      check(`what the buddy says covers nothing ${what} at ${w}`, !over.length, over.slice(0, 4).join(', '))
      await quiet(); let is; check(`and everything goes back to where it was ${what} at ${w}`, await until(async () => { await quiet(); is = await rest(); return is !== null && Math.abs(is - was) < 1 }, 15_000), `${Math.round(was)} and ${Math.round(is)}`)
    }
    const command = async (q) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(q); await p.waitForTimeout(300); await p.keyboard.press('Enter'); await p.locator('dialog[open]').waitFor({ state: 'detached' }) }
    await quiet(); await tell('on the dashboard')
    await p.evaluate(() => scrollTo(0, 500)); await p.waitForTimeout(600); await tell('further down')
    // At the end of a page it stands on the floor. Making room for its words must not push a widget under its feet, not even for a moment.
    await quiet(); await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await until(async () => !(await p.locator('.buddy[data-docked]').count()), 6000)
    await p.evaluate(() => { window.feet = []; const stop = performance.now() + 2500; const look = () => { const b = document.querySelector('.buddy'), r = b.getBoundingClientRect(), s = r.width; if (!b.dataset.docked) for (const c of document.querySelectorAll('.card, .blank')) { const q = c.getBoundingClientRect(); if (q.left < r.left + s * 0.8 && q.right > r.left + s * 0.2 && q.top < r.top + s * 0.94 && q.bottom > r.top + s * 0.14) window.feet.push(c.className.slice(0, 30)) } if (performance.now() < stop) requestAnimationFrame(look) }; look() })
    await tell('at the end'); const feet = await p.evaluate(() => [...new Set(window.feet)]); check(`and no widget slides under it at ${w}`, !feet.length, feet.join(', '))
    await p.evaluate(() => scrollTo(0, 0)); await p.keyboard.press('e'); await p.locator('.board.editing').first().waitFor({ timeout: 5000 }); await p.waitForTimeout(600); await tell('while editing')
    if (w < 700) {
      // While a finger is down nothing slides away from under it.
      await quiet(); await p.mouse.move(30, 400); await p.mouse.down(); const y = await p.evaluate(() => document.querySelector('.page').getBoundingClientRect().top)
      await p.locator('.buddy-touch').dispatchEvent('click'); await p.waitForTimeout(900); const held = await p.evaluate(() => document.querySelector('.page').getBoundingClientRect().top)
      await p.mouse.up(); check('the page holds still under a finger, and makes room once it is gone', Math.abs(held - y) < 1 && await until(async () => Math.abs(await p.evaluate(() => document.querySelector('.page').getBoundingClientRect().top) - y) > 20, 3000) && await until(async () => !(await covered(p)).length, 2000), `${y} and ${held}`)
    }
    await p.keyboard.press('Escape'); await command('mode deck'); await p.locator('.deck-mode').waitFor(); await p.waitForTimeout(600); await tell('on the deck')
    await p.context().close()
  }
}
async function buddy() {
  // The buddy stands where nothing else is: never in front of text or a button, wherever the page is scrolled to.
  for (const [w, h] of [[1360, 900], [820, 1180], [390, 844]]) {
    const b = await open({ viewport: { width: w, height: h }, reducedMotion: 'reduce', hasTouch: w < 900 }, true)
    await b.locator('.buddy').waitFor({ timeout: 20000 })
    if (w === 1360) {
      await fromMenu(b, 'Looks')
      const looks = b.getByRole('dialog', { name: 'Looks' })
      await looks.getByRole('radio', { name: 'Buddy', exact: true }).first().click()
      const ghost = looks.getByRole('radio', { name: /^Wisp/ })
      await ghost.click()
      check('Wisp has a portrait in the picker', await until(() => ghost.locator('img').evaluate(img => img.naturalWidth > 0)))
      await b.keyboard.press('Escape')
      await b.locator('dialog[open]').waitFor({ state: 'detached' })
      check('Wisp takes the watch with reduced motion', await until(() => b.locator('.buddy[data-carrier=wisp] .buddy-touch').isVisible()))
    }
    const max = await b.evaluate(() => document.documentElement.scrollHeight - innerHeight)
    const bad = []; const how = new Set()
    for (const part of [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1]) {
      await b.evaluate((y) => scrollTo(0, y), max * part); await b.waitForTimeout(700)
      const u = await under(b)
      how.add(u.docked ? 'in the bar' : 'on the floor'); if (u.out.length || !u.inside) bad.push(`${part}: ${u.inside ? u.out.slice(0, 2).join(', ') : `off screen ${u.at}`}`)
    }
    check(`the buddy covers nothing at ${w} by ${h}`, !bad.length, bad.length ? bad.join(' | ') : [...how].join(' and '))
    await shot(b, `buddy-${w}`); await b.context().close()
  }
  // Low screens in minimal mode, where the page runs into the bar the buddy would sit in.
  for (const [w, h] of [[740, 360], [667, 375]]) {
    const b = await open({ viewport: { width: w, height: h }, hasTouch: true, reducedMotion: 'reduce' }, true)
    await b.keyboard.press('Control+k'); await b.locator('.palette input').fill('mode minimal'); await b.keyboard.press('Enter')
    await b.locator('.minimal').waitFor(); await b.waitForTimeout(1200)
    // It walks to its place, and a slow machine takes its time over that.
    let u; const clear = () => !u?.out?.length && !u?.hits?.length
    await until(async () => { u = (await b.locator('.buddy[data-away]').count()) ? null : await under(b); return clear() }, 6000)
    check(`the buddy covers nothing in minimal at ${w} by ${h}`, clear(), JSON.stringify(u)?.slice(0, 160))
    await shot(b, `minimal-${w}`); await b.context().close()
  }
  // What it brings on a phone hangs under the tabs.
  const f = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' }, true)
  await f.locator('.buddy[data-docked]').waitFor({ timeout: 20000 })
  await f.keyboard.press('Control+k'); await f.locator('.palette input').fill('send a test signal'); await f.keyboard.press('Enter')
  await f.locator('.brought').waitFor({ timeout: 8000 }); await f.waitForTimeout(500)
  const card = await f.locator('.brought').boundingBox(), tabs = await f.locator('.top button').evaluateAll((l) => Math.max(...l.map((x) => x.getBoundingClientRect().bottom)))
  check('a signal on a phone leaves the page tabs free', card.y >= tabs, `${Math.round(card.y)} under ${Math.round(tabs)}`)
  const over = await covered(f); check('and nothing on the page is behind it', !over.length, over.slice(0, 3).join(', '))
  await shot(f, 'phone-signal'); await f.context().close()
}
async function aside() {
  // Its body is never in front of a widget, whatever happens to the page. Looked at all the time, not only once it stands still.
  for (const [w, h] of [[1360, 900], [390, 844]]) {
    const phone = w < 700
    const fresh = async () => { const p = await open({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone }, true); await p.locator('.buddy').waitFor({ timeout: 20000 }); return p }
    let p = await fresh()
    const bar = async (t) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(t); await p.waitForTimeout(250); await p.keyboard.press('Enter') }
    await bar('switch to 2d'); await p.waitForTimeout(600); await p.clock.install({ time: new Date().setHours(15, 10, 0, 0) }); await p.reload(); await p.locator('.buddy').waitFor({ timeout: 20000 })
    const bad = {}
    // One look at a page that is just changing may be a picture too early. Two in a row are not.
    const look = async (what, ms) => { for (let n = 0, end = Date.now() + ms; Date.now() < end; await p.waitForTimeout(60)) { const on = await infront(p); n = on.length ? n + 1 : 0; if (n > 1) { if (!bad[what]) await shot(p, `aside-${w}-${what.replaceAll(' ', '-')}`); bad[what] = on.join(', ') } } }
    await look('after loading', 4000)
    // With a timer going it wants to keep that company. Then the other widgets have their turn.
    await bar('focus 25'); check(`a timer runs, ${w} wide`, await until(() => p.evaluate(() => /2[45]:\d\d/.test(document.querySelector('.w-focus')?.innerText ?? '')), 4000))
    for (let i = 0; i < 3; i++) { await p.mouse.move(100 + i, 300); await p.clock.fastForward(80_000); await look('next to a running timer', 3000) }
    // Pages do not slide in under a made-up clock, so the rest is on a real one.
    await p.context().close(); p = await fresh(); await bar('switch to 2d'); await look('at the start', 2500)
    const max = await p.evaluate(() => document.documentElement.scrollHeight - innerHeight)
    for (const part of [0.4, 1, 0.6, 0]) { await p.evaluate((y) => scrollTo(0, y), max * part); await look('while scrolling', 1300) }
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await p.waitForTimeout(1600)
    // It waits in the bar until it has finished what it is saying, and only then goes down.
    const held = await p.evaluate(() => `${document.querySelector('.buddy').dataset.docked !== undefined ? 'in the bar' : 'on the floor'}${document.querySelector('.says, .brought') ? ', talking' : ''}`)
    const roam = await until(async () => !(await p.locator('.buddy[data-docked]').count()), 20_000)
    check(`it still stands on the floor where there is room, ${w} wide`, roam, `first ${held}`)
    await p.evaluate(() => [...document.querySelectorAll('.top button')].find((x) => x.textContent.trim() === 'Build').click()); await p.locator('.w-notes').first().waitFor(); await look('on another page', 2000)
    await p.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await look('at its end', 1600)
    if (!phone) {
      await p.setViewportSize({ width: 1000, height: 700 }); await look('in a smaller window', 1600); await p.setViewportSize({ width: w, height: h })
      await p.evaluate(() => scrollTo(0, 0)); await p.getByRole('button', { name: 'Edit layout' }).click(); await p.waitForTimeout(500)
      const grip = await p.locator('.w-notes .card-move').first().boundingBox()
      await p.mouse.move(grip.x + 20, grip.y + 10); await p.mouse.down(); for (let i = 1; i <= 10; i++) await p.mouse.move(grip.x + 20 - 80 * i, grip.y + 10 - 30 * i)
      await look('during a drag', 900); await p.mouse.up(); await look('after a drag', 900)
      await p.getByRole('button', { name: 'Done editing' }).click(); await look('after editing', 1500)
      // Dropped by hand onto a widget.
      const me = await p.locator('.buddy-touch').boundingBox()
      await p.mouse.move(me.x + me.width / 2, me.y + me.height / 2); await p.mouse.down(); await p.mouse.move(600, 400, { steps: 6 }); await p.mouse.up(); await look('dropped on a widget', 2500)
    }
    check(`the buddy is never in front of a widget, ${w} wide`, !Object.keys(bad).length, JSON.stringify(bad)); await shot(p, `aside-${w}`)
    await p.context().close()
  }
}
async function topleft() {
  // Weather dragged to the top left: no hole while it is held, none once it is let go, and both ways back work.
  const p = await open({ viewport: { width: 1360, height: 900 } }, true)
  await p.getByRole('button', { name: 'Edit layout' }).click(); await p.waitForTimeout(700)
  // Places within the page: the whole of it moves down while the buddy says something.
  const cells = () => p.evaluate(() => { const top = document.querySelector('.page').getBoundingClientRect().top; return [...document.querySelectorAll('[data-item]')].map((n) => { const r = n.getBoundingClientRect(); return { name: /w-(\w+)/.exec(n.querySelector('.card').className)[1], x: Math.round(r.left), y: Math.round(r.top - top), r: Math.round(r.right), b: Math.round(r.bottom - top) } }) })
  /** Where everything is once nothing moves any more. A slow computer takes its time over that. */
  const settled = async () => { let last = '', same = 0; for (let k = 0; k < 40; k++) { const c = await cells(), s = JSON.stringify(c); same = s === last ? same + 1 : 0; if (same === 3) return c; last = s; await p.waitForTimeout(150) } return cells() }
  /** The open part of the page above the lowest card in every strip of 10 pixels, as a share of the page. The space between two cards belongs to both. */
  const open_ = (all) => { const l = Math.min(...all.map((c) => c.x)), r = Math.max(...all.map((c) => c.r)), t = Math.min(...all.map((c) => c.y)), b = Math.max(...all.map((c) => c.b)); let n = 0; for (let x = l + 5; x < r; x += 10) { const on = all.filter((c) => c.x - 9 <= x && c.r + 9 >= x); const low = Math.max(t, ...on.map((c) => c.b)); n += Math.max(0, low - t - on.reduce((s, c) => s + c.b - c.y + 16, -16)) * 10 } return n / ((r - l) * (b - t)) }
  const was = await settled()
  const take = async () => { const g = await p.locator('.w-weather .card-move').boundingBox(); await p.mouse.move(g.x + 20, g.y + 10); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(g.x + 20 + ((40 - g.x) * i) / 12, g.y + 10 + 4 * Math.sin(i)); await p.waitForTimeout(500) }
  await take()
  const held = (await settled()).filter((c) => c.name !== 'weather'); await shot(p, 'topleft-held')
  // A card under the pointer lifts a little, so the pointer goes away first.
  await p.mouse.up(); await p.mouse.move(4, 600); await p.waitForTimeout(600)
  const now = await settled(); await shot(p, 'topleft')
  const w = now.find((c) => c.name === 'weather')
  check('weather goes to the top left and leaves no hole', w.x === Math.min(...was.map((c) => c.x)) && w.y === Math.min(...was.map((c) => c.y)) && open_(now) < 0.005, `${(open_(now) * 100).toFixed(1)}% open, ${(open_(was) * 100).toFixed(1)}% before, at ${w.x}, ${w.y}, the page starts at ${Math.min(...was.map((c) => c.x))}, ${Math.min(...was.map((c) => c.y))}`)
  check('the others already stood there while it was held', JSON.stringify(held) === JSON.stringify(now.filter((c) => c.name !== 'weather')))
  await p.keyboard.press('Control+z'); await p.waitForTimeout(600); check('undo puts everything back', JSON.stringify(await settled()) === JSON.stringify(was))
  await take(); await p.keyboard.press('Escape'); await p.mouse.up(); await p.waitForTimeout(600); const esc = await settled(); check('and so does Escape in the middle of it', JSON.stringify(esc) === JSON.stringify(was), JSON.stringify(esc.filter((c, i) => JSON.stringify(c) !== JSON.stringify(was[i]))))
  await p.context().close()
}
async function scroll() {
  // The page scrolls with the pointer over any widget, and a widget with more to show scrolls first.
  const s = await open({ viewport: { width: 1100, height: 700 }, reducedMotion: 'reduce' }, true)
  await s.waitForTimeout(800)
  const stuck = []
  for (const w of ['clock', 'weather', 'focus', 'deadlines', 'calendar', 'tasks', 'deck', 'tokens']) for (const [how, dy, times] of [['wheel', 120, 6], ['trackpad', 9, 70]]) {
    const c = s.locator(`.w-${w}`).first(); await c.scrollIntoViewIfNeeded(); await s.waitForTimeout(80)
    const r = await c.boundingBox(); const y0 = await s.evaluate(() => scrollY); const end = await s.evaluate(() => document.documentElement.scrollHeight - innerHeight)
    const sign = y0 > end - 200 ? -1 : 1
    await s.mouse.move(r.x + r.width / 2, Math.min(660, Math.max(90, r.y + r.height / 2)))
    for (let i = 0; i < times; i++) await s.mouse.wheel(0, dy * sign)
    await s.waitForTimeout(250)
    if (Math.abs((await s.evaluate(() => scrollY)) - y0) < 40) stuck.push(`${w} ${how}`)
  }
  check('wheel and trackpad scroll the page over every widget', !stuck.length, stuck.join(', '))
  await s.context().close()
}
async function phone() {
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, true)
  await m.waitForTimeout(1200)
  check('a phone does not scroll sideways', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot(m, 'phone')
  // A finger on a widget moves the page too.
  const cdp = await m.context().newCDPSession(m); const still = []
  for (const w of ['weather', 'focus', 'deadlines', 'calendar', 'tasks']) {
    const c = m.locator(`.w-${w}`).first(); await c.scrollIntoViewIfNeeded(); await m.waitForTimeout(80)
    const r = await c.boundingBox(); const y0 = await m.evaluate(() => scrollY)
    const x = Math.round(r.x + r.width / 2); const y = Math.round(Math.min(640, Math.max(500, r.y + r.height / 2)))
    // A list with more to show takes the first swipe, and the page the next.
    for (let go = 0; go < 2 && Math.abs((await m.evaluate(() => scrollY)) - y0) < 40; go++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
      for (let i = 1; i <= 16; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 20 }] }); await m.waitForTimeout(12) }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await m.waitForTimeout(400)
    }
    if (Math.abs((await m.evaluate(() => scrollY)) - y0) < 40) still.push(w)
  }
  check('a finger scrolls the page over every widget', !still.length, still.join(', '))
  // The lines help a finger as well.
  await m.evaluate(() => scrollTo(0, 0)); await m.keyboard.press('e')
  const held = m.locator('[data-item]').filter({ has: m.locator('.w-tasks') }).first(); await held.scrollIntoViewIfNeeded(); await m.waitForTimeout(500)
  const h = await held.locator('.card-move').boundingBox(), fx = Math.round(h.x + 30), fy = Math.round(h.y + h.height / 2)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fx, y: fy }] })
  for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fx, y: fy + i * 5 }] }); await m.waitForTimeout(16) }
  const seen = await until(async () => await m.locator('.guide-line').count() > 0, 2000); await shot(m, 'guides-phone')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  check('the lines show for a finger too, and go when it lets go', seen && await until(async () => await m.locator('.guide-line').count() === 0, 2000))
  await m.context().close()
}
async function pocket() {
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, true)
  await m.waitForTimeout(800)
  await m.evaluate(() => { window.buzzed = []; Object.defineProperty(navigator, 'vibrate', { value: (x) => { window.buzzed.push(x); return true }, configurable: true }) })
  const cdp = await m.context().newCDPSession(m)
  const pull = async (x, y, dx, dy = 0) => {
    const at = (i) => [{ x: x + dx * i / 10, y: y + dy * i / 10 }]
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) })
    for (let i = 1; i <= 10; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(i) }); await m.waitForTimeout(14) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await m.waitForTimeout(600)
  }
  const page = () => m.locator('.pages [aria-current]').innerText()
  const names = await m.locator('.pages > button:not(.icon-btn)').allInnerTexts()
  await pull(300, 500, -220)
  check('a swipe goes to the next page', await page() === names[1] && await m.evaluate(() => window.buzzed.length) > 0, await page())
  await pull(90, 500, 220)
  check('and back again', await page() === names[0], await page())
  await pull(90, 500, 220)
  check('it stays put at the first one', await page() === names[0] && await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await pull(6, 500, 240)
  check('the edge of the screen is left to the phone', await page() === names[0])
  // Something that scrolls sideways keeps its own swipe.
  await m.evaluate(() => { const c = document.querySelector('.card-body'); const s = document.createElement('div'); s.id = 'strip'; s.style.cssText = 'position:absolute;inset:0;z-index:9;overflow-x:auto;background:#000'; s.innerHTML = '<div style="width:1500px;height:100%"></div>'; c.append(s); scrollTo(0, 0) })
  const strip = await m.locator('#strip').boundingBox()
  await pull(300, strip.y + strip.height / 2, -200)
  check('a strip that scrolls sideways does that instead', await page() === names[0] && await m.evaluate(() => document.querySelector('#strip').scrollLeft) > 60)
  await m.evaluate(() => document.querySelector('#strip').remove())

  const bar = m.getByRole('navigation', { name: 'Main' })
  const small = await m.locator('.phone-bar button').evaluateAll((l) => l.filter((b) => b.offsetHeight < 44 || b.offsetWidth < 44).length)
  check('every button in the bar is big enough for a thumb', small === 0)
  await bar.getByRole('button', { name: 'Add something' }).tap()
  await m.locator('.pocket').getByRole('textbox', { name: 'Task', exact: true }).fill('Bring the umbrella tomorrow'); await shot(m, 'phone-add')
  await m.locator('.pocket').getByRole('button', { name: 'Add', exact: true }).tap()
  check('a task goes in from the bar', await m.getByText('Bring the umbrella').first().waitFor({ timeout: 4000 }).then(() => true, () => false))

  // What is arranged here is for the phone alone.
  const wide = () => m.evaluate(() => new Promise((ok) => { const r = indexedDB.open('pharos-demo:state'); r.onsuccess = () => { const q = r.result.transaction('stores').objectStore('stores').get('layout'); q.onsuccess = () => { r.result.close(); const v = typeof q.result === 'string' ? JSON.parse(q.result) : q.result; ok(JSON.stringify((v?.state ?? v)?.profiles?.[0]?.pages?.[0]?.layouts?.lg ?? null)) } } }))
  const first = () => m.locator('[data-item]').evaluateAll((l) => l.map((x) => [x.getBoundingClientRect().top, x.querySelector('.card').getAttribute('aria-label')]).sort((a, b) => a[0] - b[0]).map((x) => x[1]))
  const was = await first(); const lg = await wide().catch(() => null)
  await bar.getByRole('button', { name: 'More' }).tap(); await m.waitForTimeout(350); await shot(m, 'phone-more')
  await m.getByRole('button', { name: /^Arrange this page/ }).tap(); await m.waitForTimeout(350); await shot(m, 'phone-arrange')
  await m.getByRole('button', { name: /^Move .* up$/ }).nth(1).tap()
  await m.getByRole('button', { name: /off the phone$/ }).nth(2).tap()
  await m.locator('.pocket').getByRole('button', { name: 'Done' }).tap(); await m.waitForTimeout(700)
  const now = await first()
  check('the order and what shows are its own', now[0] === was[1] && now.length === was.length - 1, now.slice(0, 3).join(', '))
  check('and the wide layout did not change', !!lg && lg !== 'null' && lg === await wide())
  await shot(m, 'phone-arranged')
  await m.setViewportSize({ width: 1360, height: 860 }); await m.waitForTimeout(800)
  check('a wide screen still has all of them', await m.locator('[data-item]').count() === was.length)
  await m.setViewportSize({ width: 390, height: 844 }); await m.waitForTimeout(500)
  await bar.getByRole('button', { name: 'Deck' }).tap(); await m.waitForTimeout(600); await shot(m, 'phone-deck')
  check('the bar stays in the deck and leads back', await bar.isVisible())
  // What is done while recording becomes the steps of a new button. Nothing is saved before the person says so.
  await m.locator('.deck').getByRole('button', { name: 'Edit', exact: true }).tap()
  await m.getByRole('button', { name: 'Record' }).tap()
  const rec = m.getByRole('region', { name: 'Recording' })
  await m.locator('.deck').getByRole('button', { name: /^Quiet/ }).tap(); await m.waitForTimeout(400)
  await m.locator('.deck').getByRole('button', { name: /^Focus 25/ }).tap(); await m.waitForTimeout(400); await shot(m, 'phone-record')
  await rec.getByRole('button', { name: 'Stop' }).tap(); await m.waitForTimeout(500); await shot(m, 'phone-recorded')
  const made = m.locator('dialog.editor')
  const steps = async () => (await made.locator('.steps .step-head > b').allInnerTexts()).join()
  check('a recording opens as a draft of a new button', await until(async () => await steps() === 'Do not disturb,Start a timer'), `${await steps()} ${await rec.isVisible() ? 'still recording: ' + await rec.innerText() : ''}`.replace(/\s+/g, ' '))
  await made.getByRole('button', { name: 'Close' }).tap()
  await bar.getByRole('button', { name: 'Home' }).tap(); await m.locator('.board').waitFor()
  await m.context().close()

  // A copy by QR code: what a phone opens after scanning it.
  const w = await open({ viewport: { width: 1360, height: 860 }, reducedMotion: 'reduce' })
  await w.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  const row = [['t', 'from-afar', 'Pack the boat'], ['d', 'exam', 'Exam', Date.now() + 5 * 864e5]]
  const hash = await w.evaluate(async (r) => { const b = new Uint8Array(await new Response(new Blob([JSON.stringify(r)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }, row)
  await w.waitForTimeout(600)
  await w.goto('about:blank'); await w.goto(`http://localhost:${PORT}/#copy=${hash}`)
  const ask = w.getByRole('dialog', { name: /Add these 2/ })
  check('a copy asks before anything goes in', await ask.waitFor({ timeout: 8000 }).then(() => true, () => false) && !w.url().includes('#copy') && await ask.getByText('Pack the boat').isVisible()); await shot(w, 'copy-ask')
  await ask.getByRole('button', { name: 'Add' }).click()
  check('and then it is there', await w.getByText('Added 2.').waitFor({ timeout: 4000 }).then(() => true, () => false))
  await w.waitForTimeout(600); await w.goto('about:blank'); await w.goto(`http://localhost:${PORT}/#copy=${hash}`)
  check('scanned again it says that nothing is new', await w.getByText('All 2 things in that copy are already here.').waitFor({ timeout: 8000 }).then(() => true, () => false))
  await fromMenu(w, 'Settings')
  await w.getByRole('navigation', { name: 'Settings sections' }).getByRole('button', { name: 'Phone' }).click(); await w.waitForTimeout(500); await shot(w, 'settings-phone')
  await w.getByRole('button', { name: 'Show the code' }).click()
  await w.getByRole('img', { name: /QR code with a copy/ }).waitFor(); await w.waitForTimeout(300); await shot(w, 'copy-code')
  await w.context().close()
}
async function days() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await d.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  d.setDefaultTimeout(20_000)
  const bar = async (text, pick) => { await d.keyboard.press('Control+k'); const box = d.getByRole('combobox'); await box.fill(text); if (pick) await d.getByRole('option', { name: pick }).first().click(); else await d.keyboard.press('Enter'); await box.waitFor({ state: 'detached' }) }
  // A widget gets its own title and settings, and one step back undoes the lot.
  const clock = d.locator('[data-item]').filter({ has: d.locator('.w-clock') }).first()
  const time = () => clock.locator('time').first().innerText()
  await d.getByRole('button', { name: 'Edit layout' }).click()
  await clock.scrollIntoViewIfNeeded(); await clock.getByRole('button', { name: /options|menu|more/i }).click()
  await d.getByRole('menuitem', { name: 'Change this widget' }).click()
  const box = d.getByRole('dialog', { name: 'Clock' })
  await box.getByLabel('Title').fill('Home time'); await shot(d, 'widget-settings')
  check('a widget takes a title of its own at once', await until(async () => (await clock.locator('.card-title').innerText()) === 'Home time', 3000))
  await box.getByRole('button', { name: 'Done' }).click()
  await d.getByRole('button', { name: 'Undo: Change Clock' }).click()
  check('and one step back takes all of it off', await until(async () => !(await clock.locator('.card-title').count()), 3000))
  await d.keyboard.press('Escape')
  // What was missed is on the screen when Pharos opens again, and a rule for opening it runs.
  await bar('remind me to water the plants in 1 minute')
  await bar('remind me to pay rent tomorrow at 5pm')
  await d.keyboard.press('r'); await d.getByRole('dialog', { name: 'Rules' }).waitFor(); await shot(d, 'rules')
  await d.keyboard.press('Escape')
  await d.keyboard.press('s'); const n = d.getByRole('dialog', { name: 'Statistics' }); await n.waitFor(); await shot(d, 'statistics')
  check('statistics show no made up numbers', /Nothing counted yet|No data/.test(await n.innerText()))
  await d.keyboard.press('Escape'); await d.waitForTimeout(800)
  const c = d.context(); await d.close()
  const e = await c.newPage(); e.on('pageerror', (x) => problems.push(x.message))
  await e.clock.install({ time: Date.now() + 20 * 60e3 })
  await e.goto(`http://localhost:${PORT}/`)
  check('a reminder that was missed is there when it opens', await e.getByText('water the plants').first().waitFor({ timeout: 6000 }).then(() => true, () => false))
  check('and pops up as a card', await e.locator('.arrival').filter({ hasText: 'water the plants' }).first().waitFor({ timeout: 6000 }).then(() => true, () => false))
  await shot(e, 'missed')
  await c.close()
}
async function talk() {
  const says = (p) => p.locator('.buddy-card .says p').last()
  const bar = async (p, t) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(t); await p.waitForTimeout(250); await p.keyboard.press('Enter') }
  const lit = (p) => p.evaluate(() => document.querySelector('[data-lit] > .card')?.className.match(/w-(\w+)/)?.[1] ?? null)
  const spoken = (p, ms = 6000) => says(p).waitFor({ timeout: ms }).then(() => says(p).innerText(), () => '')
  // The whole day, read out one line at a time from the keyboard. The first signal has to be out of the way.
  const day = async (p, name) => {
    await p.locator('.buddy').waitFor({ timeout: 20000 }); await until(async () => !(await p.locator('.brought').count()))
    await bar(p, 'give me the briefing')
    await spoken(p)
    const seen = []; const covers = []; let up = 0; let arrow = 0
    const next = p.locator('.says-do').last().getByRole('button', { name: 'Next' })
    for (let i = 0; i < 9 && await next.waitFor({ timeout: 2500 }).then(() => true, () => false); i++) {
      const was = await says(p).innerText()
      if (!i) { await next.focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab') }
      await p.keyboard.press('Enter')
      await until(async () => (await says(p).innerText().catch(() => was)) !== was, 3000)
      await p.waitForTimeout(1500)
      const w = await lit(p); if (w) seen.push(w)
      if (await p.locator('.buddy-arrow:not([hidden])').count()) arrow++
      if (await p.locator('.buddy[data-up]:not([data-mood=leap])').count()) { up++; const u = await under(p); covers.push(...u.out) }
      if (w) await shot(p, `talk-${name}-${w}`)
    }
    const end = p.locator('.says-do').last().getByRole('button', { name: 'Thanks' }); await end.click({ timeout: 3000 }).catch(() => {})
    check(`the day is read out with the keyboard, ${name}`, seen.length > 0, `lit ${seen.join(', ')}`)
    return { seen, covers, up, arrow, dark: await until(async () => !(await lit(p)) && !(await p.locator('.says').count()), 4000) }
  }
  const busy = async () => {
  // Without a graphics card the 2D look is the one that keeps up.
  const t = await open({ viewport: { width: 1360, height: 900 } }, true)
  await bar(t, 'switch to 2d')
  const a = await day(t, '2d')
  check('it goes to what it talks about and covers nothing there', a.up + a.arrow > 0 && !a.covers.length && a.dark, `${a.up} times on a widget, ${a.arrow} times with an arrow. ${a.covers.slice(0, 2).join(', ')}`)
  check('and goes home afterwards', await until(async () => !(await t.locator('.buddy[data-up]').count()), 6000))
  // Quiet for an hour, and the way out of it.
  // The briefing can end while a signal is arriving. The buddy ignores
  // pokes while carrying one, even before the arrival animation starts.
  const hello = t.locator('.buddy:not([data-up]) > .buddy-touch:has(~ .buddy-card.small:empty)')
  await hello.waitFor()
  await hello.press('Enter')
  const hush = t.getByRole('button', { name: 'Hush for an hour', exact: true })
  await hush.waitFor(); await shot(t, 'talk-poked')
  await hush.click()
  const mark = t.getByRole('button', { name: /is quiet until .* talk again/ })
  check('hush shows on the buddy', await mark.waitFor({ timeout: 3000 }).then(() => true, () => false)); await shot(t, 'talk-hush')
  await mark.click(); check('and one press ends it', await until(async () => !(await mark.count()), 3000))
  // Each habit has a switch of its own.
  await t.keyboard.press('Control+,').catch(() => {}); if (!(await t.locator('dialog[open]').count())) await fromMenu(t, 'Settings')
  const d = t.locator('dialog[open]'); await d.getByRole('tab', { name: 'Buddy' }).or(d.getByRole('button', { name: 'Buddy', exact: true })).first().click()
  await d.getByRole('switch', { name: 'Points at widgets' }).click(); await t.waitForTimeout(400); await shot(t, 'talk-settings')
  await t.keyboard.press('Escape'); await t.waitForTimeout(400); await bar(t, 'give me the briefing'); await spoken(t)
  await t.locator('.says-do').last().getByRole('button', { name: 'Next' }).click(); await t.waitForTimeout(1200)
  check('with pointing off nothing lights up', !(await lit(t)) && !(await t.locator('.buddy[data-up]').count())); await t.keyboard.press('Escape')
  await t.context().close()
  }
  const calm = async () => {
  // Left alone it goes and sits somewhere after a while, if there is open page above a widget. Between full rows there is not.
  const s = await open({ viewport: { width: 1360, height: 900 } }, true)
  await bar(s, 'switch to 2d'); await s.waitForTimeout(600); await s.clock.install({ time: new Date().setHours(15, 10, 0, 0) }); await s.reload(); await s.locator('.buddy').waitFor({ timeout: 20000 })
  await s.addStyleTag({ content: '.board { padding-top: 190px }' })
  await until(async () => !(await s.locator('.brought').count())); await s.waitForTimeout(4500)
  let sat = false
  // It may have something to say first, and a slow computer takes its time over a jump.
  for (let i = 0; i < 6 && !sat; i++) { await s.mouse.move(500 + i, 300); await s.clock.fastForward(80_000); if (await until(async () => !!(await s.locator('.buddy[data-up]').count()), 4000)) sat = await until(async () => !!(await s.locator('.buddy[data-up]:not([data-mood=leap])').count()), 15000) }
  await s.waitForTimeout(900); const u = await under(s); u.out.push(...await infront(s)); await shot(s, 'talk-sits')
  check('it sits on a widget now and then, and covers nothing', sat && !u.out.length, u.out.slice(0, 3).join(', '))
  // The other way is to peek from behind one. The part that is cut off is not in the way of a click either.
  await s.evaluate(() => { Math.random = () => 0.1 }); let peeks = null
  for (let i = 0; i < 9 && !peeks; i++) { await s.mouse.move(500 + i, 320); await s.clock.fastForward(80_000); peeks = await until(() => s.evaluate(() => [...document.querySelectorAll('.buddy *')].some((n) => /^inset/.test(n.style?.clipPath ?? ''))), 5000) }
  await s.waitForTimeout(1200); const v = await under(s); v.out.push(...await infront(s)); await shot(s, 'talk-peeks')
  const blocked = await s.evaluate(() => { const r = document.querySelector('.buddy').getBoundingClientRect(); return [...document.querySelectorAll('.board input, .board button')].flatMap((n) => { const q = n.getBoundingClientRect(), x = Math.min(q.right, r.right) - 4, y = Math.min(q.bottom, r.bottom) - 3; if (x < Math.max(q.left, r.left) || y < Math.max(q.top, r.top)) return []; const top = document.elementFromPoint(x, y); return top?.closest('.buddy') ? [n.getAttribute('aria-label') ?? n.textContent] : [] }) })
  check('it peeks over one too, and leaves what is below free', !!peeks && !v.out.length && !blocked.length, `${v.out.slice(0, 3).join(', ')} ${blocked.join(', ')}`)
  await s.context().close()
  // Nothing moves for somebody who asked for that, and the light still shows which widget is meant.
  const r = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  const b = await day(r, '3d')
  check('with reduced motion the widget lights up and nothing travels', !b.up && !b.arrow && b.dark)
  // A rule that brings a signal and says something as well: the words wait for the card.
  await r.evaluate(() => new Promise((ok) => { const q = indexedDB.open(localStorage.getItem('pharos:demo') ? 'pharos-demo:state' : 'pharos:state'); q.onsuccess = () => { const x = q.result.transaction('stores', 'readwrite'); x.objectStore('stores').put({ rev: 'x', version: 0, state: { ran: {}, rules: [{ id: 'hi', name: 'Hello', on: true, when: { type: 'open' }, then: [{ type: 'say', text: 'The kettle is on' }, { type: 'notify', title: 'Welcome aboard', priority: 'high' }] }] } }, 'rules'); x.oncomplete = () => { q.result.close(); ok() } } }))
  // The page itself writes down what the buddy holds and says. Words are gone after a few seconds, and on a slow machine a look from outside can come too late.
  await r.addInitScript(() => { const seen = (window.seen = []); new MutationObserver(() => { const x = [...document.querySelectorAll('.brought, .says')].map((e) => `${e.classList[0]}: ${e.innerText.replace(/\s+/g, ' ').slice(0, 50)}`).join(' + '); if (x !== seen.at(-1)) seen.push(x) }).observe(document, { subtree: true, childList: true, characterData: true }) })
  await r.goto(`http://localhost:${PORT}/icon-512.png`); await r.goto(`http://localhost:${PORT}/`)
  const heard = () => r.evaluate(() => window.seen); const at = (l, what) => l.findIndex((x) => x.includes(what))
  await until(async () => { if (at(await heard(), 'The kettle is on') >= 0) return true; const x = r.locator('.brought').getByRole('button', { name: /^(Dismiss|Close|Got it)/ }).first(); if (await x.count()) await x.click({ timeout: 4000 }).catch(() => {}); return false }, 60_000)
  const all = await heard(), card = at(all, 'Welcome aboard'), words = all.findLastIndex((x) => x.includes('The kettle is on'))
  check('what a rule wants said waits for the signal in its hand', card >= 0 && words > card && !all.some((x) => x.includes('brought') && x.includes('The kettle is on')), card >= 0 && words > card ? '' : all.join(' > ').slice(0, 400))
  await r.context().close()
  // On a phone the widget is often further down. It asks before it goes there.
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, true)
  await m.locator('.buddy').waitFor({ timeout: 20000 })
  // It brings a signal first, a moment after it is there, and does not chat with one in its hand.
  await m.locator('.brought').first().waitFor({ timeout: 8000 }).catch(() => {}); await until(async () => !(await m.locator('.brought').count()), 20_000)
  await m.locator('.buddy-touch').tap(); await m.getByRole('button', { name: /^(My day|How was my day)/ }).tap(); await m.locator('.says-do').last().getByRole('button', { name: 'Next' }).tap({ timeout: 5000 })
  const show = m.getByRole('button', { name: 'Show me' }); const y = await m.evaluate(() => scrollY)
  check('on a phone it offers to go to the widget', await show.waitFor({ timeout: 5000 }).then(() => true, () => false)); await shot(m, 'talk-phone')
  await show.tap(); check('and then lights it up', await until(async () => !!(await lit(m)), 3000) && (await m.evaluate(() => scrollY)) !== y); await m.waitForTimeout(500); await shot(m, 'talk-phone-shown')
  await m.context().close()
  }
  await Promise.all([busy(), calm()])
}
/** Connections: a web service that is made up here, set up by hand, seen in two tabs, given a wrong key, and cut off again. */
async function signin() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  const c = p.context()
  p.setDefaultTimeout(9000)
  try {
    let proof, access, gmail, refuse = false, school = '', asked = ''
    const origin = `http://localhost:${PORT}`
    await c.route((u) => u.hostname === '127.0.0.1' && u.port === String(PORT) && /^\/signin\.(html|js)$/.test(u.pathname), (r) => r.continue())
    await c.route((u) => ['accounts.spotify.com', 'accounts.google.com', 'api.spotify.com', 'gmail.googleapis.com'].includes(u.hostname), async (r) => {
      const req = r.request(), u = new URL(req.url())
      const headers = { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'Authorization, Content-Type' }
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers })
      if (u.pathname === '/authorize' || u.pathname === '/o/oauth2/v2/auth') {
        const q = u.searchParams
        const google = u.hostname === 'accounts.google.com'
        const back = q.get('redirect_uri')
        check('the redirect matches the setup screen', back === (google ? origin : `http://127.0.0.1:${PORT}`) + '/signin.html')
        if (google) asked = q.get('client_id')
        if (google) check('Google asks only to read mail', q.get('response_type') === 'token' && q.get('scope') === 'https://www.googleapis.com/auth/gmail.readonly')
        else proof = q.get('code_challenge_method') === 'S256' && q.get('code_challenge')
        const answer = refuse ? 'error=access_denied' : google ? `access_token=web-test-mail${school}&expires_in=3600` : 'code=allowed'
        const url = back + (google ? '#' : '?') + answer + '&state=' + encodeURIComponent(q.get('state'))
        return r.fulfill({ contentType: 'text/html', body: `<a href="${url}">Continue</a>` })
      }
      if (u.pathname === '/api/token') {
        const q = new URLSearchParams(req.postData())
        const { createHash } = await import('node:crypto')
        check('the code and verifier match', q.get('code') === 'allowed' && createHash('sha256').update(q.get('code_verifier')).digest('base64url') === proof && !q.has('client_secret'))
        return r.fulfill({ headers, json: { access_token: 'web-test-player', refresh_token: 'web-test-refresh', expires_in: 3600 } })
      }
      if (u.pathname === '/v1/me/player') {
        access = req.headers().authorization
        return r.fulfill({ headers, json: { item: { name: 'Night crossing', artists: [{ name: 'Ferries' }], duration_ms: 123000 }, is_playing: true, progress_ms: 2000, device: { name: 'Kitchen', supports_volume: true, volume_percent: 50 } } })
      }
      if (u.pathname.endsWith('/messages')) {
        gmail = req.headers().authorization
        const box = u.searchParams.get('q')
        return r.fulfill({ headers, json: box === 'in:sent' ? { resultSizeEstimate: 0 } : { messages: [{ id: box === 'in:drafts' ? 'dft' : 'abc' }] } })
      }
      const second = req.headers().authorization === 'Bearer web-test-mail-school'
      if (u.pathname.endsWith('/profile')) return r.fulfill({ headers, json: { emailAddress: second ? 'sam@school.example' : 'sam@home.example' } })
      if (u.pathname.endsWith('/messages/dft')) return r.fulfill({ headers, json: { internalDate: '1700000000000', labelIds: ['DRAFT'], payload: { headers: [{ name: 'To', value: 'Ines <ines@home.example>' }, { name: 'Subject', value: 'Unfinished plans' }] } } })
      if (u.pathname.endsWith('/messages/abc')) return r.fulfill({ headers, json: { internalDate: '1700000000000', labelIds: ['UNREAD'], payload: { headers: [{ name: 'From', value: 'Ines' }, { name: 'Subject', value: second ? 'Your grade is in' : 'See you soon' }] } } })
      return r.abort()
    })
    await p.getByRole('button', { name: /^(Skip|Start fresh)/ }).first().click()
    await fromMenu(p, 'Looks')
    await p.getByRole('radio', { name: /Alexandria/ }).click()
    await p.keyboard.press('Escape')
    await fromMenu(p, 'Settings')
    await p.getByRole('radio', { name: '2D', exact: true }).click()
    await p.getByRole('tab', { name: /Connections/ }).or(p.getByRole('button', { name: 'Connections' })).first().click()
    const sheet = p.locator('dialog.connect')
    const popup = async () => {
      const tab = p.waitForEvent('popup')
      await sheet.getByRole('button', { name: /^Sign in/ }).click()
      const w = await tab
      await w.getByText('Continue').waitFor({ timeout: 5000 })
      return w
    }
    const stored = () => p.evaluate(() => [localStorage, sessionStorage].map((s) => JSON.stringify({ ...s })))
    await p.locator('.sources button').filter({ hasText: 'Spotify' }).click()
    await advanced(sheet); await sheet.getByLabel('Client ID').fill('sample-client')
    await c.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
    await sheet.getByRole('button', { name: /^Copy( Redirect URI)?$/ }).click()
    check('Copy puts the exact redirect on the clipboard', await p.evaluate(() => navigator.clipboard.readText()) === `http://127.0.0.1:${PORT}/signin.html`)
    await sheet.getByRole('checkbox').uncheck()
    await shot(p, 'signin-spotify')
    await p.evaluate(() => { window.savedOpen = window.open; window.open = () => null })
    await sheet.getByRole('button', { name: 'Sign in' }).click()
    await sheet.getByText(/blocked the pop-up/).waitFor()
    await p.evaluate(() => { window.open = window.savedOpen; delete window.savedOpen })
    const closed = await popup()
    await closed.close()
    await sheet.getByText(/window closed/).waitFor()
    check('closing the popup saves nothing', !(await stored()).join('').includes('web-test-'))
    const spotify = await popup()
    await spotify.getByText('Continue').click()
    await sheet.waitFor({ state: 'detached' })
    const row = p.locator('.link-row').filter({ hasText: 'Spotify' })
    check('signed in and tested playback', access === 'Bearer web-test-player' && (await row.innerText()).includes('Night crossing'))
    const [disk, tab] = await stored()
    check('the tab alone remembers the player', !disk.includes('web-test-') && tab.includes('web-test-refresh'))
    await row.locator('.link-open').click()
    const cancelled = await popup()
    const other = await c.newPage()
    other.setDefaultTimeout(12000)
    await other.goto(origin + '/')
    await fromMenu(other, 'Settings')
    await other.getByRole('tab', { name: /Connections/ }).or(other.getByRole('button', { name: 'Connections' })).first().click()
    await other.getByRole('button', { name: 'Open Spotify', exact: true }).click()
    await other.getByRole('button', { name: 'Sign in again' }).click()
    await other.getByText(/open in another tab/).waitFor()
    check('a second tab cannot replace an active sign-in', !(await other.evaluate(() => JSON.stringify({ ...sessionStorage }))).includes('web-test-refresh'))
    await other.close()
    await p.bringToFront()
    await sheet.getByRole('button', { name: 'Cancel', exact: true }).click()
    await sheet.getByText(/was cancelled/).waitFor()
    check('cancel closes the popup and keeps the old sign-in', cancelled.isClosed() && (await stored())[1].includes('web-test-refresh'))
    refuse = true
    const denied = await popup()
    await denied.getByText('Continue').click()
    await sheet.getByText(/Access was refused/).waitFor()
    check('a refusal leaves the old sign-in', (await stored())[1].includes('web-test-refresh'))
    refuse = false
    await sheet.getByRole('button', { name: 'Disconnect' }).click()
    await p.getByRole('button', { name: 'Disconnect' }).last().click()
    await sheet.waitFor({ state: 'detached' })
    check('disconnect forgets the tokens', !(await stored()).join('').includes('web-test-'))
    check('the service worker is active', await until(() => p.evaluate(() => !!navigator.serviceWorker.controller)))
    await p.locator('.sources button').filter({ hasText: 'Gmail' }).click()
    check('Google needs nothing but the sign-in', !(await sheet.getByLabel('Client ID').count()) && await sheet.getByRole('button', { name: 'Sign in with Google' }).isEnabled()); await shot(p, 'signin-easy')
    await p.setViewportSize({ width: 390, height: 844 })
    const warning = sheet.getByText(/Advanced, then Go to cardin-ia.github.io/)
    check('Gmail explains testing and fits a phone', await sheet.getByText(/added as test users/).isVisible() &&
      await warning.isVisible() && await warning.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= 390))
    await advanced(sheet); await sheet.getByRole('button', { name: 'Use an app registration of my own' }).click()
    await sheet.getByLabel('Client ID').fill('sample.apps.googleusercontent.com')
    await sheet.getByRole('checkbox').check()
    await p.setViewportSize({ width: 390, height: 844 })
    await shot(p, 'signin-gmail')
    const mail = await popup()
    await mail.getByText('Continue').click()
    await sheet.waitFor({ state: 'detached' })
    check('Gmail reads metadata and remembers the browser choice', gmail === 'Bearer web-test-mail' && (await stored())[0].includes('web-test-mail') && (await p.locator('.link-row').innerText()).includes('1 unread'))
    // A second account, with the same client.
    school = '-school'
    await p.setViewportSize({ width: 1360, height: 900 })
    await p.locator('.sources button').filter({ hasText: 'Gmail' }).click()
    await sheet.getByLabel('Name', { exact: true }).fill('School'); await sheet.getByRole('checkbox').check()
    const more = await popup(); await more.getByText('Continue').click(); await sheet.waitFor({ state: 'detached' })
    check('the simple sign-in goes out as Pharos', /^\d+-\w+\.apps\.googleusercontent\.com$/.test(asked))
    check('both accounts are connected, each with its own sign-in', await p.locator('.link-row').count() === 2 && /web-test-mail"/.test((await stored())[0].replaceAll('\\', '')) && (await stored())[0].includes('web-test-mail-school'))
    await p.keyboard.press('Escape')
    const put = async () => { await p.getByRole('button', { name: 'Edit layout' }).click(); await p.getByRole('button', { name: 'Add a widget' }).click(); await p.getByLabel('Find a widget').fill('mail'); await p.locator('.picker button').filter({ hasText: 'Inbox, sent and drafts, from' }).first().click(); await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Done', exact: true }).click() }
    await put(); const cards = p.locator('.card.w-mail'); await cards.first().scrollIntoViewIfNeeded()
    check('one Mail widget is split by account', await until(async () => (await cards.first().locator('section').count()) === 2) && /See you soon/.test(await cards.first().getByRole('region', { name: 'sam@home.example' }).innerText()) && /grade is in/.test(await cards.first().getByRole('region', { name: 'School' }).innerText()))
    await shot(p, 'mail-split')
    const tabs = cards.first().getByRole('group', { name: 'Which mail' })
    await tabs.getByRole('button', { name: 'Drafts' }).click(); check('its tabs show drafts apart from the inbox', await until(async () => /Unfinished plans/.test(await cards.first().innerText()) && !/See you soon/.test(await cards.first().innerText()))); await shot(p, 'mail-drafts')
    await tabs.getByRole('button', { name: 'Inbox' }).click()
    await put(); await p.getByRole('button', { name: 'Edit layout' }).click(); await cards.nth(1).getByRole('button', { name: /^Options for/ }).click(); await p.getByRole('menuitem', { name: 'Change this widget' }).click()
    await p.locator('dialog[open]').getByRole('radiogroup', { name: 'From' }).getByRole('radio', { name: 'School' }).or(p.locator('dialog[open] select[aria-label="From"]')).first().waitFor(); const from = p.locator('dialog[open] select[aria-label="From"]'); if (await from.count()) await from.selectOption({ label: 'School' }); else await p.locator('dialog[open]').getByRole('radio', { name: 'School' }).click(); await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Done', exact: true }).click()
    check('and another one shows a single account', await until(async () => { const s = await cards.nth(1).innerText(); return /grade is in/.test(s) && !/See you soon/.test(s) })); await shot(p, 'mail-one')
    check('tokens stay out of the interface', !(await p.locator('body').innerText()).includes('web-test-'))
  } finally { await c.close() }
}

/** The player, with a made-up Spotify and a made-up library of lyrics. */
async function music() {
  const p = await open({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }); const c = p.context(); p.setDefaultTimeout(9000)
  const songs = [['Night crossing', 120e3], ['Second boat', 90e3]]; let at = { song: 0, playing: true, from: 20e3, since: Date.now(), volume: 50 }; const sent = []; let words = 0; let allowed = true
  const place = () => at.from + (at.playing ? Date.now() - at.since : 0); const move = (o) => { at = { ...at, from: place(), since: Date.now(), ...o } }
  await c.route((u) => u.hostname === '127.0.0.1' && /^\/signin\.(html|js)$/.test(u.pathname), (r) => r.continue())
  await c.route((u) => ['accounts.spotify.com', 'api.spotify.com', 'lrclib.net'].includes(u.hostname), async (r) => {
    const q = r.request(); const u = new URL(q.url()); const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, Lrclib-Client', 'access-control-allow-methods': 'GET, PUT, POST' }
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers })
    if (u.hostname === 'lrclib.net') { words++; return u.searchParams.get('track_name') === 'Night crossing' ? r.fulfill({ headers, json: { instrumental: false, plainLyrics: 'x', syncedLyrics: '[00:01.00]Harbor behind us\n[00:15.00]Lamps on the water\n[01:00.00]Morning ahead' } }) : r.fulfill({ status: 404, headers, json: { statusCode: 404 } }) }
    if (u.pathname === '/authorize') return r.fulfill({ contentType: 'text/html', body: `<a href="${u.searchParams.get('redirect_uri')}?code=yes&state=${encodeURIComponent(u.searchParams.get('state'))}">Continue</a>` })
    if (u.pathname === '/api/token') return r.fulfill({ headers, json: { access_token: 'made-up-player', refresh_token: 'made-up-refresh', expires_in: 3600 } })
    if (q.method() !== 'GET') {
      sent.push(u.pathname.split('/').pop() + u.search); if (!allowed) return r.fulfill({ status: 403, headers, body: '' })
      const n = +(u.search.split('=')[1] ?? 0)
      if (/pause$/.test(u.pathname)) move({ playing: false }); if (/play$/.test(u.pathname)) move({ playing: true }); if (/seek$/.test(u.pathname)) move({ from: n }); if (/volume$/.test(u.pathname)) move({ volume: n }); if (/next$/.test(u.pathname)) move({ song: 1, from: 0 }); if (/previous$/.test(u.pathname)) move({ song: 0, from: 0 })
      return r.fulfill({ status: 204, headers })
    }
    const [name, duration_ms] = songs[at.song]
    return r.fulfill({ headers, json: { item: { name, artists: [{ name: 'Ferries' }], duration_ms, album: { name: 'Tides', images: [{ url: `data:nothing` }] }, external_urls: { spotify: 'https://open.spotify.com/track/1' } }, is_playing: at.playing, progress_ms: Math.round(place()), device: { name: 'Kitchen', supports_volume: true, volume_percent: at.volume } } })
  })
  await p.getByRole('button', { name: /^(Skip|Start fresh)/ }).first().click()
  const command = async (q) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(q); await p.waitForTimeout(400); await p.keyboard.press('Enter') }
  await command('add a widget'); await p.getByLabel('Find a widget').fill('now playing'); await p.locator('.picker button').first().click(); await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' })
  const card = p.locator('.card.w-media'); await p.getByRole('button', { name: 'Done' }).last().click(); await card.locator('.handle').first().waitFor({ state: 'detached' }).catch(() => {}); await card.getByRole('button', { name: 'Connect Spotify' }).click()
  const sheet = p.locator('dialog.connect'); await advanced(sheet); await sheet.getByLabel('Client ID').fill('sample-client'); const pop = p.waitForEvent('popup'); await sheet.getByRole('button', { name: /^Sign in/ }).click(); await (await pop).getByText('Continue').click(); await sheet.waitFor({ state: 'detached' })
  check('the song is there, with where it plays', await card.getByText('Night crossing').waitFor().then(() => true, () => false) && (await card.innerText()).includes('on Kitchen')); await card.scrollIntoViewIfNeeded(); await shot(p, 'music')
  await card.getByRole('button', { name: 'Pause' }).click(); check('pause turns into play', await card.getByRole('button', { name: 'Play', exact: true }).waitFor().then(() => true, () => false) && sent[0] === 'pause')
  const far = card.getByRole('slider', { name: 'Place in the song' }); await far.focus(); await p.keyboard.press('End'); check('the place can be moved with keys', await until(() => sent.includes('seek?position_ms=120000')) && await until(async () => (await far.inputValue()) === '120000'))
  move({ from: 20e3 }); await card.getByRole('button', { name: 'Volume' }).click(); const loud = card.getByRole('slider', { name: 'Volume' }); check('the volume is the real one', await loud.inputValue() === '50')
  await loud.focus(); await p.keyboard.press('Home'); check('and can be changed', await until(() => at.volume === 0) && await until(async () => (await loud.inputValue()) === '0'))
  await card.getByRole('button', { name: 'Play', exact: true }).click(); await card.getByRole('button', { name: 'Pause' }).waitFor()
  await card.getByRole('button', { name: 'Lyrics' }).click(); check('no lyrics are asked for before that is allowed', words === 0 && await card.getByRole('button', { name: 'Look up lyrics' }).isVisible()); await shot(p, 'music-ask')
  await card.getByRole('button', { name: 'Look up lyrics' }).click(); const now = card.locator('[data-now]'); check('they follow the song', await until(async () => (await now.count()) === 1 && (await now.innerText()) === 'Lamps on the water')); await shot(p, 'music-lyrics')
  await card.getByRole('button', { name: 'Morning ahead' }).click(); check('a line jumps to its place', await until(() => sent.includes('seek?position_ms=60000')) && await until(async () => (await now.innerText()) === 'Morning ahead'))
  await card.getByRole('button', { name: 'Next' }).click(); check('the next song has none, and that is said', await card.getByText('There are no lyrics for this one.').waitFor().then(() => true, () => false))
  await command('show the mini player'); const bar = p.locator('.mini'); check('the mini player has the same song, from the same account', await bar.getByText('Second boat').waitFor().then(() => true, () => false)); await bar.getByRole('button', { name: 'Previous' }).click(); check('and its buttons reach it', await until(async () => sent.at(-1).startsWith('previous') || sent.at(-1).startsWith('seek')))
  await bar.getByRole('button', { name: 'Put the mini player away' }).click()
  allowed = false; await card.getByRole('button', { name: 'Pause' }).click(); const told = await p.getByText(/Control needs Spotify Premium/).first().waitFor().then(() => true, () => false); await shot(p, 'music-no'); check('a refusal is told, and the button keeps the truth', told && await card.getByRole('button', { name: 'Pause' }).isVisible())
  await c.close()
}

async function connect() {
  const c = await browser.newContext({ viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' })
  let asked = [], knots = 14
  await c.route((u) => u.hostname !== 'localhost', (r) => {
    const q = r.request(); if (q.url() !== 'https://api.example.com/wind') return r.abort()
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors })
    const key = q.headers()['x-key']; asked.push(key)
    return key === 'the-right-key' ? r.fulfill({ status: 200, headers: cors, json: { place: 'Gull Point', knots, sent: key } }) : r.fulfill({ status: 401, headers: cors, body: 'no' })
  })
  const tab = async () => { const p = await c.newPage(); p.setDefaultTimeout(20_000); p.on('pageerror', (e) => problems.push(e.message)); await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('.stage'); return p }
  const p = await tab()
  await p.getByRole('button', { name: /^(Skip|Start fresh)/ }).first().click()
  const command = async (q) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(q); await p.waitForTimeout(400); await p.keyboard.press('Enter') }
  const sheet = p.locator('dialog.connect'); const fields = async (key) => { await sheet.getByLabel('Key', { exact: true }).fill(key) }
  const settings = async () => { await fromMenu(p, 'Settings'); await p.getByRole('tab', { name: /Connections/ }).or(p.getByRole('button', { name: 'Connections' })).first().click() }
  await settings(); await p.getByRole('button', { name: /^Any web service/ }).click()
  await sheet.getByLabel('Address', { exact: true }).fill('https://api.example.com/wind'); await sheet.getByLabel('Name of the header').fill('X-Key'); await sheet.getByLabel('What goes before the key').fill('')
  await fields('a-wrong-key'); await sheet.getByRole('button', { name: 'Test and connect' }).click()
  check('a wrong key is said to be wrong', await sheet.getByText('did not accept the key').waitFor().then(() => true, () => false)); await shot(p, 'connect-wrong')
  check('and nothing of it is kept', !(await p.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes('a-wrong-key'))))
  await fields('the-right-key'); await sheet.getByRole('button', { name: 'Test and connect' }).click(); await sheet.waitFor({ state: 'detached' })
  const row = p.locator('.link-row'); check('the right one connects, and says what it found', await row.getByText(/Found 3 fields/).waitFor().then(() => true, () => false)); await shot(p, 'connect-list')
  // A bad key typed later does not break what works.
  await row.locator('.link-open').click(); await fields('another-wrong'); await sheet.getByRole('button', { name: 'Test and save' }).click(); await sheet.getByText('did not accept the key').waitFor(); await p.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' })
  asked = []; await row.locator('.link-open').click(); await sheet.getByRole('button', { name: 'Check now' }).click(); check('a wrong key later leaves the good one in place', await until(() => asked.length > 0) && asked[0] === 'the-right-key'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape')
  await until(async () => { if (!(await p.locator('dialog[open]').count())) return true; await p.keyboard.press('Escape'); return false })
  await command('add a widget'); await shot(p, 'connect-add'); await p.getByLabel('Find a widget').fill('my data'); await p.locator('.picker button').first().click(); await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' })
  const widget = (x) => x.locator('.card, .widget').filter({ hasText: 'Gull Point' }).first()
  check('its widget shows what came back', await widget(p).waitFor().then(() => true, () => false)); check('without the key that was repeated in it', !(await p.locator('body').innerText()).includes('the-right-key')); await shot(p, 'connect-widget')
  // Two tabs opened at the same moment ask once between them.
  // A machine with a busy disk takes a moment to write the new widget down, and a page closed before that never had it.
  check('the new widget is saved', await until(() => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('pharos:state'); r.onsuccess = () => { const q = r.result.transaction('stores').objectStore('stores').get('layout'); q.onsuccess = () => { r.result.close(); ok(JSON.stringify(q.result ?? '').includes('"mydata"')) } } }))))
  await p.close(); asked = []; knots = 22; const [a, b] = await Promise.all([tab(), tab()])
  check('two tabs both show it', (await Promise.all([a, b].map(async (x) => { await x.bringToFront(); return widget(x).waitFor().then(() => true, () => false) }))).every(Boolean)); check('and ask once between them', asked.length === 1, `${asked.length} times`)
  // Cut off in one, gone in the other.
  await a.bringToFront(); await fromMenu(a, 'Settings'); await a.getByRole('tab', { name: /Connections/ }).or(a.getByRole('button', { name: 'Connections' })).first().click(); await a.locator('.link-open').click(); await a.locator('dialog.connect').getByRole('button', { name: 'Disconnect' }).click(); await a.getByRole('button', { name: 'Disconnect' }).last().click()
  check('disconnecting empties the other tab as well, and deletes the key', await until(async () => !(await b.locator('body').innerText()).includes('Gull Point')) && !(await b.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes('the-right-key'))))
  await c.close()
}
/** Modes that hold what somebody puts in them, and the window that stays on top of other tabs. */
async function modes() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  const c = p.context()
  /** The page inside the floating window. The window itself is empty but for a frame. */
  const out = async () => { let f = null; await until(async () => { for (const w of c.pages()) { if (w === p) continue; f = w.frames().find((x) => x.url().includes('role=pop')); if (f && (await f.locator('.pop-main').count().catch(() => 0))) return true } f = null; return false }); return f }
  const outShot = async (n) => { const w = c.pages().find((x) => x !== p); if (w) { await w.setViewportSize({ width: 460, height: 600 }).catch(() => {}); await w.waitForTimeout(500); await shot(w, n) } }
  const none = () => until(async () => c.pages().length === 1)
  const command = async (q) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(q); await p.waitForTimeout(350); await p.keyboard.press('Enter') }
  const mode = async (name) => { await p.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click(); await p.getByRole('menuitemradio', { name: new RegExp(`^${name}`) }).click() }
  const drawer = p.locator('dialog.contents')
  const rows = () => drawer.locator('.part-rows li[data-part] b').allInnerTexts()

  // The island and the dock are as they were until somebody changes them.
  await p.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click(); await p.getByRole('menuitem', { name: /What is in each mode/ }).click(); await drawer.waitFor()
  check('the island starts with what it always had', (await rows()).join() === 'Focus timer,Quiet button,Commands,Dashboard,What is next,Deck buttons,Signals', (await rows()).join())
  await drawer.getByLabel('Find something to add').fill('world clock'); await drawer.locator('.gallery .see-in .card').first().waitFor()
  check('what can be added is shown as it looks, and cannot be pressed there', await drawer.locator('.gallery .see').first().evaluate((e) => e.inert && e.querySelector('.card').getBoundingClientRect().width <= e.getBoundingClientRect().width + 1))
  await drawer.getByLabel('Find something to add').fill('scratch'); await drawer.locator('.picker button').first().click()
  await drawer.getByLabel('Find something to add').fill('tasks'); await drawer.locator('.picker button', { hasText: 'A list that' }).click()
  await drawer.getByLabel('Find something to add').fill('')
  await drawer.getByRole('radiogroup', { name: 'Size of Tasks' }).getByRole('radio', { name: 'S' }).click()
  await drawer.getByRole('button', { name: 'Take Quiet button out' }).click()
  const grip = drawer.getByRole('button', { name: /^Move Tasks/ }); await grip.focus(); for (let i = 0; i < 6; i++) { await p.keyboard.press('ArrowUp'); await p.waitForTimeout(60) }
  check('widgets go in, move and come out', /^Focus timer,Tasks|^Tasks/.test((await rows()).join()) && !(await rows()).includes('Quiet button'), (await rows()).join())
  const wanted = (await rows()).join()
  await drawer.getByRole('button', { name: /^Undo/ }).click(); check('a step can be undone', (await rows()).join() !== wanted); await drawer.getByRole('button', { name: /^Redo/ }).click(); check('and done again', (await rows()).join() === wanted)
  await shot(p, 'contents')
  await drawer.getByRole('radio', { name: 'Side dock' }).click(); await drawer.getByLabel('Find something to add').fill('notes'); await drawer.locator('.picker button', { hasText: 'Quick colored' }).click()
  check('each mode has its own', !(await rows()).includes('Tasks') && (await rows()).includes('Notes'), (await rows()).join())
  // At the limit nothing can be added, and nothing says it was.
  await drawer.getByRole('radio', { name: 'Minimal' }).click(); const add = drawer.locator('.picker button', { has: p.getByText('Notes', { exact: true }) })
  for (let i = 0; i < 40 && await add.isEnabled(); i++) await add.click()
  check('a full mode says so and takes nothing more', (await rows()).length === 40 && await add.isDisabled() && await drawer.getByText('This mode is full.').isVisible(), `${(await rows()).length} in it`); await drawer.getByText('This mode is full.').scrollIntoViewIfNeeded(); await shot(p, 'contents-full')
  await drawer.getByRole('button', { name: 'Start over' }).click(); check('and has room again after that', await add.isEnabled())
  await drawer.getByRole('button', { name: 'Done' }).click()

  // Picking the island is a click, so it opens in its own window at once.
  await mode('Island')
  let f = await out()
  check('the island opens in a window of its own', !!f)
  check('with the widgets that were put in it', await f.locator('.w-tasks').waitFor({ timeout: 8000 }).then(() => true, () => false) && await f.locator('.w-scratchpad').count() === 1)
  await outShot('pop-island'); await shot(p, 'mode-island-out')
  check('the tab says where it is, and keeps the dashboard', await p.getByText('The island is in its own window').isVisible() && await p.locator('.board .card').count() > 3)
  // Both are the same thing: what is typed in one shows in the other.
  await f.getByLabel(/Scratch/i).locator('textarea').or(f.locator('.w-scratchpad textarea')).first().fill('Written in the small window'); await p.waitForTimeout(700)
  await p.locator('.island-rest').click()
  check('what is written there shows in the tab', await until(() => p.locator('.island .w-scratchpad textarea').inputValue().then((v) => v === 'Written in the small window', () => false)))
  await shot(p, 'mode-island-open')
  await p.evaluate(() => { document.activeElement?.blur?.() })
  // Another theme reaches it, and a menu opens inside it and not in the tab.
  const ground = () => f.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--bg'))
  const was = await ground(); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
  await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('theme '); await p.waitForTimeout(300); await p.locator('.palette [cmdk-item]', { has: p.locator('.theme-dot') }).nth(3).click()
  check('a new theme reaches it', await until(async () => (await ground()) !== was))
  // A signal shows inside it.
  await command('send a test signal'); check('a signal shows inside it', await f.locator('.arrival').first().waitFor({ timeout: 6000 }).then(() => true, () => false)); await outShot('pop-signal')
  await f.locator('.arrival').first().getByRole('button', { name: 'Snooze' }).click(); check('and its menu opens there', await f.locator('.menu').isVisible() && !(await p.locator('.menu').count())); await p.waitForTimeout(100); await f.locator('.menu button').first().press('Escape')
  await p.getByRole('button', { name: 'Bring it back' }).click(); check('bringing it back closes the window', await none())

  // The dock: a widget opens next to it.
  await p.getByRole('button', { name: 'Dashboard' }).first().click(); await mode('Side dock'); f = await out(); check('the side dock pops out as well', !!f && await f.locator('.w-notes').waitFor({ timeout: 8000 }).then(() => true, () => false)); await outShot('pop-dock')
  await p.locator('.dock').getByRole('button', { name: 'Notes' }).click(); check('a widget in the dock opens next to it', await p.locator('.dock-fly .w-notes').isVisible()); await p.waitForTimeout(300); await shot(p, 'dock-widget'); await p.keyboard.press('Escape'); check('and Escape closes it', !(await p.locator('.dock-fly').count()))
  await p.locator('.way-back').getByRole('button', { name: 'Dashboard' }).click(); check('leaving the mode takes its window along', await none())

  // One widget, a page and the buddy.
  await command('pop out: this page'); f = await out(); check('a whole page pops out', !!f && await f.locator('.part-grid .card').count() > 5); await outShot('pop-page')
  await command('pop out: tasks'); check('one widget takes its place', await until(async () => { f = await out(); return c.pages().length === 2 && !!f && await f.locator('.card').count().catch(() => 0) === 1 && await f.locator('.w-tasks').count().catch(() => 0) === 1 })); await outShot('pop-widget')
  await command('pop out: deck'); check('the deck pops out with its buttons', await until(async () => { f = await out(); return !!f && await f.locator('.deck .key').count().catch(() => 0) > 3 })); await outShot('pop-deck')
  if (f) { await f.locator('.deck').getByRole('button', { name: 'Edit', exact: true }).click(); check('recording is not offered there, because the editor is in the tab', await f.locator('.deck').getByRole('button', { name: 'Done' }).isVisible() && !(await f.getByRole('button', { name: 'Record' }).count())) }
  await command('pop out: your buddy'); check('the buddy pops out and leaves the tab', await until(async () => { f = await out(); return !!f && await f.locator('.buddy').count().catch(() => 0) > 0 }, 20_000) && await until(async () => !(await p.locator('.buddy').count()))); await outShot('pop-buddy')
  await c.pages().find((x) => x !== p).close(); check('closed by hand, it comes back to the tab', await p.locator('.buddy').waitFor({ timeout: 20_000 }).then(() => true, () => false))

  // A player is never in two places.
  await p.getByRole('button', { name: 'Edit layout' }).click(); await p.getByRole('button', { name: 'Add a widget' }).click(); await p.getByLabel('Find a widget').fill('web player'); await p.locator('.picker button').first().click(); await p.keyboard.press('Escape'); await p.getByRole('button', { name: 'Done', exact: true }).click()
  const web = p.locator('.card.w-webpage'); await web.getByLabel('Address').fill('https://youtu.be/dQw4w9WgXcQ'); await web.getByLabel('Address').press('Enter'); await web.locator('iframe').waitFor()
  await web.getByRole('button', { name: 'Pop out' }).click(); f = await out()
  check('the player moves over', !!f && await f.locator('.w-webpage iframe').waitFor({ timeout: 8000 }).then(() => true, () => false) && await until(async () => !(await web.locator('iframe').count())))
  check('and the tab says so', await web.getByText('The player is in the pop-out').isVisible()); await web.scrollIntoViewIfNeeded(); await shot(p, 'player-out')
  await web.getByRole('button', { name: 'Bring it back' }).click(); check('it plays in the tab again', await none() && await web.locator('iframe').waitFor().then(() => true, () => false))
  await c.close()

  // A browser that draws nothing in it, and a page that does not load. Neither leaves an empty window behind. The copy kept for offline would step in, so it is off here.
  for (const [how, answer] of [['stays empty', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })], ['cannot load', (r) => r.abort()]]) {
    const e = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
    await e.route((u) => u.hostname !== 'localhost', (r) => r.abort()); await e.route(/role=pop/, answer); await e.addInitScript(() => { try { localStorage.setItem('pharos:demo', '1') } catch { /* A frame without storage. */ } })
    const q = await e.newPage(); await q.goto(`http://localhost:${PORT}/`); await q.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click(); await q.getByRole('menuitem', { name: /Pop out this page/ }).click()
    check(`a floating window that ${how} closes, and an ordinary one is offered`, await q.getByRole('button', { name: 'Use an ordinary window' }).waitFor({ timeout: 25_000 }).then(() => true, () => false) && await until(async () => e.pages().length === 1)); await e.close()
  }

  // Without the floating window it is an ordinary one, and says so once.
  const old = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await old.route((u) => u.hostname !== 'localhost', (r) => r.abort()); await old.addInitScript(() => { localStorage.setItem('pharos:demo', '1'); delete window.documentPictureInPicture })
  const q = await old.newPage(); q.on('pageerror', (e) => problems.push(e.message)); await q.goto(`http://localhost:${PORT}/`); await q.waitForSelector('.stage')
  await q.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click(); const [w] = await Promise.all([old.waitForEvent('page'), q.getByRole('menuitem', { name: /Pop out this page/ }).click()])
  check('elsewhere it is a normal window that says it cannot stay in front', await w.getByText('cannot keep a window in front').waitFor({ timeout: 8000 }).then(() => true, () => false)); await w.setViewportSize({ width: 460, height: 600 }); await w.waitForTimeout(500); await shot(w, 'pop-window')
  await w.getByRole('button', { name: 'Got it' }).click(); await w.reload(); await w.locator('.part-grid').waitFor(); check('and only says it once', !(await w.locator('.pop-note').count()))
  // Something with no room there opens in the tab it came from.
  await w.evaluate(() => 0); await old.close()

  // A phone: the same contents, on the page itself.
  const ph = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, true)
  await ph.evaluate(() => { delete window.documentPictureInPicture })
  await ph.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click(); await ph.getByRole('menuitemradio', { name: /^Island/ }).click(); await ph.locator('.pop-offer').waitFor(); await ph.waitForTimeout(400); await shot(ph, 'phone-island')
  check('on a phone nothing sticks out in island mode', await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await ph.getByRole('button', { name: 'Open it' }).click(); check('on a phone it opens on the page', await ph.locator('dialog.pop-here .island-do').waitFor({ timeout: 8000 }).then(() => true, () => false)); await ph.waitForTimeout(400); await shot(ph, 'phone-pop'); await ph.keyboard.press('Escape')
  await ph.locator('.island-rest').click(); await ph.waitForTimeout(400); check('and the open island fits the phone', await ph.evaluate(() => { const d = document.querySelector('.island .island-panel'); return d.scrollWidth <= d.clientWidth + 1 })); await shot(ph, 'phone-island-open'); await ph.keyboard.press('Escape')
  await ph.getByRole('button', { name: 'Choose what is in it' }).click(); await ph.locator('dialog.contents').waitFor(); await ph.waitForTimeout(400); await shot(ph, 'phone-contents')
  const small = await ph.locator('dialog.contents').locator('.part-rows button, footer button, .picker button').evaluateAll((l) => l.map((b) => b.getBoundingClientRect()).filter((r) => r.width && (r.height < 39 || r.width < 33)).length)
  check('what is pressed there is big enough for a thumb', small === 0, `${small} too small`)
  check('on a phone nothing sticks out there', await ph.evaluate(() => { const d = document.querySelector('dialog.contents .dialog-body'); return d.scrollWidth <= d.clientWidth + 1 }))
  await ph.context().close()
}
const addMusic = async (p) => {
  await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('add a widget'); await p.waitForTimeout(400); await p.keyboard.press('Enter')
  await p.getByLabel('Find a widget').fill('now playing'); await p.locator('.picker button').first().click(); await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' })
  await p.getByRole('button', { name: 'Done' }).last().click(); await p.locator('.edit-bar').waitFor({ state: 'detached' }).catch(() => {})
}
/** The bar with the song, its twin in a small window, and that the two and the big widget always say the same. */
async function mini() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true); p.setDefaultTimeout(9000)
  const c = p.context(); const bar = p.locator('.mini:not(.out)'); const card = p.locator('.card.w-media').first()
  const command = async (q) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(q); await p.waitForTimeout(350); await p.keyboard.press('Enter') }
  const out = async () => { let f = null; await until(async () => { for (const w of c.pages()) if (w !== p) { f = w.frames().find((x) => x.url().includes('show=x')); if (f && await f.locator('.mini.out .p-words').count().catch(() => 0)) return true } f = null; return false }); return f }
  const title = (x) => x.locator('.p-words b').innerText()
  await addMusic(p)
  check('it is off until somebody asks for it', !(await bar.count()))
  await card.getByRole('button', { name: 'Mini player' }).click(); await bar.waitFor()
  check('the bar has the cover, the song, its buttons and its place', await bar.locator('.sleeve').isVisible() && (await title(bar)) === (await title(card)) && await bar.getByRole('button', { name: 'Next' }).isVisible() && await bar.getByRole('slider', { name: 'Place in the song' }).isVisible())
  await shot(p, 'mini-bar')
  await bar.getByRole('button', { name: 'Pause' }).click(); check('pausing it pauses the big one', await card.getByRole('button', { name: 'Play', exact: true }).waitFor().then(() => true, () => false))
  await bar.getByRole('button', { name: /^Pop out/ }).click(); let f = await out(); const w = c.pages().find((x) => x !== p)
  check('it pops out, and the bar makes room', !!f && await until(async () => !(await bar.count())))
  check('the window is on the same song, also paused', (await title(f)) === (await title(card)) && await f.getByRole('button', { name: 'Play', exact: true }).isVisible())
  await w.setViewportSize({ width: 380, height: 116 }); await w.waitForTimeout(300); await shot(w, 'mini-out')
  check('nothing is cut off in it', await f.evaluate(() => { const m = document.querySelector('.mini'); return m.scrollHeight <= m.clientHeight + 1 && m.scrollWidth <= m.clientWidth + 1 }))
  const was = await title(card); await f.getByRole('button', { name: 'Next' }).click(); check('the next song there is the next song here', await until(async () => (await title(card)) !== was && (await title(card)) === (await title(f))))
  await card.getByRole('button', { name: 'Previous' }).click(); check('and the other way round', await until(async () => (await title(f)) === was))
  await w.setViewportSize({ width: 300, height: 440 }); await w.waitForTimeout(300); await shot(w, 'mini-tall')
  await card.getByRole('button', { name: 'Mini player' }).click(); check('the widget brings it back to the page', await until(async () => c.pages().length === 1) && await bar.waitFor().then(() => true, () => false))
  await bar.getByRole('button', { name: 'Put the mini player away' }).click(); check('and it can be put away', await until(async () => !(await bar.count())))
  await command('pop out: mini'); f = await out(); check('the command bar pops it out as well', !!f); await c.pages().find((x) => x !== p).close(); await p.waitForTimeout(300); check('closing that leaves the page as it was', !(await bar.count()))
  await command('show the mini player'); await bar.waitFor()
  for (const theme of ['alexandria', 'signal-flags']) { await p.evaluate(() => 0); await command(theme === 'alexandria' ? 'theme alexandria' : 'theme signal flags'); await p.waitForTimeout(600); await shot(p, `mini-${theme}`) }
  await c.close()

  const old = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }); await old.route((u) => u.hostname !== 'localhost', (r) => r.abort())
  await old.addInitScript(() => { try { localStorage.setItem('pharos:demo', '1') } catch { /* A frame without storage. */ } delete window.documentPictureInPicture })
  const q = await old.newPage(); q.on('pageerror', (e) => problems.push(e.message)); await q.goto(`http://localhost:${PORT}/`); await q.waitForSelector('.stage')
  await addMusic(q); await q.locator('.card.w-media').first().getByRole('button', { name: 'Mini player' }).click(); const [n] = await Promise.all([old.waitForEvent('page'), q.locator('.mini').getByRole('button', { name: 'Pop out into a small window' }).click()])
  check('elsewhere it is an ordinary window, and that is said', await n.getByText('cannot keep a window in front').waitFor({ timeout: 8000 }).then(() => true, () => false)); await n.setViewportSize({ width: 380, height: 170 }); await n.waitForTimeout(300); await shot(n, 'mini-window')
  check('it fits there with the note', await n.evaluate(() => { const m = document.querySelector('.mini'); return m.scrollHeight <= m.clientHeight + 1 })); await old.close()

  const ph = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, true); await ph.evaluate(() => { delete window.documentPictureInPicture })
  await ph.evaluate(() => 0); await ph.keyboard.press('Control+k'); await ph.locator('.palette input').fill('show the mini player'); await ph.waitForTimeout(400); await ph.keyboard.press('Enter'); const small = ph.locator('.mini'); await small.waitFor(); await ph.waitForTimeout(400); await shot(ph, 'mini-phone')
  check('on a phone it stays on the page, above the bar', !(await small.getByRole('button', { name: /^Pop out/ }).count()) && await ph.evaluate(() => { const [m, b] = [document.querySelector('.mini'), document.querySelector('.phone-bar')].map((x) => x.getBoundingClientRect()); return m.bottom <= b.top && m.left >= 0 && m.right <= innerWidth }))
  check('its buttons are big enough for a thumb', await small.locator('button').evaluateAll((l) => l.every((b) => { const r = b.getBoundingClientRect(); return !r.width || (r.width >= 40 && r.height >= 40) }))); await ph.context().close()
}
/** Things only the desktop app did before: a folder of logs that is read again, links into other apps, and OpenAI's own figures. */
async function follow() {
  // A folder of the browser itself stands in for one on the computer. It is stored and read the same way.
  // In a browser with a profile, as people have. Some versions fall over when a private window is asked to remember a folder.
  const profile = mkdtempSync(join(tmpdir(), 'pharos-follow-'))
  const c = await chromium.launchPersistentContext(profile, { viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  const asked = []
  await c.route((u) => u.hostname !== 'localhost', (r) => {
    const u = r.request().url()
    if (!u.startsWith('https://api.openai.com/')) return r.abort()
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' } })
    asked.push(r.request().headers().authorization)
    const start_time = Math.floor(Date.now() / 86400e3) * 86400
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { has_more: false, data: [{ start_time, results: u.includes('/costs') ? [{ amount: { value: 12.5, currency: 'usd' } }] : [{ model: 'gpt-6.2-sol', input_tokens: 1000, output_tokens: 200 }] }] } })
  })
  await c.addInitScript(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('logs', { create: true }) })
  const p = await c.newPage(); p.on('pageerror', (e) => problems.push(e.message)); await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('.stage'); await p.getByRole('button', { name: 'Skip setup' }).click()
  const write = (name, tokens) => p.evaluate(async ([name, tokens]) => {
    const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('logs', { create: true })).getDirectoryHandle('projects', { create: true })
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
    await w.write(`${JSON.stringify({ type: 'assistant', sessionId: name, requestId: name, timestamp: new Date().toISOString(), message: { id: name, model: 'claude-opus-5-6', usage: { input_tokens: tokens, output_tokens: 0 } } })}\n`); await w.close()
  }, [name, tokens])
  await write('one.jsonl', 1000)
  await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('token'); await p.waitForTimeout(400); await p.locator('.palette [cmdk-item]', { hasText: /token/i }).first().click()
  const log = p.locator('.toklog'); await log.waitFor()
  await log.getByRole('button', { name: 'Follow a log folder' }).click()
  check('a folder of logs is read', await log.getByText('1K tokens').first().waitFor({ timeout: 10_000 }).then(() => true, () => false)); await shot(p, 'follow')
  await write('two.jsonl', 2000); await p.reload(); await p.waitForSelector('.stage')
  check('and read again by itself on the next visit', await until(async () => p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('pharos:state'); r.onsuccess = () => { const d = r.result, out = []; const names = [...d.objectStoreNames]; if (!names.length) { d.close(); ok(false); return } const t = d.transaction(names); for (const n of names) t.objectStore(n).getAll().onsuccess = (e) => out.push(...e.target.result); t.oncomplete = () => { d.close(); ok(JSON.stringify(out).includes('"files":2') || JSON.stringify(out).includes('\\"files\\":2')) } } }))))
  await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('token'); await p.waitForTimeout(400); await p.locator('.palette [cmdk-item]', { hasText: /token/i }).first().click(); await log.waitFor()
  check('with both files counted', await log.getByText('3K tokens').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  // One that cannot be read any more: the totals stay, and it says which file it is.
  await p.evaluate(async () => { const dir = await (await (await navigator.storage.getDirectory()).getDirectoryHandle('logs')).getDirectoryHandle('projects'); await dir.removeEntry('two.jsonl'); const w = await (await dir.getFileHandle('two.jsonl.zst', { create: true })).createWritable(); await w.write(new Uint8Array([40, 181, 47, 253, 1, 2, 3])); await w.close() })
  await log.getByRole('button', { name: 'Read again' }).click(); const lost = p.locator('dialog[open]', { hasText: 'could not be read' }); await lost.waitFor(); await shot(p, 'follow-damaged')
  await lost.getByRole('button', { name: 'Cancel' }).click()
  check('a damaged log leaves the totals as they were and is named', await log.getByText('two.jsonl.zst could not be read').waitFor().then(() => true, () => false) && await log.getByText('3K tokens').first().isVisible())
  await log.getByRole('radio', { name: 'Official figures' }).click()
  check('what a browser cannot ask for says so', await log.locator('.official', { hasText: 'Anthropic' }).getByText('does not let a browser').isVisible())
  await log.locator('.official', { hasText: 'OpenAI' }).getByRole('button', { name: 'Add a key' }).click()
  const key = p.getByLabel('OpenAI admin key'); await advanced(p.locator('dialog')); await key.fill('made-up-key'); await key.press('Enter'); await until(async () => asked.length >= 2)
  check('OpenAI is asked with the key', asked.every((a) => a === 'Bearer made-up-key') && asked.length >= 2, String(asked.length))
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('token'); await p.waitForTimeout(400); await p.locator('.palette [cmdk-item]', { hasText: /token/i }).first().click(); await log.waitFor(); await log.getByRole('radio', { name: 'Official figures' }).click()
  check('and its figure shows', await log.getByText('$12.50').waitFor({ timeout: 8000 }).then(() => true, () => false)); await shot(p, 'official'); await p.keyboard.press('Escape')

  // A button for an app with a link of its own works here.
  await p.getByRole('button', { name: /^(Menu|Change mode)$/ }).first().click(); await p.getByRole('menuitemradio', { name: /^Deck/ }).click()
  const deck = p.locator('.deck-mode'); await deck.getByRole('button', { name: 'Edit' }).click(); await deck.getByText('Add button').first().click()
  const edit = p.locator('dialog[open]'); await edit.getByLabel('Label', { exact: true }).fill('Music'); await edit.getByRole('button', { name: 'Remove step' }).click(); await edit.getByRole('button', { name: 'Add a step' }).click(); await p.getByRole('menuitem', { name: /^Open an app/ }).click()
  const app = edit.locator('.steps input').first(); await app.fill('notepad'); check('a program still needs the desktop app', await edit.getByText('runs in the desktop app only').isVisible())
  await app.fill('spotify:'); check('an app with a link does not', !(await edit.getByText('runs in the desktop app only').count())); await edit.getByRole('button', { name: /^Save/ }).click(); await edit.waitFor({ state: 'detached' }).catch(() => {})
  await deck.getByRole('button', { name: 'Done' }).click(); await deck.getByRole('button', { name: 'Music' }).click()
  check('pressing it asks the browser, and says what that means', await p.getByText('Asked your browser to open Spotify').waitFor({ timeout: 5000 }).then(() => true, () => false) && await p.locator('.deck-mode').isVisible())
  await c.close(); rmSync(profile, { recursive: true, force: true })
}
async function calendars() {
  const p = await open({ viewport: { width: 1360, height: 900 }, timezoneId: 'UTC', reducedMotion: 'reduce' })
  const c = p.context()
  p.setDefaultTimeout(12000)
  const date = (off) => new Date(Date.now() + off * 86400e3).toISOString().slice(0, 10)
  const day = (off) => date(off).replaceAll('-', '')
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'Authorization, Content-Type, Prefer, If-Modified-Since', 'access-control-expose-headers': 'X-Poll-Interval' }
  const selected = []
  let graph, notices, proof
  try {
    await c.route((u) => ['accounts.google.com', 'www.googleapis.com', 'login.microsoftonline.com', 'graph.microsoft.com', 'example.org', 'api.github.com'].includes(u.hostname), async (route) => {
      const req = route.request(), u = new URL(req.url()), q = u.searchParams
      const reply = (json) => route.fulfill({ headers, json })
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (u.pathname === '/o/oauth2/v2/auth' || u.pathname === '/common/oauth2/v2.0/authorize') {
        const google = u.hostname === 'accounts.google.com'
        if (google) check('Calendar requests event and calendar list read access', q.get('scope') === 'https://www.googleapis.com/auth/calendar.events.readonly https://www.googleapis.com/auth/calendar.calendarlist.readonly')
        else {
          check('Outlook asks for basic calendar access and renewal', q.get('scope') === 'Calendars.ReadBasic offline_access')
          proof = q.get('code_challenge')
        }
        const answer = google ? '#access_token=calendar-test-token&expires_in=3600' : '?code=sample-code'
        const url = q.get('redirect_uri') + answer + '&state=' + q.get('state')
        return route.fulfill({ contentType: 'text/html', body: `<a href="${url}">Continue</a>` })
      }
      if (u.pathname.endsWith('/token')) {
        const form = new URLSearchParams(req.postData())
        const { createHash } = await import('node:crypto')
        check('Outlook exchanges the code with PKCE alone', !form.has('client_secret') && createHash('sha256').update(form.get('code_verifier')).digest('base64url') === proof)
        return reply({ access_token: 'graph-test-token', refresh_token: 'graph-test-refresh', expires_in: 3600 })
      }
      if (u.pathname.endsWith('/calendarList')) return reply({ items: [{ id: 'home', summary: 'Home', primary: true }, { id: 'work', summary: 'Work' }] })
      if (u.pathname.endsWith('/events')) {
        selected.push(u.pathname)
        return reply({ items: [{ iCalUID: 'walk', summary: 'Pier walk', start: { date: date(0) }, end: { date: date(1) } }] })
      }
      if (u.pathname.endsWith('/calendarView')) {
        graph = req.headers().prefer
        return reply({ value: [{ id: 'office', subject: 'Office hours', start: { dateTime: date(0) + 'T10:00:00' }, end: { dateTime: date(0) + 'T11:00:00' } }] })
      }
      if (u.hostname === 'example.org') return route.fulfill({ headers, contentType: 'text/calendar', body: [
        'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:walk', 'SUMMARY:Pier walk', 'DTSTART;VALUE=DATE:' + day(0), 'DTEND;VALUE=DATE:' + day(1), 'END:VEVENT',
        'BEGIN:VEVENT', 'UID:trip', 'SUMMARY:Boat trip', 'DTSTART;VALUE=DATE:' + day(7), 'DTEND;VALUE=DATE:' + day(8), 'END:VEVENT', 'END:VCALENDAR',
      ].join('\r\n') })
      if (u.pathname === '/notifications') {
        notices = req.headers().authorization
        return route.fulfill({ headers: { ...headers, 'X-Poll-Interval': '180' }, json: [{ id: '34', unread: true, reason: 'mention', updated_at: new Date().toISOString(), repository: { full_name: 'sample/project' }, subject: { title: 'Check dates', url: 'https://api.github.com/repos/sample/project/issues/47' } }] })
      }
      return route.abort()
    })
    await p.getByRole('button', { name: /^(Skip|Start fresh)/ }).first().click()
    await fromMenu(p, 'Looks')
    await p.getByRole('radio', { name: /Alexandria/ }).click()
    await p.keyboard.press('Escape')
    await fromMenu(p, 'Settings')
    await p.getByRole('radio', { name: '2D', exact: true }).click()
    await p.getByRole('tab', { name: /Connections/ }).or(p.getByRole('button', { name: 'Connections' })).first().click()
    const sheet = p.locator('dialog.connect')
    const source = (name) => p.locator('.sources button').filter({ has: p.getByText(name, { exact: true }) }).click()
    const sign = async () => {
      const own = sheet.getByRole('button', { name: 'Use an app registration of my own' }); await advanced(sheet); await sheet.getByRole('button', { name: /^Sign in/ }).waitFor(); if (await own.count()) await own.click()
      await sheet.getByLabel('Client ID').fill('sample-client')
      const window = p.waitForEvent('popup')
      await sheet.getByRole('button', { name: 'Sign in', exact: true }).click()
      await (await window).getByText('Continue').click()
    }
    await source('Google Calendar')
    check('web does not ask for a Google secret', !(await sheet.getByLabel('Client secret').count()))
    await sign()
    await sheet.getByLabel('Home', { exact: true }).uncheck()
    await sheet.getByLabel('Work', { exact: true }).check()
    await shot(p, 'calendars-choose')
    await sheet.getByText('Show selected').click()
    await sheet.waitFor({ state: 'detached' })
    check('only the selected calendar was read', selected.join() === '/calendar/v3/calendars/work/events')
    await source('Outlook Calendar')
    await sheet.getByText(/Single-page application, not Web/).waitFor()
    await sign()
    await sheet.waitFor({ state: 'detached' })
    check('Graph is asked for UTC', graph === 'outlook.timezone="UTC"')
    await source('Calendar link')
    await sheet.getByLabel('Calendar URL').fill('webcal://example.org/private.ics')
    await sheet.getByRole('button', { name: 'Test and connect' }).click()
    await sheet.waitFor({ state: 'detached' })
    await source('GitHub notifications')
    await sheet.getByLabel('GitHub token').fill('sample-notifications-token')
    await sheet.getByRole('button', { name: 'Test and connect' }).click()
    await sheet.waitFor({ state: 'detached' })
    check('GitHub lists unread threads', notices === 'Bearer sample-notifications-token' && (await p.locator('.link-list').innerText()).includes('1 unread notification'))
    await p.keyboard.press('Escape')
    const cal = p.locator('.cal').first()
    await cal.getByText('Office hours').waitFor()
    check('connections alone fill the calendar and duplicates show once', await cal.getByText('Pier walk').count() === 1)
    await cal.scrollIntoViewIfNeeded()
    if (shots) await p.locator('.toasts p').first().waitFor({ state: 'hidden' })
    await shot(p, 'calendars-day')
    await p.keyboard.press('Control+k')
    await p.locator('.palette input').fill("what's on today")
    const answer = p.locator('.palette .answer[aria-live]')
    await answer.getByText(/Pier walk/).waitFor()
    check('the command bar lists the shared event once', (await answer.innerText()).split('Pier walk').length === 2)
    await p.keyboard.press('Escape')
    await cal.getByRole('button', { name: 'Later' }).click()
    await cal.getByText('Boat trip').waitFor()
    check('the selected day replaces today', !(await cal.getByText('Pier walk').count()))
    await p.setViewportSize({ width: 390, height: 844 })
    await cal.scrollIntoViewIfNeeded()
    await shot(p, 'calendars-phone')
  } finally { await c.close() }
}

/** The scene goes by what is true: what is waiting, the weather, a focus block and the day. */
async function world() {
  const H = 3600e3, now = Date.now()
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 } })
  const asked = []
  const midnight = new Date().setHours(0, 0, 0, 0)
  await c.route((u) => u.hostname !== 'localhost', (r) => {
    const url = r.request().url()
    if (!url.includes('api.open-meteo.com/v1/forecast')) return r.abort()
    asked.push(url)
    const s = Math.round(now / 1000)
    return r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { utc_offset_seconds: 0, current: { temperature_2m: 6, apparent_temperature: 3, weather_code: 63, wind_speed_10m: 55, relative_humidity_2m: 80, is_day: 1 }, hourly: { time: [s], temperature_2m: [6], weather_code: [63], precipitation_probability: [90] }, daily: { time: [midnight / 1000], temperature_2m_max: [8], temperature_2m_min: [2], weather_code: [63], precipitation_probability_max: [90], sunrise: [midnight / 1000 + 7 * 3600], sunset: [midnight / 1000 + 19 * 3600] } } })
  })
  const p = await c.newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|WebGL/.test(m.text())) problems.push(m.text()) })
  p.setDefaultTimeout(20_000)
  /** Starts again with this saved. What is not given is empty. */
  const from = async (stores) => {
    await p.goto(`http://localhost:${PORT}/icon.svg`)
    await p.evaluate((all) => new Promise((ok, no) => {
      const r = indexedDB.open('pharos:state', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('stores')
      r.onsuccess = () => { const t = r.result.transaction('stores', 'readwrite'); t.objectStore('stores').clear(); for (const [k, state] of Object.entries(all)) t.objectStore('stores').put({ rev: 'seed', version: 1, state }, k); t.oncomplete = () => { r.result.close(); ok() }; t.onerror = no }
    }), stores)
    await p.goto(`http://localhost:${PORT}/`)
    await p.waitForSelector('.stage')
  }
  // The pixel look, so that a machine without a graphics card has time left for the rest.
  const base = { welcomed: true, brief: false, quiet: { enabled: false, from: 60, to: 420 }, depth: '2d', buddy: { on: false, id: 'wick', size: 0.6, x: 0.86 } }
  const root = (k) => p.evaluate((k) => document.documentElement.dataset[k], k)
  const lampOf = (list) => ({ list, sent: {}, seen: {} })
  const signal = (id, priority) => ({ id, title: `Signal ${id}`, source: 'Test', kind: 'info', priority, ts: now - H, read: false })
  const mark = p.locator('button.brand')

  await from({ settings: base })
  check('the lamp has its own color while nothing is waiting', /nothing/i.test(await mark.getAttribute('aria-label') ?? '') && !(await root('lamp')), await mark.getAttribute('aria-label') ?? '')
  check('without a place no weather is asked for', !asked.length)

  await from({ settings: base, notifs: lampOf([signal('a', 'low'), signal('b', 'urgent')]) })
  check('the most urgent thing colors the lamp', await until(async () => await root('lamp') === 'urgent'))
  check('and it is said in words', /Red: 1 urgent signal/.test(await mark.getAttribute('aria-label') ?? ''), await mark.getAttribute('aria-label') ?? '')
  await mark.focus(); await mark.hover()
  check('pointing at the lamp says what it means', await until(() => mark.locator('.lamp-tip').evaluate((e) => getComputedStyle(e).opacity === '1')))
  await shot(p, 'world-lamp')
  await mark.click()
  const signals = p.locator('dialog[open]').filter({ hasText: 'Signal b' })
  check('a click on it opens the signals', await signals.waitFor().then(() => true, () => false))
  await p.keyboard.press('Escape'); await signals.waitFor({ state: 'detached' }).catch(() => {})

  // The switches, and what they say.
  await fromMenu(p, 'Looks')
  await p.getByRole('radiogroup', { name: 'Section' }).getByRole('radio', { name: 'Background' }).click()
  const set = p.locator('.world-set')
  await set.scrollIntoViewIfNeeded()
  check('the settings say what each scene shows', /Radar sweep[^]*Aurora[^]*Depth lines/.test(await set.innerText()))
  check('and that the sky needs a place', /Set your town/.test(await set.innerText()))
  await shot(p, 'world-settings')
  await set.getByRole('switch', { name: 'The lamp shows what is waiting' }).click()
  check('switched off, the lamp is only a lamp', await until(async () => !(await root('lamp')) && !(await mark.count())))

  // Real weather, from the request the weather widget makes anyway.
  await from({ settings: { ...base, theme: 'night-watch', place: { name: 'Bergen', lat: 60.4, lon: 5.3 } } })
  check('the weather widget still asks once, and the scene not at all', await until(() => asked.length > 0) && asked.length === 1, `${asked.length} asked`)
  await p.waitForTimeout(3000)
  await shot(p, 'world-rain')

  // A focus block closes the world in, and its end opens it again.
  const timer = (ms) => ({ id: 'f', kind: 'work', label: 'Write', total: 25 * 60e3, endsAt: Date.now() + ms })
  const data = { tasks: [], deadlines: [], notes: [], reminders: [], focusLog: [], doneLog: [] }
  const iris = () => p.locator('.iris').evaluate((e) => +getComputedStyle(e).opacity)
  await from({ settings: base, data: { ...data, timer: timer(12_000) } })
  check('a focus block closes the world in', await until(async () => await root('focus') === 'on' && await iris() > 0.8))
  await shot(p, 'world-focus')
  check('and its end opens it up again', await until(async () => !(await root('focus')) && await iris() < 0.05, 20_000))
  await p.emulateMedia({ reducedMotion: 'reduce' })
  await from({ settings: base, data: { ...data, timer: timer(600_000) } })
  check('with reduced motion it only fades', await until(async () => await iris() > 0.8) && await p.locator('.iris').evaluate((e) => getComputedStyle(e).transform === 'none' && getComputedStyle(e).transitionProperty === 'opacity'))
  await p.emulateMedia({ reducedMotion: 'no-preference' })

  // Going from one theme to the next never holds anybody up.
  await from({ settings: { ...base, theme: 'radar' } })
  await fromMenu(p, 'Looks')
  await p.evaluate(() => { const real = document.startViewTransition.bind(document); document.startViewTransition = (f) => { const t = real(f); t.ready.then(() => { const a = document.getAnimations().find((x) => x.animationName === 'sweep'); a?.pause(); window.swept = a?.effect.getComputedTiming().duration }, () => {}); t.finished.then(() => { window.over = true }, () => {}); return t } })
  await p.locator('dialog[open]').getByRole('radio', { name: /Aurora/ }).first().click()
  check('a theme sweeps in within 400 ms', await until(() => p.evaluate(() => window.swept > 0 && window.swept < 400)), `${await p.evaluate(() => window.swept)} ms`)
  await p.keyboard.press('Shift')
  check('and the first key ends the sweep', await until(() => p.evaluate(() => window.over === true), 3000))
  await p.evaluate(() => { window.swept = 0; window.over = false })
  await p.locator('dialog[open]').getByRole('radio', { name: /Radar/ }).first().click()
  await until(() => p.evaluate(() => window.swept > 0))
  const tab = await p.getByRole('radiogroup', { name: 'Section' }).getByRole('radio', { name: 'Background' }).boundingBox()
  await p.mouse.click(tab.x + tab.width / 2, tab.y + tab.height / 2)
  check('a click in the middle of a sweep still counts', await until(async () => await p.locator('.world-set').count() > 0, 3000))
  await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {})
  const pageAt = () => p.locator('.pages [aria-current]').innerText()
  const was = await pageAt()
  await p.keyboard.press('2')
  check('the next page is there', await until(async () => await pageAt() !== was && await p.locator('.board [data-item]').count() > 0))
  await p.keyboard.press('1'); await p.keyboard.press('2'); await p.keyboard.press('1')
  check('changing pages quickly ends on the last one asked for', await until(async () => await pageAt() === was) && await until(() => p.locator('.board > div > div').evaluateAll((all) => all.length === 1 && getComputedStyle(all[0]).opacity === '1')))

  await p.setViewportSize({ width: 390, height: 844 })
  await from({ settings: { ...base, theme: 'night-watch', mode: 'minimal' }, notifs: lampOf([signal('b', 'urgent')]) })
  const spot = p.locator('.lamp-spot')
  const box = await spot.boundingBox()
  check('on a phone the lamp itself can be tapped', !!box && box.width >= 44 && box.x >= 0 && box.x + box.width <= 390 && /Red/.test(await spot.getAttribute('aria-label') ?? ''))
  check('and nothing scrolls sideways', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot(p, 'world-phone')
  await c.close()
}

async function today() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce', timezoneId: 'America/Los_Angeles' })
  await p.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  // The setup has to be saved as done before the page is loaded again.
  await p.locator('dialog[open]').waitFor({ state: 'detached' }); await p.waitForTimeout(500)
  await p.clock.install({ time: new Date('2027-03-10T14:20:00-08:00') })
  await p.reload(); await p.waitForSelector('.stage')
  await p.getByRole('button', { name: /^Your day, Wednesday/ }).click()
  const day = p.locator('dialog.today'), line = day.locator('.tl-track')
  await day.getByText('Nothing is planned today').waitFor()
  check('an empty day says so and shows no made-up weather', !(await day.locator('.tl-hours span').count()) && await day.getByText('No calendar is connected.').isVisible())
  await shot(p, 'today-empty')
  const box = day.getByLabel('Add something for today')
  for (const t of ['call home 6pm', 'read chapter 3', 'buy stamps', 'focus on thesis 4pm for 50 min']) { await box.fill(t); await box.press('Enter') }
  const at = (t) => line.locator('li').filter({ hasText: t })
  check('what is typed lands where it belongs', /6:00\sPM/.test(await at('call home').innerText()) && /4:00\sPM to 4:50\sPM/.test(await at('thesis').innerText()) && await day.locator('.td-list').getByText('read chapter 3').isVisible())
  check('and it says how long until the next thing', /in 1 h 40 min/.test(await day.locator('.td-next').innerText()), (await day.locator('.td-next').innerText()).replace(/\n+/g, ' '))
  // With the keyboard: its clock, three steps down, Enter.
  await day.getByRole('button', { name: 'Give read chapter 3 a time' }).focus(); await p.keyboard.press('Enter')
  const ghost = day.getByRole('slider', { name: /Time for read chapter 3/ }); await ghost.waitFor()
  check('a time is picked with the keyboard', await ghost.evaluate((e) => e === document.activeElement))
  await p.keyboard.press('Escape')
  check('Escape leaves it as it was and the day stays open', !(await ghost.count()) && await day.isVisible())
  await day.getByRole('button', { name: 'Give read chapter 3 a time' }).click(); await ghost.waitFor()
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown']) await p.keyboard.press(k)
  await p.keyboard.press('Enter')
  check('and Enter puts it there', /3:15\sPM/.test(await at('read chapter 3').innerText()), (await at('read chapter 3').innerText()).replace(/\n+/g, ' '))
  // With the mouse, from the list onto the line.
  const row = day.locator('.td-list.can li').filter({ hasText: 'buy stamps' }), from = await row.locator('b').boundingBox(), to = await day.locator('.tl-hours time', { hasText: /^5 PM$/ }).boundingBox(), t = await line.boundingBox()
  await p.mouse.move(from.x + 20, from.y + 8); await p.mouse.down(); await p.mouse.move(from.x - 60, from.y + 20, { steps: 4 }); await p.mouse.move(t.x + 200, to.y + 5, { steps: 6 }); await shot(p, 'today-drag'); await p.mouse.up()
  check('a task is dragged onto the line', /5:00\sPM/.test(await at('buy stamps').innerText().catch(() => '')))
  await p.locator('.toasts').getByRole('button', { name: 'Undo' }).last().click()
  check('and can be put back', await row.waitFor({ timeout: 4000 }).then(() => true, () => false))
  await at('call home').getByRole('checkbox').click()
  check('ticking it off works from the line', await at('call home').getByRole('checkbox').getAttribute('aria-checked') === 'true')
  await shot(p, 'today-day')
  await day.getByRole('button', { name: /^Thursday, March 11/ }).click()
  check('tomorrow is one step away', await day.getByRole('heading', { name: 'Tomorrow' }).isVisible() && await day.getByText('Nothing is planned tomorrow').isVisible())
  // The clocks go forward on this Sunday, so there is no 2 AM.
  await day.getByRole('button', { name: /^Sunday, March 14/ }).click(); await day.getByRole('button', { name: 'Show the whole day' }).click()
  const hours = await day.locator('.tl-hours time').allInnerTexts()
  check('the day the clocks change has 23 hours', hours.length === 24 && !hours.includes('2\u202fAM') && !hours.includes('2 AM'), hours.slice(0, 4).join(' '))
  await p.keyboard.press('Escape'); await day.waitFor({ state: 'detached' })
  // The next day the focus that never started and the task that was not done are loose ends.
  await p.clock.setSystemTime(new Date('2027-03-11T09:00:00-08:00')); await p.reload(); await p.waitForSelector('.stage')
  await p.keyboard.press('a'); await day.getByText('Left from before').waitFor()
  await shot(p, 'today-left')
  await day.getByRole('button', { name: 'Bring read chapter 3 to today' }).click()
  check('loose ends are brought to today', await day.locator('.td-list.can').getByText('read chapter 3').waitFor({ timeout: 4000 }).then(() => true, () => false))
  await day.getByRole('button', { name: 'Start thesis now' }).click()
  check('a planned block starts from here', await line.locator('[data-kind=running]').waitFor({ timeout: 4000 }).then(() => true, () => false))
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300)
  const wide = await day.evaluate((e) => [...e.querySelectorAll('button, input')].filter((x) => x.offsetParent && (x.getBoundingClientRect().right > innerWidth + 1 || x.getBoundingClientRect().left < -1)).length)
  check('on a phone nothing sticks out', wide === 0); await shot(p, 'today-phone')
  await box.fill('make tea 10am'); await box.press('Enter'); await at('make tea').waitFor()
  await p.waitForTimeout(400); await p.clock.setSystemTime(new Date('2027-03-11T20:00:00-08:00')); await p.reload(); await p.waitForSelector('.stage'); await p.keyboard.press('a')
  const rest = day.getByRole('button', { name: /^\d+ earlier\. Show the whole day$/ }); await rest.waitFor({ timeout: 4000 }).catch(() => {})
  check('what is over is counted and not piled up', await rest.count() === 1 && !(await at('make tea').count())); await shot(p, 'today-evening')
  await rest.click().catch(() => {})
  check('and the whole day has it at its own time', /10:00\sAM/.test(await at('make tea').innerText({ timeout: 4000 }).catch(() => '')))
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('your day'); await p.waitForTimeout(300)
  check('the command bar has it', await p.locator('.palette').getByRole('option', { name: 'Your day', exact: true }).first().isVisible())
  await p.context().close()
}

async function share() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await p.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  const sheet = p.locator('dialog.share'), run = async (q, name) => { await p.keyboard.press('Control+k'); await p.locator('.palette input').fill(q); await p.locator('.palette').getByRole('option', { name, exact: true }).click(); await sheet.waitFor() }
  await run('share this theme', 'Share this theme'); await sheet.locator('.share-qr img').waitFor(); await shot(p, 'share-theme')
  await sheet.getByRole('radio', { name: 'Your layout' }).click(); await sheet.locator('.share-plan').first().waitFor()
  const layout = await sheet.getByLabel('The code').inputValue(); await shot(p, 'share-layout')
  check('a layout code has no page names in it', !/Today|Build|Work/.test(Buffer.from(layout.split('.')[1], 'base64url').toString()))
  await sheet.getByRole('radio', { name: 'Use a code' }).click()
  await sheet.getByLabel('Code or link').fill(layout.slice(0, -7))
  check('a broken code says so and offers nothing', await sheet.getByRole('alert').isVisible() && !(await sheet.getByRole('button', { name: 'Use it' }).count()))
  await p.keyboard.press('Escape'); await sheet.waitFor({ state: 'detached' })
  // Somebody else's theme, by link, on this very page.
  const theme = `pharos1.${Buffer.from(JSON.stringify({ k: 'theme', t: { dark: false, look: 'puff', background: 'none', colors: { bg: '#f7e3ec', bg2: '#dfe9fb', surface: '#ffffff', ink: '#2b2140', dim: '#6a5f80', line: '#e6dcef', accent: '#7a4fd0', accentInk: '#ffffff', support: '#2f8f8a' }, radius: 28, run: 'calc.exe' } })).toString('base64url')}`
  await p.evaluate((c) => { location.hash = `share=${c}` }, theme); await sheet.getByRole('button', { name: 'Use it' }).waitFor()
  const bg = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
  const was = await bg()
  check('a link only opens a preview', was !== '#7a4fd0' && !p.url().includes('share')); await shot(p, 'share-use')
  await sheet.getByRole('button', { name: 'Use it' }).click()
  check('the theme is on after a yes', await until(async () => await bg() === '#7a4fd0'))
  await p.locator('.toasts').getByRole('button', { name: 'Undo' }).click()
  check('and off again with undo', await until(async () => await bg() === was))
  // The layout, on a device that was never set up. The setup comes first.
  const q = await open({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true })
  await q.goto("about:blank"); await q.goto(`http://localhost:${PORT}/#share=${layout}`); await q.waitForSelector('.stage')
  await q.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  await q.getByRole('button', { name: 'Use it' }).waitFor({ timeout: 8000 }); await shot(q, 'share-phone')
  await q.getByRole('button', { name: 'Use it' }).click()
  check('a layout is added next to the ones that are there', await until(async () => /Shared layout/.test(await q.locator('.profile').innerText())))
  await q.locator('.profile').click()
  check('and those stay', await q.getByRole('menuitemradio').count() === 4)
  await q.keyboard.press('Escape'); await q.locator('.toasts').getByRole('button', { name: 'Undo' }).click()
  check('undo takes it off', await until(async () => /Work/.test(await q.locator('.profile').innerText())))
  await q.context().close(); await p.context().close()
}

async function keys() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  // Counts what is made to sound, as nothing can be heard here.
  await p.addInitScript(() => { window.__tones = 0; const s = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__tones++; return s.apply(this, a) } }); await p.reload(); await p.waitForSelector('.stage')
  await p.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  const sheet = p.locator('dialog.shortcuts'), tones = () => p.evaluate(() => window.__tones)
  await p.keyboard.press('?'); await sheet.waitFor()
  check('? shows all keys', await sheet.getByText('Your day', { exact: true }).isVisible())
  await p.keyboard.down('n')
  check('a key that is pressed lights up and says what it does', await sheet.locator('li.now', { hasText: 'Signals' }).locator('.cap.lit').isVisible() && /Signals/.test(await sheet.getByRole('status').first().innerText())); await shot(p, 'keys')
  await p.keyboard.up('n')
  check('and does nothing else', !(await p.locator('dialog[open]').count() > 1))
  await sheet.getByLabel('Find a key').fill('focus'); check('the search leaves what fits', await sheet.locator('li').count() === 1)
  await sheet.getByRole('button', { name: 'Change keys' }).click()
  // Changed in Settings, and then the sheet shows the new one.
  const set = p.getByRole('dialog', { name: 'Settings' }); await set.waitFor()
  await set.locator('.row', { hasText: 'Statistics' }).getByRole('button').click(); await p.keyboard.press('w'); await p.keyboard.press('Escape'); await set.waitFor({ state: 'detached' })
  await p.keyboard.press('?'); check('it shows keys as they are set now', /W/.test(await sheet.locator('li', { hasText: 'Statistics' }).innerText()))
  await p.setViewportSize({ width: 390, height: 844 }); await shot(p, 'keys-phone'); await p.setViewportSize({ width: 1360, height: 900 })
  await p.keyboard.press('?'); await sheet.waitFor({ state: 'detached' })
  check('nothing makes a sound at first', await tones() === 0)
  await p.keyboard.press(','); await set.waitFor(); await set.getByRole('tab', { name: 'Alerts' }).or(set.getByRole('button', { name: 'Alerts', exact: true })).first().click()
  await set.getByRole('switch', { name: 'Sounds', exact: true }).click(); await set.getByRole('switch', { name: 'Quiet sea while you focus' }).click()
  await set.getByRole('group', { name: 'What makes a sound' }).scrollIntoViewIfNeeded(); await shot(p, 'sounds')
  // Quiet hours would keep everything still when this runs at night.
  await set.getByRole('switch', { name: /quiet hours/i }).first().evaluate((e) => { if (e.getAttribute('aria-checked') === 'true') e.click() })
  await set.getByRole('group', { name: 'What makes a sound' }).getByRole('button', { name: 'Opening and closing' }).click()
  await p.keyboard.press('Escape'); await set.waitFor({ state: 'detached' }); const t = await tones()
  await p.keyboard.press('n'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.waitForTimeout(200)
  check('a group that is off stays silent', await tones() === t)
  await p.keyboard.press('f'); check('a focus block starts with a sound and the sea', await until(async () => await tones() >= t + 5), `${await tones() - t} tones`)
  await p.context().close()
}

async function model() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  p.setDefaultTimeout(20_000)
  const sent = []
  await p.route('https://generativelanguage.googleapis.com/**', (route) => {
    const r = route.request()
    sent.push(r.method())
    const text = JSON.stringify({ kind: 'task', title: 'Read about tides' })
    return route.fulfill({ json: r.method() === 'GET'
      ? { models: [{ name: 'models/example', supportedGenerationMethods: ['generateContent'] }] }
      : { candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] } })
  })
  const box = p.locator('.palette input')
  const bar = async (text) => { await p.keyboard.press('Control+k'); await box.fill(text); await p.waitForTimeout(250) }
  const close = async () => { await p.keyboard.press('Escape'); await p.locator('dialog[open]').waitFor({ state: 'detached' }) }
  const settings = async () => { await p.keyboard.press(','); await p.getByRole('button', { name: 'Connections', exact: true }).click() }
  const setup = p.getByRole('region', { name: 'Command bar model' })
  const offer = p.getByRole('button', { name: 'Ask your model' })
  await p.getByRole('button', { name: 'Skip setup' }).click()
  for (const t of ['switch to 2d', 'theme Alexandria']) { await bar(t); await p.keyboard.press('Enter'); await box.waitFor({ state: 'detached' }) }
  await bar('Why do tides rise?')
  check('model is off at first', !await offer.count() && !sent.length)
  await close()
  await settings()
  await setup.getByLabel('Model key').fill('fixture-model-secret')
  check('pasting does not send', !sent.length)
  await setup.getByRole('button', { name: 'Test' }).click()
  await setup.getByLabel('Chat model').selectOption('example')
  const toggle = setup.getByRole('switch', { name: 'Ask your model' })
  check('test only reads the list and leaves it off', sent.join() === 'GET' && await toggle.getAttribute('aria-checked') === 'false')
  await toggle.click()
  await shot(p, 'model-settings')
  await p.setViewportSize({ width: 390, height: 844 })
  await setup.scrollIntoViewIfNeeded(); await shot(p, 'model-phone')
  await close()
  await bar('what is due')
  check('local answers still come first', !await offer.count())
  await box.fill('Why do tides rise?'); await offer.waitFor()
  await p.keyboard.press('Enter')
  check('Enter in the field does not ask', await offer.isVisible() && sent.join() === 'GET')
  await offer.click()
  await p.getByRole('button', { name: 'Save task' }).waitFor()
  await shot(p, 'model-preview')
  const task = p.locator('.w-tasks li', { hasText: 'Read about tides' })
  check('a suggestion waits', sent.join() === 'GET,POST' && !await task.count())
  await p.getByRole('button', { name: 'Save task' }).click()
  await p.setViewportSize({ width: 1360, height: 900 })
  check('explicit save adds the task', await until(async () => await task.count() === 1))
  await settings(); await setup.getByRole('button', { name: 'Remove' }).click()
  await setup.getByText(/key removed/).waitFor()
  await close(); await bar('Why do tides rise?')
  check('removing the key removes the offer', !await offer.count() && sent.length === 2)
  await p.context().close()
}

async function file() {
  // A calendar from a file, from the place where a link is asked for, and what a link for people gets as an answer.
  const p = await open({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce', hasTouch: true }); p.setDefaultTimeout(9000)
  await p.getByRole('button', { name: 'Skip setup' }).click()
  const dialog = async () => { await p.keyboard.press(','); await p.getByRole('button', { name: 'Connections', exact: true }).click(); await p.getByRole('button', { name: /^Calendar link/ }).first().click(); await p.locator('dialog.connect').waitFor() }
  await dialog(); const d = p.locator('dialog.connect')
  await d.getByLabel('Calendar URL').fill('https://calendar.google.com/calendar/u/1?cid=abc'); await d.getByRole('button', { name: 'Test and connect' }).click()
  check('a Google link for people says which one to copy', await until(async () => /basic\.ics/.test(await d.innerText())) && await d.isVisible()); await shot(p, 'ics-link')
  const give = async (name, text) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), d.getByRole('button', { name: 'Add an .ics file' }).click()]); await c.setFiles({ name, mimeType: 'text/calendar', buffer: Buffer.from(text) }) }
  await give('page.ics', '<html>no</html>')
  check('a file that is no calendar is refused', await until(() => p.getByText('That file is not a calendar').isVisible()) && await d.isVisible())
  const t = new Date(Date.now() + 36e5).toISOString().replace(/[-:]|\.\d+/g, ''), e = new Date(Date.now() + 72e5).toISOString().replace(/[-:]|\.\d+/g, '')
  await give('school.ics', `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART:${t}\r\nDTEND:${e}\r\nSUMMARY:Lecture on tides\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`)
  await d.waitFor({ state: 'detached' }); await p.keyboard.press('Escape')
  check('its events are on the dashboard', await until(async () => (await p.getByText('Lecture on tides').count()) > 0)); await shot(p, 'ics-file')
  await p.context().close()
}

async function cloud() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] }); p.setDefaultTimeout(9000)
  await p.getByRole('button', { name: 'Skip setup' }).click()
  await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('token log'); await p.locator('.palette').getByRole('option', { name: /Token log/ }).first().click()
  const d = p.locator('dialog[open]').last(); await d.getByRole('radio', { name: 'Cloud', exact: true }).or(d.getByRole('button', { name: 'Cloud', exact: true })).first().click()
  await d.getByRole('button', { name: 'Copy the request' }).click()
  check('the request for a cloud session is copied', /pharos-usage-/.test(await p.evaluate(() => navigator.clipboard.readText())))
  const day = new Date().toISOString(), row = (id, n) => JSON.stringify({ type: 'assistant', timestamp: day, cwd: 'Cloud session', message: { id, model: 'claude-opus-5-6', usage: { input_tokens: n, output_tokens: 0 } } })
  const give = async (...rows) => { const [c] = await Promise.all([p.waitForEvent('filechooser'), d.getByRole('button', { name: 'Add usage files' }).click()]); await c.setFiles({ name: 'pharos-usage-abc.jsonl', mimeType: 'text/plain', buffer: Buffer.from([JSON.stringify({ pharos: 'usage', session: 'abc-1' }), ...rows].join('\n')) }) }
  await give(row('a', 1000)); await d.getByText(/tokens over 1 reply/).waitFor()
  await give(row('a', 1000), row('b', 4000)); await d.getByText(/tokens over 2 replies/).waitFor()
  check('a newer file of the same session takes its place', await d.locator('.cloud-use li').count() === 1 && /5(\.0)?K tokens/i.test(await d.locator('.cloud-use li').innerText()), await d.locator('.cloud-use li').innerText()); await shot(p, 'cloud-use')
  await d.getByRole('radio', { name: 'Usage', exact: true }).or(d.getByRole('button', { name: 'Usage', exact: true })).first().click()
  check('it counts in the totals', await until(async () => /5(\.0)?K tokens over 2 replies/i.test((await d.locator('.ledger-top').innerText()).replace(/\s+/g, ' '))))
  await p.context().close()
}

/** The natural voices, with a made-up worker in place of the 120 MB. */
async function voice() {
  const c = await browser.newContext({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await c.route((u) => u.hostname !== 'localhost', (r) => r.abort())
  await c.addInitScript(() => {
    localStorage.setItem('pharos:demo', '1'); window.voiceAsked = []
    const Real = window.Worker
    window.Worker = function (url, o) {
      if (!String(url).includes('voice-worker')) return new Real(url, o)
      const w = { onmessage: null, terminate() { clearInterval(w.t) }, postMessage(m) {
        window.voiceAsked.push(m)
        const tell = (d) => w.onmessage?.({ data: d })
        let at = 0
        if (m.do === 'get') w.t = setInterval(() => { at += 6e6; if (at < 118e6) tell({ is: 'progress', bytes: at }); else { clearInterval(w.t); tell({ is: 'got' }) } }, 100)
        if (m.do === 'make') setTimeout(() => { tell({ is: 'sound', n: m.n, data: new Float32Array(12000), ms: 50 }); tell({ is: 'end', n: m.n }) }, 50)
      } }
      return w
    }
  })
  const p = await c.newPage(); p.on('pageerror', (e) => problems.push(e.message))
  await p.goto(`http://localhost:${PORT}/`); await p.waitForSelector('.stage')
  await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('buddy voice'); await p.waitForTimeout(250); await p.keyboard.press('Enter')
  const box = p.locator('dialog.settings'), asked = () => p.evaluate(() => window.voiceAsked)
  await box.getByRole('switch', { name: 'Speak out loud' }).click()
  const get = box.getByRole('button', { name: /^Download \d+ MB/ })
  check('the natural voices are offered with their size, and nothing is fetched by itself', await get.waitFor({ timeout: 4000 }).then(() => true, () => false) && !(await asked()).length)
  await get.scrollIntoViewIfNeeded(); await shot(p, 'voice-offer')
  await get.click(); check('the download shows how far it is', await box.getByRole('progressbar').waitFor({ timeout: 2000 }).then(() => true, () => false)); await shot(p, 'voice-coming')
  await box.getByRole('button', { name: 'Cancel' }).click(); check('and can be cancelled', await get.isVisible())
  await get.click()
  const pick = box.getByRole('combobox', { name: /'s voice$/ }); await pick.waitFor({ timeout: 6000 })
  await box.getByRole('button', { name: 'Listen' }).click()
  check('Listen speaks with the voice of this buddy', await until(async () => (await asked()).some((m) => m.do === 'make' && m.voice === 'af_heart'), 3000))
  await pick.selectOption('am_puck')
  check('another voice can be picked and is heard at once', await until(async () => (await asked()).some((m) => m.do === 'make' && m.voice === 'am_puck'), 3000) && await box.getByText('Puck speaks for').isVisible()); await shot(p, 'voice-here')
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500); await pick.scrollIntoViewIfNeeded().catch(() => {}); await shot(p, 'voice-phone')
  check('and it fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.setViewportSize({ width: 1360, height: 900 })
  await box.getByRole('button', { name: 'Remove the download' }).click(); check('the download can be removed', await get.waitFor({ timeout: 3000 }).then(() => true, () => false))
  await c.close()
}

/** The bar at the top: few buttons with names, everything else in one menu, and all of it by keyboard and in the command bar. */
async function topbar() {
  const plain = (t) => t.toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/ +/g, ' ').trim()
  const lines = (p) => p.locator('.menu > button:not(:disabled)').evaluateAll((l) => l.map((x) => (x.querySelector('b') ?? x.querySelector('.ml')).textContent))
  /** What a buddy's body covers of the bar, and what in the bar sticks out or lies over something else. */
  const bar = (p) => p.evaluate(() => {
    const top = document.querySelector('.top'), all = [...top.querySelectorAll('button')].filter((x) => x.getBoundingClientRect().width), slot = top.querySelector('.buddy-slot').getBoundingClientRect(), bad = []
    const cut = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    const loose = all.filter((x) => !x.closest('.pages'))
    for (const x of loose) { const r = x.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth) bad.push(`${x.textContent} is off the screen`); if (cut(r, slot)) bad.push(`${x.textContent} stands where the buddy does`); for (const y of loose) if (x !== y && cut(r, y.getBoundingClientRect())) bad.push(`${x.textContent} on ${y.textContent}`) }
    const pages = top.querySelector('.pages')?.getBoundingClientRect(); if (pages) for (const x of loose) if (cut(x.getBoundingClientRect(), pages)) bad.push(`${x.textContent} on the page names`)
    return { bad, slot: Math.round(slot.width), high: Math.round(top.getBoundingClientRect().height - (parseFloat(top.style.getPropertyValue('--says')) || 0)), do: [...top.querySelectorAll('.top-do button')].filter((x) => x.getBoundingClientRect().width).map((x) => [x.getAttribute('aria-label'), x.title, x.querySelector(':scope > span')?.getBoundingClientRect().width > 8]) }
  })
  const d = await open({ viewport: { width: 1360, height: 900 } }, true); await d.waitForTimeout(1500); await shot(d, 'topbar')
  let now = await bar(d)
  check('four things to press are left on the right, each with its name', now.do.length === 4 && now.do.every(([, , named]) => named), JSON.stringify(now.do))
  check('and their tips say the key', now.do.filter(([, t]) => /\((Ctrl K|Cmd K|E|N)\)$/.test(t)).length === 3, now.do.map((x) => x[1]).join(', '))
  check('nothing lies over anything in the bar, and the buddy has its place', !now.bad.length && now.slot >= 44 && now.high === 64, `${now.bad.join(', ')} ${now.slot} ${now.high}`)
  const menu = d.getByRole('button', { name: 'Menu', exact: true }); await menu.click(); await shot(d, 'topbar-menu')
  check('the menu is all in sight', await d.locator('.menu').evaluate((m) => m.scrollHeight <= m.clientHeight + 1 && m.getBoundingClientRect().bottom <= innerHeight))
  const names = await lines(d); check('and has what stood in the bar', ['Settings', 'Looks', 'Statistics', 'Rules', 'All keys', 'Minimal', 'Island', 'What is in each mode', 'Pop out this page'].every((n) => names.includes(n)), names.join(', '))
  await d.keyboard.press('ArrowDown'); check('the arrows move in it', await d.evaluate(() => document.activeElement.textContent.startsWith('Looks')))
  await d.keyboard.press('Escape'); check('Escape closes it and goes back to its button', !(await d.locator('.menu').count()) && await menu.evaluate((x) => x === document.activeElement))
  await d.getByRole('button', { name: /^Layout:/ }).click(); names.push(...(await lines(d))); await d.keyboard.press('Escape')
  await d.locator('.pages > button').first().click({ button: 'right' }); await d.locator('.menu').waitFor(); names.push(...(await lines(d)).filter((n) => n !== 'Arrange this page')); await d.keyboard.press('Escape')
  const missing = []
  for (const n of [...new Set([...names, 'Edit this layout', 'Your day', 'Open signals', 'Add a page', 'Add a widget'])]) {
    await d.keyboard.press('Control+k'); await d.locator('.palette input').fill(n)
    if (!(await until(async () => (await d.locator('.palette [cmdk-item]').allInnerTexts()).some((t) => plain(t).includes(plain(n))), 1500))) missing.push(n)
    await d.keyboard.press('Escape'); await d.locator('.palette').waitFor({ state: 'detached' })
  }
  check('the command bar has every one of them', !missing.length, missing.length ? `not: ${missing.join(', ')}` : `${new Set(names).size} from the menus`)
  const wrong = []
  for (const [k, title] of [['n', /Signals/], ['t', /Looks/], ['s', /Statistics|numbers/i], ['r', /Rules/], [',', /Settings/], ['a', /./], ['?', /keys/i]]) { await d.keyboard.press(k); if (!(await until(() => d.locator('dialog[open]').filter({ hasText: title }).count(), 3000))) wrong.push(k); await d.keyboard.press('Escape'); await d.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {}) }
  await d.keyboard.press('e'); if (!(await until(() => d.locator('.board.editing').count(), 2000))) wrong.push('e'); await shot(d, 'topbar-edit'); now = await bar(d); if (now.bad.length) wrong.push(...now.bad); await d.keyboard.press('e')
  await d.keyboard.press('2'); if (!(await until(async () => (await d.locator('.pages > button').nth(1).getAttribute('aria-current')) === 'page', 2000))) wrong.push('2')
  check('the keys still do what they did', !wrong.length, wrong.join(', '))
  const tight = []
  for (const w of [1280, 1100, 1000, 900, 780]) { await d.setViewportSize({ width: w, height: 800 }); await d.waitForTimeout(350); const x = await bar(d); if (x.bad.length || x.do.length !== 4 || x.slot < 44) tight.push(`${w}: ${x.bad.join(', ')} ${x.do.length}`); if (w === 900) await shot(d, 'topbar-900') }
  await d.setViewportSize({ width: 1360, height: 900 }); await d.getByRole('button', { name: 'Add a page' }).click(); await d.getByRole('textbox', { name: 'Name the new page' }).fill('Third'); await d.keyboard.press('Enter'); await d.waitForTimeout(500); await d.keyboard.press('Escape'); await d.waitForTimeout(400); await shot(d, 'topbar-three')
  now = await bar(d); check('with a third page the names of the buttons stay', now.do.slice(1).every(([, , named]) => named) && !now.bad.length, JSON.stringify(now))
  check('and it fits on every width between', !tight.length, tight.join(' | ')); await d.context().close()

  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, true); await m.waitForTimeout(1500); await shot(m, 'topbar-phone')
  now = await bar(m); check('on a phone one menu button is left there, as big as a finger', now.do.length === 1 && !now.bad.length && now.slot >= 44 && await m.locator('.top-do button:visible').evaluate((x) => { const r = x.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 }), `${now.bad.join(', ')} ${JSON.stringify(now.do)}`)
  await m.getByRole('button', { name: 'Menu', exact: true }).tap(); await m.waitForTimeout(250); await shot(m, 'topbar-phone-menu')
  const on = await m.locator('.menu').evaluate((x) => { const r = x.getBoundingClientRect(); return { in: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, low: Math.min(...[...x.querySelectorAll('button')].map((b) => b.getBoundingClientRect().height)) } })
  check('its lines are big enough and on the screen', on.in && on.low >= 44, JSON.stringify(on)); await m.getByRole('menuitem', { name: 'Looks' }).tap(); check('and Looks opens from it', await until(() => m.getByRole('dialog', { name: 'Looks' }).count()))
  await m.context().close()
}

/** Room below the bar, so that somebody of the crew can hang there, on a wide screen and on a narrow one. */
async function hanging() {
  const p = await open({ viewport: { width: 1360, height: 900 } }); await p.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  await p.getByRole('button', { name: 'Add a page' }).click(); await p.getByRole('textbox', { name: 'Name the new page' }).fill('Empty'); await p.keyboard.press('Enter'); await p.locator('.board.editing, .blank').first().waitFor(); await p.keyboard.press('Escape')
  for (const [w, h, name] of [[1360, 900, 'wide'], [390, 844, 'phone']]) {
    await p.setViewportSize({ width: w, height: h }); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(1200)
    await until(async () => !(await p.locator('.mate[data-hang="1"]').count()), 12000)
    const touch = p.locator('.mate:not([data-gone="1"]) .mate-touch').first(), hangs = p.locator('.mate[data-hang="1"]'), there = await until(() => touch.count(), 9000)
    let hung = false, said = ''
    for (let i = 0; there && i < 4 && !hung; i++) {
      await touch.evaluate((x) => x.click()); const ask = p.getByRole('button', { name: 'Hang from the bar' })
      if (await ask.waitFor({ timeout: 2500 }).then(() => true, () => false)) { await ask.evaluate((x) => x.click()); hung = await until(() => hangs.count(), 5000) }
      if (!hung) { said = (await p.locator('.mate-card').innerText().catch(() => '')).slice(0, 160); await p.keyboard.press('Escape') }
    }
    await p.waitForTimeout(250); await shot(p, `topbar-hang-${name}`); check(`somebody can hang from the bar (${name})`, hung, hung ? '' : there ? said : 'nobody is there')
    if (!hung) continue
    const over = await hangs.first().evaluate((m) => { const r = m.getBoundingClientRect(), b = { l: r.left + r.width * 0.24, r: r.right - r.width * 0.24, t: r.top + r.height * 0.2, b: r.bottom - r.height * 0.05 }; return [...document.querySelectorAll('.top button, .card, .blank button, .blank h2, .blank p, .phone-bar')].filter((x) => { const q = x.getBoundingClientRect(); return q.width && q.left < b.r && q.right > b.l && q.top < b.b && q.bottom > b.t }).map((x) => x.textContent.slice(0, 20)) })
    check(`and covers nothing there (${name})`, !over.length, over.join(', '))
  }
  await p.context().close()
}

/** Rows that go from one widget to another: with the mouse, over its handle, and from their menu. */
async function across() {
  const d = await bare(['Weekly planner', 'Shared task board', 'Priority matrix', 'Photo frame', 'Notes', 'Checklist']); d.setDefaultTimeout(9000)
  const card = (t) => last(d, t), tasks = d.locator('.board .card.w-tasks').first(), says = () => d.locator('.toasts p').last().innerText(), undo = () => d.getByRole('button', { name: 'Undo', exact: true }).last().click()
  await tasks.locator('form input, input').first().fill('Essay'); await d.keyboard.press('Enter'); const essay = tasks.locator('li', { hasText: 'Essay' }); await essay.waitFor()
  const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
  /** Takes hold of one thing and goes to another, wherever that is on the page. */
  const lift = async (from, to) => {
    await from.evaluate((e) => e.scrollIntoView({ block: 'center' })); await d.waitForTimeout(80); await d.mouse.move(...await middle(from)); await d.mouse.down(); await d.mouse.move(...(await middle(from)).map((n) => n + 12))
    await to.evaluate((e) => e.scrollIntoView({ block: 'center' })); await d.waitForTimeout(80); await d.mouse.move(...await middle(to), { steps: 3 }); await d.waitForTimeout(60)
  }
  const week = card('weekplan'), days = week.locator('[data-day]:not([data-day=""])'), at = days.nth(6), on = (l) => l.locator('.l-card', { hasText: 'Essay' }).count()
  await lift(essay.locator('.task-text'), at); await shot(d, 'across-day')
  check('a task held over a day of the weekly planner lights that day up', await d.locator('[data-lands]').count() === 1 && await at.getAttribute('data-lands') === 'yes' && /Drop to do it on/.test(await d.locator('.stack-ghost').innerText()))
  await d.mouse.up(); check('letting go puts it on that day', await until(async () => await on(at) === 1 && !await d.locator('[data-lands], .stack-ghost').count(), 3000)); check('and that is said', /It is on .+ now/.test(await says()))
  check('it is not opened by that', await essay.locator('input').count() === 0)
  await undo(); check('and undone', await until(async () => await on(at) === 0 && await on(week.locator('.wk-tray')) === 1, 3000))
  await lift(essay.locator('.task-text'), at); await d.keyboard.press('Escape'); await d.mouse.up(); check('Escape lets go of it where it was', await on(at) === 0 && !await d.locator('.stack-ghost').count())
  const doing = card('ownboard').locator('.kan-col').nth(1); await lift(essay.locator('.task-text'), doing); await d.mouse.up(); check('a task goes into a column', await until(async () => await on(doing) === 1, 3000)); await undo(); check('and back', await until(async () => await on(doing) === 0, 3000))
  const quad = card('eisenhower').locator('[data-quad="1"]'); await lift(card('ownboard').locator('.l-card .grip').first(), quad); await d.mouse.up(); check('a card goes from the board to the matrix by its handle', await until(async () => await on(quad) === 1, 3000)); await undo()
  const frame = card('photos'); await lift(essay.locator('.task-text'), frame); const no = frame.locator('.landing'); await shot(d, 'across-no')
  check('a frame says why a task cannot go there', await no.getAttribute('data-no') !== null && /Only pictures/.test(await no.innerText())); await d.mouse.up(); check('and says it again when it is let go', await until(async () => /Only pictures/.test(await says()) && !await no.count(), 3000))
  const notes = d.locator('.board .card.w-notes').last(); await lift(essay.locator('.task-text'), notes); await shot(d, 'across-card'); check('the whole card of the notes shows a drop', /make a note/.test(await notes.locator('.landing').innerText())); await d.mouse.up()
  const memo = notes.locator('.note:not(.add)', { hasText: 'Essay' }); check('and a note comes of it', await memo.waitFor().then(() => true, () => false))
  const list = card('checklist'); await lift(memo, list); await d.mouse.up(); const line = list.locator('li', { hasText: 'Essay' }); check('a note goes on a checklist', await line.waitFor().then(() => true, () => false)); check('and stays a note, not opened', await memo.count() === 1)
  await undo(); check('that is undone as well', await until(async () => await line.count() === 0, 3000))
  // Without a pointer.
  await essay.locator('.task-text').focus(); await d.waitForTimeout(400); await d.keyboard.press('Shift+F10'); const menu = d.getByRole('menu'); await menu.waitFor(); await menu.getByRole('menuitem', { name: 'Put it in another widget' }).focus(); await d.keyboard.press('Enter')
  const box = d.getByRole('dialog', { name: /Put "Essay" in/ }); await box.waitFor(); await shot(d, 'across-menu')
  check('the menu of the row leads to the same places', await box.getByRole('group', { name: 'Weekly planner' }).isVisible() && await box.getByRole('button', { name: 'Checklist' }).isVisible()); check('and only to ones that would take it', await box.getByText('Photo frame').count() === 0 && await box.getByRole('button', { name: 'Tasks', exact: true }).count() === 0)
  await box.getByRole('group', { name: 'Custom board' }).getByRole('button', { name: 'Doing' }).focus(); await d.keyboard.press('Enter'); check('all with the keyboard', await until(async () => await on(doing) === 1 && !await box.count(), 3000)); await undo(); check('and undone the same way', await until(async () => await on(doing) === 0, 3000))
  await d.context().close()
}
/** The calendar and the focus timer of the demo, then the same by hand on a phone. */
async function across2() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true), card = (t) => d.locator(`.board .card.w-${t}`).first(); d.setDefaultTimeout(9000)
  const tasks = card('tasks'), cal = card('calendar'), says = () => d.locator('.toasts p').last().innerText(); await cal.locator('.cal').waitFor(); await tasks.locator('.task-text').first().waitFor()
  const row = tasks.locator('li:not(.done)').first(), name = await row.locator('.task-text').innerText()
  const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2] }
  const lift = async (from, to) => { await from.evaluate((e) => e.scrollIntoView({ block: 'center' })); await d.waitForTimeout(80); await d.mouse.move(...await middle(from)); await d.mouse.down(); await d.mouse.move(...(await middle(from)).map((n) => n + 12)); await to.evaluate((e) => e.scrollIntoView({ block: 'center' })); await d.waitForTimeout(80); await d.mouse.move(...await middle(to), { steps: 3 }); await d.waitForTimeout(60) }
  const days = cal.locator('.week button[data-day]'), n = await days.evaluateAll((l) => { const i = l.findIndex((x) => x.classList.contains('today')); return i === 6 ? 5 : 6 }), day = days.nth(n)
  check('the calendar does not show tasks before', await cal.locator('.cal-task').count() === 0)
  await lift(row.locator('.task-text'), day); await shot(d, 'across-calendar'); check('a task held over a day of the calendar lights it up', await day.getAttribute('data-lands') === 'yes' && /Drop to do it on/.test(await d.locator('.stack-ghost').innerText()))
  await d.mouse.up(); check('dropping says that the calendar shows tasks now', await until(async () => /shows your tasks as well/.test(await says()), 3000), await says()); await day.click()
  const there = cal.locator('.cal-task', { hasText: name }); check('and the task is on that day', await there.waitFor().then(() => true, () => false)); await shot(d, 'across-calendar-task')
  await d.getByRole('button', { name: 'Undo', exact: true }).last().click(); check('undo takes both back', await until(async () => await cal.locator('.cal-task').count() === 0, 3000))
  const focus = card('focus'); if (await focus.getByRole('button', { name: 'Stop', exact: true }).count()) await focus.getByRole('button', { name: 'Stop', exact: true }).click()
  await lift(row.locator('.task-text'), focus); await d.mouse.up(); check('a task on the focus timer starts it', await until(async () => (await focus.innerText()).includes(name) && await focus.getByRole('button', { name: 'Pause' }).count() === 1, 3000))
  await lift(row.locator('.task-text'), focus); check('a second one is refused in words', /already on/.test(await focus.locator('.landing[data-no]').innerText())); await d.mouse.up()
  await d.context().close()

  const p = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce' }, true); p.setDefaultTimeout(9000)
  const t = p.locator('.board .card.w-tasks').first(); await t.waitFor(); await t.scrollIntoViewIfNeeded(); await p.waitForTimeout(500)
  const cdp = await p.context().newCDPSession(p), hold = holder(p, cdp), r = t.locator('li:not(.done)').first()
  await hold(r.locator('.task-text')); const menu = p.getByRole('menu'); await menu.waitFor(); await menu.getByRole('menuitem', { name: 'Put it in another widget' }).tap(); const box = p.getByRole('dialog', { name: /^Put / }); await box.waitFor(); await p.waitForTimeout(400); await shot(p, 'across-phone')
  const fit = await box.evaluate((x) => ({ wide: x.scrollWidth <= x.clientWidth + 1, tall: [...x.querySelectorAll('.put-in, .put-spot')].every((b) => b.getBoundingClientRect().height >= 38) })); check('on a phone the places are easy to hit and fit', fit.wide && fit.tall, JSON.stringify(fit))
  await box.getByRole('button', { name: 'Deadlines', exact: true }).tap(); check('and one press puts it there', await until(async () => /Deadline added/.test(await p.locator('.toasts p').last().innerText()), 3000))
  await p.context().close()
}
/** Everybody of the crew stays in sight: next to each other, behind the main buddy, and out of the way of a press. */
async function appCrew() {
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  await p.keyboard.press('r')
  await p.getByRole('button', { name: 'New rule', exact: true }).click()
  const form = p.locator('.rule-edit')
  await form.getByLabel('Name of the rule').fill('Editor tools')
  await form.getByLabel('When', { exact: true }).selectOption('app')
  await form.getByPlaceholder('Like Code or Spotify').fill('Editor')
  const action = form.getByLabel('Do', { exact: true }).last()
  await action.selectOption('buddy')
  await form.getByLabel('Main buddy').selectOption('wisp')
  for (const name of ['Shortcuts deck', 'Tasks']) {
    await form.getByRole('button', { name: 'And also' }).click()
    await action.selectOption('widget')
    const widget = form.getByLabel('Widget to pop out').last()
    await widget.selectOption(await widget.locator('option').filter({ hasText: name }).first().getAttribute('value'))
  }
  await form.getByRole('button', { name: 'And also' }).click()
  await action.selectOption('profile')
  await form.getByRole('button', { name: 'Save the rule' }).click()
  const rule = p.locator('.rule-words').filter({ hasText: 'Editor tools' })
  check('an app rule names its buddy, both widgets and layout', /Wisp.*Shortcuts deck.*Tasks.*layout/.test(await rule.innerText()))
  await rule.click()
  check('the choices survive reopening the rule', await form.getByLabel('Main buddy').inputValue() === 'wisp' && await form.getByLabel('Widget to pop out').count() === 2)
  await action.selectOption('hideCrew')
  check('a game can hide the crew temporarily', await form.getByText(/For a game in a window/).isVisible())
  // The overlay page can draw in Chromium. Native stacking and input need Windows.
  await p.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('pharos-demo:state')
    request.onsuccess = () => {
      const tx = request.result.transaction('stores', 'readwrite')
      const store = tx.objectStore('stores')
      const read = store.get('settings')
      read.onsuccess = () => {
        const record = read.result ?? { version: 0, rev: 'test', state: {} }
        Object.assign(record.state, { roam: { area: 'window' }, buddyDetail: '2d' })
        store.put(record, 'settings')
      }
      tx.oncomplete = () => { request.result.close(); resolve() }
      tx.onabort = () => reject(tx.error)
    }
  }))
  await p.setViewportSize({ width: 1000, height: 300 })
  await p.goto(`http://localhost:${PORT}/?role=buddy`)
  const seated = () => p.evaluate(() => {
    const lead = document.querySelector('.buddy')?.getBoundingClientRect()
    const mates = [...document.querySelectorAll('.crew[inert] .mate[data-gone=""]')].map(m => m.getBoundingClientRect())
    return lead && mates.length > 0 && mates.every((m, i) => m.left >= 0 && m.right <= innerWidth &&
      (m.right <= lead.left || m.left >= lead.right) && (!i || mates[i - 1].right <= m.left))
  })
  check('the sitting crew leaves room for the main buddy', await until(seated, 15000))
  await p.setViewportSize({ width: 480, height: 260 })
  check('the crew fits a shorter ledge', await until(seated))
  await p.context().close()
}

async function mates() {
  const p = await open({ viewport: { width: 1360, height: 900 } }, true); await p.locator('.mate').first().waitFor({ state: 'attached' })
  await fromMenu(p, 'Settings'); const set = p.locator('dialog[open]'); await set.getByRole('button', { name: 'Crew', exact: true }).first().click(); const pick = set.locator('.crew-pick button'); await pick.first().waitFor()
  for (let i = 0; i < 20 && await set.locator('.crew-pick button[aria-pressed="true"]').count() < 6; i++) await set.locator('.crew-pick button[aria-pressed="false"]').first().click()
  await set.getByRole('group', { name: 'How much they move' }).getByRole('button', { name: 'Active' }).click().catch(() => {}); await p.keyboard.press('Escape'); await set.waitFor({ state: 'detached' })
  const all = p.locator('.mate'); check('six of them are aboard', await until(async () => await all.count() === 6, 9000), `${await all.count()}`)
  const inSight = () => p.evaluate(() => [...document.querySelectorAll('.mate')].filter((m) => m.dataset.gone !== '1').length); await until(async () => await inSight() === 6, 9000); await p.waitForTimeout(3000)
  // Every frame of a while, also while the page moves away under their feet.
  const seen = await p.evaluate(() => new Promise((done) => {
    const out = { least: 99, frames: 0, under: 0, caught: 0, off: {}, close: {} }, from = performance.now()
    const look = () => {
      const t = performance.now() - from, l = [...document.querySelectorAll('.mate')]
      if (t > 3000 && t < 3100) scrollTo(0, 420); if (t > 6000 && t < 6100) scrollTo(0, 0)
      out.frames++; out.least = Math.min(out.least, l.filter((m) => m.dataset.gone !== '1' && getComputedStyle(m).visibility === 'visible').length)
      const at = l.map((m) => { const r = m.getBoundingClientRect(); return { r, x: r.left + r.width / 2, y: r.top + r.height * 0.86, m } })
      for (const { r, x, m } of at) { const o = out.off[m.dataset.mate] ??= { most: 0 }; o.since = x < 0 || x > innerWidth || r.top > innerHeight || r.bottom < 0 ? o.since ?? t : undefined; o.most = Math.max(o.most, o.since === undefined ? 0 : t - o.since); if (m.dataset.under === '1') { out.under++; if (getComputedStyle(m.querySelector('.mate-touch')).pointerEvents !== 'none') out.caught++ } }
      for (const a of at) for (const b of at) if (a.m.dataset.mate < b.m.dataset.mate) { const k = `${a.m.dataset.mate} ${b.m.dataset.mate}`, both = [a, b].every(({ m }) => m.dataset.mood === 'idle' || m.dataset.mood === 'act') && Math.abs(a.x - b.x) < a.r.width * 0.6 && Math.abs(a.y - b.y) < 40; const c = out.close[k] ??= { now: 0, most: 0 }; c.since = both ? c.since ?? t : undefined; c.most = Math.max(c.most, both ? t - c.since : 0) }
      if (t < 10000) requestAnimationFrame(look); else done({ ...out, off: Math.max(...Object.values(out.off).map((c) => c.most)), close: Math.max(...Object.values(out.close).map((c) => c.most)) })
    }
    look()
  })); await shot(p, 'mates')
  check('none of them ever goes out of sight', seen.least === 6, JSON.stringify(seen)); check('and when the page moves they are soon back on the screen', seen.off < 2000, `${Math.round(seen.off)} ms`)
  check('a press goes through whoever stands in front of something', !seen.caught)
  check('two that stand still are soon apart', seen.close < 1500, `${Math.round(seen.close)} ms`)
  check('they are drawn behind the main buddy', await p.evaluate(() => +getComputedStyle(document.querySelector('.crew')).zIndex < +getComputedStyle(document.querySelector('.buddy')).zIndex))
  // A wheel, there and back. What counts is every frame until the page has settled.
  await p.mouse.move(680, 500); const rolled = p.evaluate(() => new Promise((done) => {
    const from = performance.now(), was = new Map(), out = { most: 0, who: '', frames: 0, moved: 0 }; let last = -1e9, y = scrollY
    const look = () => {
      const now = performance.now(); if (scrollY !== y) { out.moved += Math.abs(scrollY - y); y = scrollY; last = now }
      for (const m of document.querySelectorAll('.mate')) { const t = new DOMMatrix(m.style.transform), b = was.get(m), far = b ? Math.hypot(t.e - b.e, t.f - b.f) : 0; was.set(m, t); if (now - last < 150) { out.frames++; if (far > out.most) { out.most = far; out.who = `${m.dataset.mate} ${m.dataset.mood}` } } }
      if (now - from < 5000) requestAnimationFrame(look); else done(out)
    }
    requestAnimationFrame(look)
  }))
  for (const by of [120, 120, 120, 120, 0, -120, -120, -120, -120, 0, 120, 120, 120, 0, -120, -120, -120]) { if (by) await p.mouse.wheel(0, by); await p.waitForTimeout(by ? 90 : 600) }
  const roll = await rolled; check('they glide along with a wheel, and never jump', roll.moved > 600 && roll.frames > 60 && roll.most <= 31, JSON.stringify(roll))
  await fromMenu(p, 'Settings'); check('an open dialog still sends them away', await until(async () => await inSight() === 0, 5000)); await p.keyboard.press('Escape'); check('and they come back', await until(async () => await inSight() === 6, 5000))
  await p.getByRole('button', { name: 'Edit layout' }).click(); check('so does editing the layout', await until(async () => await inSight() === 0, 5000)); await p.context().close()
}
/** The main buddy waves at somebody of the crew who walks past, and an open dialog ends that. */
async function company() {
  const p = await open({ viewport: { width: 1360, height: 900 } }); await p.getByRole('button', { name: /^(Skip|Close)/ }).first().click()
  await p.getByRole('button', { name: 'Add a page' }).click(); await p.getByRole('textbox', { name: 'Name the new page' }).fill('Empty'); await p.keyboard.press('Enter'); await p.locator('.board.editing, .blank').first().waitFor(); await p.keyboard.press('Escape')
  // On a narrow page, with everybody lively, somebody comes by soon.
  await fromMenu(p, 'Settings'); const set = p.locator('dialog[open]'); await set.getByRole('button', { name: 'Crew', exact: true }).first().click(); await set.getByRole('radiogroup', { name: 'How much they move' }).or(set.getByRole('group', { name: 'How much they move' })).getByText('Energetic').click(); await p.keyboard.press('Escape'); await set.waitFor({ state: 'detached' }); await p.setViewportSize({ width: 800, height: 900 })
  const met = await until(() => p.locator('.buddy[data-company="greet"]').count(), 100000); await p.waitForTimeout(300); await shot(p, 'company')
  check('it greets somebody who walks past', met); if (!met) { await p.context().close(); return }
  await p.keyboard.press(','); await p.locator('dialog[open]').waitFor(); check('and stops for a dialog', await until(async () => !(await p.locator('.buddy[data-company]').count()), 2500)); await p.context().close()
}
/** The main buddy can be dropped onto the dashboard clock digits without hiding the time, and gently thrown visibly on the dashboard. */
async function throwClock() {
  const dragBuddy = async (p, toX, toY, fling = false, touch = p.locator('.buddy-touch')) => {
    await touch.hover()
    const box = await touch.boundingBox()
    const sx = box.x + box.width / 2, sy = box.y + box.height / 2
    await p.mouse.move(sx, sy)
    await p.mouse.down()
    // Move past the 6px drag threshold first.
    await p.mouse.move(sx + 10, sy + 10, { steps: 2 })
    if (fling) {
      await p.mouse.move(toX - 180, toY + 70, { steps: 6 })
      await p.mouse.move(toX, toY, { steps: 5 })
    } else {
      await p.mouse.move(toX, toY, { steps: 8 })
      await p.waitForTimeout(140)
    }
    await p.mouse.up()
  }
  const p = await open({ viewport: { width: 1360, height: 900 } })
  await p.getByRole('button', { name: /^(Skip|Close)/ }).first().click().catch(() => {})
  await p.locator('.buddy').waitFor({ timeout: 20000 })
  await p.keyboard.press('Control+k'); await p.locator('.palette input').fill('switch to 2d'); await p.waitForTimeout(200); await p.keyboard.press('Enter')
  await p.locator('.clock .clock-time > .roll').first().waitFor({ timeout: 10000 })
  await p.waitForTimeout(500)
  const digit = await p.locator('.clock .clock-time > .roll').last().boundingBox()
  await dragBuddy(p, digit.x + digit.width / 2, digit.y + digit.height / 2, false)
  const sat = await until(async () => p.evaluate(() => {
    const b = document.querySelector('.buddy')
    const skin = document.querySelector('.buddy-skin')
    return !!(b && b.hasAttribute('data-up') && b.dataset.mood === 'act' && skin && skin.style.clipPath.includes('inset('))
  }), 4000)
  check('buddy drops onto the dashboard clock and clips above the time', sat)
  await shot(p, 'clock-sit')
  // Drag off the clock and gently fling right and slightly up.
  const thrown = p.evaluate(() => new Promise((done) => {
    const seen = { fell: false, minX: 9999, maxX: -9999, minY: 9999, maxY: -9999, xs: [] }
    const start = performance.now()
    const tick = () => {
      const b = document.querySelector('.buddy')
      if (b) {
        const r = b.getBoundingClientRect()
        if (b.dataset.mood === 'fall') {
          seen.fell = true
          seen.minX = Math.min(seen.minX, r.left)
          seen.maxX = Math.max(seen.maxX, r.right)
          seen.minY = Math.min(seen.minY, r.top)
          seen.maxY = Math.max(seen.maxY, r.bottom)
          seen.xs.push(Math.round(r.left))
        }
      }
      if (performance.now() - start < 2400) requestAnimationFrame(tick)
      else done({ ...seen, spreadX: seen.xs.length ? Math.max(...seen.xs) - Math.min(...seen.xs) : 0 })
    }
    requestAnimationFrame(tick)
  }))
  await p.waitForTimeout(80)
  await dragBuddy(p, 760, 420, true)
  const arc = await thrown
  check('a gentle throw on the dashboard visibly arcs inside the screen', arc.fell && arc.spreadX > 40 && arc.minX >= -2 && arc.maxX <= 1362 && arc.minY >= -2, JSON.stringify({ fell: arc.fell, spreadX: arc.spreadX, minX: Math.round(arc.minX), maxX: Math.round(arc.maxX), minY: Math.round(arc.minY) }))

  const mate = p.locator('.mate:not([data-gone="1"]):not([data-under="1"])').first()
  await mate.waitFor({ timeout: 10000 })
  const id = await mate.getAttribute('data-mate')
  const dropped = p.locator(`.mate[data-mate="${id}"]`)
  const time = await p.locator('.clock .clock-time > .roll').first().boundingBox()
  await dragBuddy(p, time.x + time.width / 2, time.y + time.height / 2, false, dropped.locator('.mate-touch'))
  await p.waitForTimeout(1500)
  check('a small crew buddy stays seated after dropping onto dashboard digits',
    await dropped.evaluate(el => el.dataset.clock === '1' && el.dataset.mood === 'act'))
  await p.context().close()

  // With reduced motion the buddy still sits cleanly on the clock and never arcs when flung.
  const r = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await r.getByRole('button', { name: /^(Skip|Close)/ }).first().click().catch(() => {})
  await r.locator('.buddy').waitFor({ timeout: 20000 })
  await r.locator('.clock .clock-time > .roll').first().waitFor({ timeout: 10000 })
  await r.waitForTimeout(500)
  const rDigit = await r.locator('.clock .clock-time > .roll').last().boundingBox()
  await dragBuddy(r, rDigit.x + rDigit.width / 2, rDigit.y + rDigit.height / 2, false)
  const calmSat = await until(async () => r.evaluate(() => {
    const b = document.querySelector('.buddy')
    return !!(b && b.hasAttribute('data-up') && b.dataset.mood === 'act')
  }), 3000)
  await r.waitForTimeout(1200)
  const stillSat = await r.evaluate(() => !!document.querySelector('.buddy')?.hasAttribute('data-up'))
  check('buddy stays seated on the clock with reduced motion', calmSat && stillSat)
  const calmThrow = p.isClosed() ? r.evaluate(() => new Promise((done) => {
    let fell = false
    const start = performance.now()
    const tick = () => {
      if (document.querySelector('.buddy')?.dataset.mood === 'fall') fell = true
      if (performance.now() - start < 900) requestAnimationFrame(tick)
      else done(fell)
    }
    requestAnimationFrame(tick)
  })) : Promise.resolve(false)
  await r.waitForTimeout(60)
  await dragBuddy(r, 760, 420, true)
  check('with reduced motion a fling stays still and does not fall', !(await calmThrow))
  await r.context().close()
}
const parts = { file, cloud, signin, music, connect, calendars, modes, mini, follow, looks, dress, edit, buddy, aside, topleft, talk, start, scroll, signal, phone, pocket, days, world, today, share, keys, model, voice, bubble, peeks, landing, landing2, landing3, empties, empties2, empties3, empties4, empties5, ownboard, owntasks, brings, thumb, thumb2, rows, onedeck, freePlacement, topbar, hanging, across, across2, mates, company, deckResize, appCrew, throwClock }
// SHARD=2/4 takes the second quarter of them, so that several machines can share the work.
const [turn, of] = (process.env.SHARD ?? '1/1').split('/').map(Number)
const asked = (process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(parts)).filter((_, i) => i % of === turn - 1)
// This one moves a 3D scene at the sharpness of a phone. Without a graphics card that leaves nothing for a part next to it, so it goes last and alone.
const alone = asked.filter((n) => n === 'pocket')
const wanted = asked.filter((n) => n !== 'pocket')
const run = async () => { while (wanted.length) { const n = wanted.shift(); const t = Date.now(); try { await parts[n]() } catch (e) { check(`the ${n} part finished`, false, e.message.slice(0, +(process.env.LONG ?? 500))) } console.log(`     ${n}: ${Math.round((Date.now() - t) / 1000)} s`) } }
// The second one starts a little later: without a graphics card two first pages at once leave no time for a click.
await Promise.all([run(), of > 1 ? null : new Promise((r) => setTimeout(r, 8000)).then(run)])
wanted.push(...alone); await run()
check('nothing broke on the way', !problems.length, [...new Set(problems)].slice(0, 3).join(' | ').slice(0, 500))
await browser.close()
await server.close()
console.log(failed ? `${failed} failed` : 'all good')
process.exit(failed ? 1 : 0)
