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
  const p = await open({ viewport: { width: 1360, height: 900 } })
  await p.getByRole('button', { name: 'Start fresh' }).click()
  const task = p.getByPlaceholder(/Add a task/)
  await task.fill('Call home friday 6pm'); await task.press('Enter')
  check('a new task shows up', await p.getByText('Call home').first().isVisible())
  await p.waitForTimeout(800)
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
