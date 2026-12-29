// Opens the built site in a real browser and uses it: first start, saving, demo mode, every mode and a phone.
// The parts do not depend on each other and run two at a time. Name some to run only those: node scripts/e2e-web.mjs start buddy
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { under } from './check-buddy.mjs'

const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const PORT = +(process.env.PORT ?? 4173)
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'error' })
const browser = await chromium.launch()
let failed = 0
const check = (name, ok, more = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${more ? `  ${more}` : ''}`) }
const problems = []
const until = async (f, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 200))) if (await f()) return true; return false }
async function open(options, demo) {
  const c = await browser.newContext(options)
  // Nothing leaves the machine during a test.
  await c.route((u) => u.hostname !== 'localhost', (r) => r.abort())
  if (demo) await c.addInitScript(() => localStorage.setItem('pharos:demo', '1'))
  const p = await c.newPage()
  p.on('pageerror', (e) => problems.push(e.message))
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|WebGL/.test(m.text())) problems.push(m.text()) })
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
async function edit() {
  const d = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  check('demo data is labeled', await d.locator('.demo-label').isVisible())
  await d.waitForTimeout(1500); await shot(d, 'dashboard')
  for (const [name, find] of [['Settings', 'Settings'], ['Looks', 'Looks']]) {
    await d.getByRole('button', { name, exact: true }).click()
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
  await d.getByRole('button', { name: 'Looks', exact: true }).click()
  const themes = d.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio')
  await themes.first().waitFor({ timeout: 20_000 })
  const n = await themes.count()
  for (let i = 0; i < n; i++) { await themes.nth(i).click(); await d.waitForTimeout(900); looks.add(await paint()); await shot(d, `theme-${i + 1}`) }
  check('every theme changes the page', n >= 6 && looks.size >= n, `${n} themes`)
  await themes.first().click()
  await d.keyboard.press('Escape'); await d.waitForTimeout(900)
  check('the background is a live 3D or shader canvas', await d.locator('canvas').count() > 0)
  for (const [name, sel] of [['Minimal', '.minimal'], ['Island', '.island'], ['Side dock', '.dock'], ['Deck', '.deck-mode']]) {
    await d.getByRole('button', { name: 'Change mode' }).first().click()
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
async function buddy() {
  // The buddy stands where nothing else is: never in front of text or a button, wherever the page is scrolled to.
  for (const [w, h] of [[1360, 900], [820, 1180], [390, 844]]) {
    const b = await open({ viewport: { width: w, height: h }, reducedMotion: 'reduce', hasTouch: w < 900 }, true)
    await b.locator('.buddy').waitFor({ timeout: 20000 })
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
  const [bar, card] = await Promise.all(['.top', '.brought'].map((q) => f.locator(q).boundingBox()))
  check('a signal on a phone leaves the page tabs free', card.y >= bar.y + bar.height, `${Math.round(card.y)} under ${Math.round(bar.y + bar.height)}`)
  await shot(f, 'phone-signal'); await f.context().close()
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
  check('a recording opens as a draft of a new button', await until(async () => await steps() === 'Do not disturb,Start a timer'), await steps())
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
  await w.getByRole('button', { name: 'Settings' }).first().click()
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
  await t.locator('.buddy-touch').focus(); await t.keyboard.press('Enter'); await spoken(t); await shot(t, 'talk-poked')
  await t.getByRole('button', { name: 'Hush for an hour' }).click()
  const mark = t.getByRole('button', { name: /is quiet until .* talk again/ })
  check('hush shows on the buddy', await mark.waitFor({ timeout: 3000 }).then(() => true, () => false)); await shot(t, 'talk-hush')
  await mark.click(); check('and one press ends it', await until(async () => !(await mark.count()), 3000))
  // Each habit has a switch of its own.
  await t.keyboard.press('Control+,').catch(() => {}); if (!(await t.locator('dialog[open]').count())) await t.getByRole('button', { name: 'Settings' }).first().click()
  const d = t.locator('dialog[open]'); await d.getByRole('tab', { name: 'Buddy' }).or(d.getByRole('button', { name: 'Buddy', exact: true })).first().click()
  await d.getByRole('switch', { name: 'Points at widgets' }).click(); await t.waitForTimeout(400); await shot(t, 'talk-settings')
  await t.keyboard.press('Escape'); await t.waitForTimeout(400); await bar(t, 'give me the briefing'); await spoken(t)
  await t.locator('.says-do').last().getByRole('button', { name: 'Next' }).click(); await t.waitForTimeout(1200)
  check('with pointing off nothing lights up', !(await lit(t)) && !(await t.locator('.buddy[data-up]').count())); await t.keyboard.press('Escape')
  await t.context().close()
  }
  const calm = async () => {
  // Left alone it goes and sits somewhere after a while.
  const s = await open({ viewport: { width: 1360, height: 900 } }, true)
  await bar(s, 'switch to 2d'); await s.waitForTimeout(600); await s.clock.install({ time: new Date().setHours(15, 10, 0, 0) }); await s.reload(); await s.locator('.buddy').waitFor({ timeout: 20000 })
  await until(async () => !(await s.locator('.brought').count())); await s.waitForTimeout(4500)
  let sat = false
  // It may have something to say first, and a slow computer takes its time over a jump.
  for (let i = 0; i < 6 && !sat; i++) { await s.mouse.move(500 + i, 300); await s.clock.fastForward(80_000); if (await until(async () => !!(await s.locator('.buddy[data-up]').count()), 4000)) sat = await until(async () => !!(await s.locator('.buddy[data-up]:not([data-mood=leap])').count()), 15000) }
  await s.waitForTimeout(900); const u = await under(s); await shot(s, 'talk-sits')
  check('it sits on a widget now and then, and covers nothing', sat && !u.out.length, u.out.slice(0, 3).join(', '))
  await s.context().close()
  // Nothing moves for somebody who asked for that, and the light still shows which widget is meant.
  const r = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' }, true)
  const b = await day(r, '3d')
  check('with reduced motion the widget lights up and nothing travels', !b.up && !b.arrow && b.dark)
  // A rule that brings a signal and says something as well: the words wait for the card.
  await r.evaluate(() => new Promise((ok) => { const q = indexedDB.open(localStorage.getItem('pharos:demo') ? 'pharos-demo:state' : 'pharos:state'); q.onsuccess = () => { const x = q.result.transaction('stores', 'readwrite'); x.objectStore('stores').put({ rev: 'x', version: 0, state: { ran: {}, rules: [{ id: 'hi', name: 'Hello', on: true, when: { type: 'open' }, then: [{ type: 'say', text: 'The kettle is on' }, { type: 'notify', title: 'Welcome aboard', priority: 'high' }] }] } }, 'rules'); x.oncomplete = () => { q.result.close(); ok() } } }))
  await r.goto(`http://localhost:${PORT}/icon-512.png`); await r.goto(`http://localhost:${PORT}/`); const kettle = r.locator('.says', { hasText: 'The kettle is on' }); await r.locator('.brought').first().waitFor({ timeout: 20000 }).catch(() => {})
  check('what a rule wants said waits for the signal in its hand', await until(async () => { if (await kettle.count()) return true; const x = r.locator('.brought').getByRole('button', { name: /^(Dismiss|Close|Got it)/ }).first(); if (await x.count()) await x.click({ timeout: 500 }).catch(() => {}); return false }, 30_000))
  await r.context().close()
  // On a phone the widget is often further down. It asks before it goes there.
  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }, true)
  await m.locator('.buddy').waitFor({ timeout: 20000 }); await until(async () => !(await m.locator('.brought').count()))
  await m.locator('.buddy-touch').tap(); await m.getByRole('button', { name: /^(My day|How was my day)/ }).tap(); await m.locator('.says-do').last().getByRole('button', { name: 'Next' }).tap({ timeout: 5000 })
  const show = m.getByRole('button', { name: 'Show me' }); const y = await m.evaluate(() => scrollY)
  check('on a phone it offers to go to the widget', await show.waitFor({ timeout: 5000 }).then(() => true, () => false)); await shot(m, 'talk-phone')
  await show.tap(); check('and then lights it up', await until(async () => !!(await lit(m)), 3000) && (await m.evaluate(() => scrollY)) !== y); await m.waitForTimeout(500); await shot(m, 'talk-phone-shown')
  await m.context().close()
  }
  await Promise.all([busy(), calm()])
}
const parts = { looks, edit, buddy, talk, start, scroll, signal, phone, pocket, days }
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(parts)
const run = async () => { while (wanted.length) { const n = wanted.shift(); const t = Date.now(); try { await parts[n]() } catch (e) { check(`the ${n} part finished`, false, e.message.slice(0, 500)) } console.log(`     ${n}: ${Math.round((Date.now() - t) / 1000)} s`) } }
await Promise.all([run(), run()])
check('nothing broke on the way', !problems.length, [...new Set(problems)].slice(0, 3).join(' | ').slice(0, 500))
await browser.close()
await server.close()
console.log(failed ? `${failed} failed` : 'all good')
process.exit(failed ? 1 : 0)
