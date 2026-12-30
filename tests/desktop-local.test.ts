import { mkdtemp, readdir, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { createAppTime } from '../electron/apptime'
import { createClips, secretive } from '../electron/clips'
import { createDownloads, kindOf } from '../electron/downloads'
import { createGitHubSignIn } from '../electron/github'
import { createLocal, readDrives, readLsof, readMacBlue, readMacGpu, readNvidia, readProc, tidyServers } from '../electron/local'
import { findTransforms, TRANSFORMS } from '../src/core/transforms'

afterEach(() => { vi.useRealTimers() })

it('reads what the systems say, and nothing where they say nothing', async () => {
  expect(readDrives('C:\tWindows\t1000\t400\r\nE:\t\t\t')).toEqual([{ id: 'C:', name: 'Windows', total: 1000, used: 600 }])
  expect(readNvidia('NVIDIA GeForce RTX 4070, 37, 1024, 12282, 55\n')[0]).toMatchObject({ busy: 0.37, heat: 55 })
  expect(readNvidia('Tesla, [N/A], [N/A], [N/A], [N/A]')).toEqual([])
  expect(readMacGpu('+-o AGXAccelerator\n  "model" = "Apple M3"\n  "PerformanceStatistics" = {"Device Utilization %"=12}')).toEqual([{ name: 'Apple M3', busy: 0.12 }])
  expect(tidyServers(readLsof('p12\ncnode\nn*:5173\nn127.0.0.1:5173\np1\ncrapportd\nn*:80\nn*:59000\n'))).toEqual([{ port: 5173, app: 'node', open: true }])
  expect(readProc('  sl\n   0: 0100007F:1F90 00000000:0000 0A 0\n   1: 0100007F:1F91 00000000:0000 01 0')).toEqual([{ port: 8080, app: '', open: false }])
  expect(readMacBlue(JSON.stringify({ SPBluetoothDataType: [{ device_connected: [{ AirPods: { device_batteryLevelLeft: '80%', device_batteryLevelRight: '75%' } }, { Mouse: {} }] }] }))).toEqual([{ name: 'AirPods', parts: [{ part: 'left', level: 0.8 }, { part: 'right', level: 0.75 }] }])
  expect(await createLocal({ platform: 'darwin', start: () => Promise.reject(new Error('no')) }).gpu()).toMatchObject({ ok: false })
})

it('knows a secret when it sees one', () => {
  for (const s of ['hunter2!Xy', 'ghp_abcdefghijk1234', 'correct7horse9battery2staple', '4111 1111 1111 1111', '493817', 'use sk-ant-REDACTED here', '-----BEGIN PRIVATE KEY-----']) expect(secretive(s), s).toBe(true)
  for (const s of ['Meet at the pier at 6', 'https://example.com/A1?b=2', 'me@example.com', 'hello', '/usr/local/Bin2/x', 'C:\\Users\\Me1']) expect(secretive(s), s).toBe(false)
})
it('keeps copies only while it is on, and never what is marked as secret', async () => {
  let text = 'from before'
  let marked = false
  const c = createClips({ readText: async () => text, writeText: async (t) => { text = t }, has: async (f) => marked && f.includes('Concealed') }, 1e6)
  c.set(true)
  await new Promise((ok) => setTimeout(ok, 5))
  expect(c.read().list).toEqual([])
  text = 'a note'; await c.look()
  marked = true; text = 'plain words'; await c.look()
  marked = false; text = 'Pa55word!x'; await c.look()
  expect(c.read()).toMatchObject({ on: true, skipped: 2, list: [{ text: 'a note' }] })
  c.set(false)
  expect(c.read()).toEqual({ on: false, list: [], skipped: 0 })
})

it('counts apps while somebody is there', () => {
  vi.useFakeTimers()
  let [now, idle, app] = [new Date(2026, 5, 1, 9).getTime(), 0, 'Code' as string | null]
  const t = createAppTime({ store: { load: () => ({ days: [] }), save: () => {}, erase: () => {} }, front: () => app, idle: () => idle, now: () => now }, 1e4)
  const go = (n: number) => { for (let i = 0; i < n; i++) { now += 1e4; t.look() } }
  t.set(true); go(7); app = 'Mail'; go(3); idle = 500; go(20); t.set(false)
  expect(t.read().days[0]!.spans.map((s) => [s.app, s.to - s.from])).toEqual([['Code', 6e4], ['Mail', 3e4]])
})

it('sorts downloads only after a yes, writes over nothing and puts it all back', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pharos-'))
  const old = new Date(Date.now() - 60e3)
  for (const n of ['a.png', 'b.pdf', 'c.weird', 'd.zip.crdownload']) { await writeFile(join(folder, n), n); await utimes(join(folder, n), old, old) }
  let yes = false
  const ask = vi.fn(async () => yes)
  const d = createDownloads({ folder, ask })
  expect(kindOf('X.JPG')).toBe('Pictures')
  expect(await d.tidy(['a.png', '../../etc/passwd'])).toEqual({ ok: false, error: '' })
  expect(ask).toHaveBeenCalledWith('Pictures: a.png', 1)
  yes = true
  expect(await d.tidy(['a.png', 'b.pdf', 'c.weird', 'd.zip.crdownload'])).toEqual({ ok: true, data: 2 })
  await writeFile(join(folder, 'a.png'), 'new'); await utimes(join(folder, 'a.png'), old, old)
  expect((await readdir(folder)).sort()).toEqual(['Documents', 'Pictures', 'a.png', 'c.weird', 'd.zip.crdownload'])
  expect(await d.undo()).toEqual({ ok: true, data: 2 })
  expect((await readdir(folder)).sort()).toContain('a (2).png')
})

it('signs in to GitHub with a code and keeps the token to itself', async () => {
  const answers: object[] = [{ device_code: 'dev', user_code: 'AB12-CD34', interval: 1, expires_in: 900 }, { error: 'authorization_pending' }, { error: 'slow_down', interval: 10 }, { access_token: 'gho_x' }]
  const fetch = vi.fn(async () => new Response(JSON.stringify(answers.shift())))
  const [open, save, waits] = [vi.fn(), vi.fn(async () => ({ ok: true, data: true }) as const), [] as number[]]
  const g = createGitHubSignIn({ fetch: fetch as never, open, save, client: 'id', wait: async (ms) => { waits.push(ms) } })
  expect(await g.start()).toEqual({ ok: true, data: { code: 'AB12-CD34' } })
  expect(open).toHaveBeenCalledWith('https://github.com/login/device')
  expect(await g.finish()).toEqual({ ok: true, data: true })
  expect(save).toHaveBeenCalledWith('gho_x', undefined); expect(waits).toEqual([5000, 5000, 10000])
  expect(await createGitHubSignIn({ fetch: fetch as never, open, save, client: '' }).start()).toMatchObject({ ok: false })
})

it('changes text the way it says', () => {
  const run = (id: string, t: string) => TRANSFORMS.find((x) => x.id === id)!.run(t)
  expect(run('title', "the old man and THE sea, don't NASA")).toEqual({ text: "The Old Man and the Sea, Don't NASA" })
  expect(run('trim', '  a   b \n\n\n\n c ')).toEqual({ text: 'a b\n\nc' })
  expect(run('sort', 'b10\nb2\na\n')).toEqual({ text: 'a\nb2\nb10\n' })
  expect(run('json', '{"a":1}')).toEqual({ text: '{\n  "a": 1\n}' })
  expect(run('json', 'nope')).toHaveProperty('error')
  expect(run('count', 'one two\nthree')).toEqual({ says: '3 words, 13 characters, 2 lines' })
  expect(findTransforms('sort lines').map((t) => t.id)).toEqual(['sort']); expect(findTransforms('')).toEqual([])
})

it('leaves changed downloads alone after confirmation and on undo', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pharos-'))
  const file = join(folder, 'a.png')
  await writeFile(file, 'before')
  const d = createDownloads({ folder, now: () => Date.now() + 60000, ask: async () => { await writeFile(file, 'replacement'); return true } })
  expect((await d.tidy(['a.png'])).ok).toBe(false)
  const next = createDownloads({ folder, now: () => Date.now() + 60000, ask: async () => true })
  expect((await next.tidy(['a.png'])).ok).toBe(true)
  await writeFile(join(folder, 'Pictures', 'a.png'), 'new')
  expect((await next.undo()).ok).toBe(false)
  expect(await readdir(folder)).toEqual(['Pictures'])
})

it('does not open GitHub after a cancelled sign-in request resolves', async () => {
  const open = vi.fn()
  const g = createGitHubSignIn({ client: 'id', open, save: vi.fn(), fetch: async () => Response.json({ device_code: 'code', user_code: 'ABCD' }) })
  const result = g.start()
  g.cancel()
  expect((await result).ok).toBe(false)
  expect(open).not.toHaveBeenCalled()
})
