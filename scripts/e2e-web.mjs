// Opens the built site in a real browser and uses it: first start, saving, demo mode, every mode and a phone.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const server = await preview({ preview: { port: 4173, strictPort: true }, logLevel: 'error' })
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
  await p.goto('http://localhost:4173/')
  await p.waitForSelector('.stage')
  return p
}
const shot = async (p, n) => { if (shots) await p.screenshot({ path: join(shots, `${n}.png`) }) }

try {
  // Without a graphics card a moving 3D scene leaves no time for anything else, so saving is timed with it standing still.
  const p = await open({ viewport: { width: 1360, height: 900 }, reducedMotion: 'reduce' })
  await p.getByRole('button', { name: 'Start fresh' }).click()
  const task = p.getByPlaceholder(/Add a task/)
  await task.fill('Call home friday 6pm'); await task.press('Enter')
  check('a new task shows up', await p.getByText('Call home').first().waitFor({ timeout: 3000 }).then(() => true, () => false))
  await p.waitForTimeout(300)
  await p.reload(); await p.waitForSelector('.stage')
  check('it is still there after a restart', await p.getByText('Call home').first().waitFor({ timeout: 8000 }).then(() => true, () => false))
  check('no made-up numbers when nothing is connected', !(await p.locator('.stage').innerText()).includes('$'))
  await p.keyboard.press('Control+k')
  check('the command palette opens from the keyboard', await p.locator('.palette').waitFor({ timeout: 8000 }).then(() => true, () => false))
  await p.keyboard.press('Escape')
  await p.context().close()

  const d = await open({ viewport: { width: 1360, height: 900 } }, true)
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
  const drag = async (x, y, dx, dy) => { await d.mouse.move(x, y); await d.mouse.down(); for (let i = 1; i <= 8; i++) await d.mouse.move(x + (dx * i) / 8, y + (dy * i) / 8); await d.waitForTimeout(150); await d.mouse.up(); await d.waitForTimeout(700) }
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
  await card.getByRole('button', { name: /^Options for/ }).click()
  await d.getByRole('menuitem', { name: /^Stack onto/ }).first().click()
  check('widgets stack', await d.locator('[data-item]').count() === count - 1 && await d.getByRole('navigation', { name: 'Stacked widgets' }).first().isVisible())
  await d.getByRole('button', { name: 'Done editing' }).click()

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

  // Every look and every mode.
  const paint = () => d.evaluate(() => JSON.stringify([getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color, getComputedStyle(document.body).fontFamily]))
  const looks = new Set([await paint()])
  await d.getByRole('button', { name: 'Looks', exact: true }).click()
  const themes = d.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio')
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
  check('desktop-only buttons say so', await d.getByText('Desktop app').first().isVisible())
  await d.context().close()

  const m = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, true)
  await m.waitForTimeout(1200)
  check('a phone does not scroll sideways', await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await shot(m, 'phone')
  await m.context().close()
  check('nothing broke on the way', !problems.length, [...new Set(problems)].slice(0, 3).join(' | ').slice(0, 500))
} catch (e) { check('the run finished', false, e.message.slice(0, 500)) }
await browser.close()
await server.close()
console.log(failed ? `${failed} failed` : 'all good')
process.exit(failed ? 1 : 0)
