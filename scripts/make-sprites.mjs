// Makes the 2D buddies: pixel sheets drawn from the 3D models in src/buddies. Run it again after changing a body.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { createServer } from 'vite'

const BUDDIES = ['wick', 'gus', 'pinch', 'bob', 'otto', 'pip', 'finn', 'mochi', 'pearl', 'rusty', 'skipper', 'nova', 'inky', 'pebble', 'echo', 'barnaby', 'wisp']
const onlyMore = process.env.ONLY_MORE === '1'
const root = fileURLToPath(new URL('..', import.meta.url))
const server = await createServer({ root, configFile: `${root}vite.config.ts`, server: { port: 5199, strictPort: true }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 400, height: 400 } })
  page.on('pageerror', (e) => { throw e })
  page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()) })
  await page.goto('http://localhost:5199/scripts/sprites/index.html')
  await page.waitForFunction(() => window.bakeBody)
  const cells = await page.evaluate(async () => (await import('/src/buddies/clips.ts')).CELLS)
  const out = `${root}public/buddies/`
  mkdirSync(out, { recursive: true })
  const save = (url, name) => sharp(Buffer.from(url.split(',')[1], 'base64')).png({ palette: true, compressionLevel: 9, effort: 10 }).toFile(out + name)
  const gesturesOnly = process.argv.includes('--gestures')
  const facesPath = root + 'src/buddies/faces.json'
  const faces = onlyMore ? JSON.parse(readFileSync(facesPath, 'utf8')) : {}, marks = {}
  for (const id of BUDDIES) {
    if (!onlyMore) {
      const gestures = await page.evaluate(([id, n]) => window.bakeBody(id, n, 'gestures'), [id, cells])
      const file = await save(gestures.png, id + '.gestures.png')
      console.log(id, gestures.faces.length, 'gesture frames,', file.size, 'bytes')
      marks[id] = gestures.faces
    }
    if (gesturesOnly) continue
    if (!onlyMore) {
      const { png, portrait, ...rest } = await page.evaluate(([id, n]) => window.bakeBody(id, n), [id, cells])
      const { size } = await save(png, `${id}.sheet.png`)
      const more = await page.evaluate(([id, n]) => window.bakeBody(id, n, true), [id, cells])
      const acts = await save(more.png, `${id}.acts.png`)
      faces[id] = { ...rest, acts: more.faces }
      await sharp(Buffer.from(portrait.split(',')[1], 'base64')).trim().png({ palette: true }).toFile(`${out}${id}.2d.png`)
      console.log(id, rest.faces.length, 'frames,', size, 'bytes, and', more.faces.length, 'for acts,', acts.size, 'bytes')
    }
    const extra = await page.evaluate(([id, n]) => window.bakeBody(id, n, 'more'), [id, cells])
    const savedExtra = await save(extra.png, `${id}.more.png`)
    faces[id] = { ...faces[id], more: extra.faces }
    console.log(id, extra.faces.length, 'more frames,', savedExtra.size, 'bytes')
  }
  if (!onlyMore) writeFileSync(root + 'src/buddies/gestureFaces.json', JSON.stringify(marks) + '\n')
  if (!gesturesOnly) {
    if (!onlyMore) await save(await page.evaluate((n) => window.bakeThings(n, 26), cells), 'things.png')
    writeFileSync(facesPath, JSON.stringify(faces) + '\n')
  }
} finally {
  await browser.close()
  await server.close()
}
