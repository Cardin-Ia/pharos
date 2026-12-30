import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { createParts } from '../electron/parts'
import { openStart, pairStart, seal, unseal } from '../src/link/crypto'

it('brings the phone deck up later when it could not start', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'pharos-parts-'))
  const parts = createParts({
    data: (n) => join(folder, n), self: () => ({ cpu: 0, mem: 0 }), fetch, incoming() {}, link: { act() {} }, front() {}, icon: '', phoneHost: '127.0.0.1',
    vault: { available: () => true, encrypt: (t) => Buffer.from(t), decrypt: (b) => b.toString() },
  })
  const other = createServer()
  await new Promise<void>((done) => other.listen(0, '127.0.0.1', done))
  const { port } = other.address() as { port: number }
  const settings = { launchAtLogin: false, startHidden: false, nativeNotifications: true, clips: false, appTime: false, webhook: { enabled: false, port: 4271 }, phone: { enabled: true, port }, site: { enabled: false, port: 4273 } }
  try {
    await expect(parts.serve(settings)).rejects.toThrow('used by another program')
    expect(await parts.phone.info(false)).toBeNull()
    await new Promise((done) => other.close(done))
    expect((await parts.phone.info(false))?.url).toContain(`:${port}`)
    await parts.serve({ ...settings, phone: { enabled: false, port } })
    expect(await parts.phone.info(false)).toBeNull()
  } finally { parts.stop(); rmSync(folder, { recursive: true, force: true }) }
})

it('cuts the website off everywhere when its switch goes off, and phone pages when theirs does', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'pharos-parts-')), at = 'https://pharos.example'
  const gone = vi.fn()
  const parts = createParts({
    data: (n) => join(folder, n), self: () => ({ cpu: 0, mem: 0 }), fetch, incoming() {}, link: { act() {}, gone, sites: [at], allow: async () => true }, front() {}, icon: '', phoneHost: '127.0.0.1',
    vault: { available: () => true, encrypt: (t) => Buffer.from(t), decrypt: (b) => b.toString() },
  })
  const free = async () => { const s = createServer(); await new Promise<void>((done) => s.listen(0, '127.0.0.1', done)); const { port } = s.address() as { port: number }; await new Promise((done) => s.close(done)); return port }
  const [phone, site] = [await free(), await free()]
  const serve = (p: boolean, s: boolean) => parts.serve({ launchAtLogin: false, startHidden: false, nativeNotifications: true, clips: false, appTime: false, webhook: { enabled: false, port: 4271 }, phone: { enabled: p, port: phone }, site: { enabled: s, port: site } })
  const post = (port: number, path: string, body: unknown, from?: string) => fetch(`http://127.0.0.1:${port}/link/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(from && { Origin: from }) }, body: JSON.stringify(body) })
  const pair = async (from?: string) => {
    const me = pairStart((await parts.phone.info(false))!.code, 'code')
    const keys = me.finish((await (await post(phone, 'pair', me.ask, from)).json() as { y: string }).y)
    const { d } = await (await post(phone, 'paired', { sid: me.ask.sid, d: seal(keys.up, 0, 'pair', { name: 'x' }) }, from)).json() as { d: string }
    return { id: (unseal(keys.down, 0, 'pair', d) as { id: string }).id, key: keys.device }
  }
  const open = async (port: number, d: { id: string; key: Uint8Array }, from?: string) => (await post(port, 'open', openStart(d.id, d.key).ask, from)).status
  try {
    await serve(true, true)
    const web = await pair(at), tablet = await pair()
    expect([await open(phone, web, at), await open(phone, tablet)]).toEqual([200, 200])
    await serve(true, false)
    expect(gone.mock.calls.flat(2)).toEqual([web.id])
    expect([await open(phone, web, at), await open(phone, tablet)]).toEqual([423, 200])
    gone.mockClear()
    await serve(false, true)
    expect(gone.mock.calls.flat(2)).toEqual([tablet.id])
    expect([await open(site, web, at), await open(site, tablet)]).toEqual([200, 423])
  } finally { parts.stop(); rmSync(folder, { recursive: true, force: true }) }
})
