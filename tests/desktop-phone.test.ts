import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { Server } from 'node:http'
import { connect, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createErrands, createPhone, type Errand, type SavedDevice, UNSURE } from '../electron/phone'
import { phonePage } from '../electron/phone-page'
import { openStart, pairStart, seal, streamKey, toBytes, unseal, type By } from '../src/link/crypto'
import type { Hub } from '../src/link/words'

const host = '127.0.0.1'
const button = { id: 'desk', kind: 'button', label: 'Work', icon: 'zap', color: '#123abc' }
const secret = { steps: [{ type: 'command', command: 'private' }], path: '/home/private' }
const deck = (...keys: unknown[]) => ({ deck: { pages: ['home'], boards: [{ id: 'home', name: 'Home', keys }] } })
/** Stands in for the computer's key store: whatever goes through it can no longer be read as it was. */
const vault = { available: () => true, encrypt: (t: string) => Buffer.from(Buffer.from(t).map((b) => b ^ 0x5a)), decrypt: (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x5a)).toString() }
interface Device { id: string; key: Uint8Array }
interface Session { s: string; up: Uint8Array; down: Uint8Array; n: number }
const stop: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const close of stop.splice(0)) await close()
  vi.restoreAllMocks()
})

type Options = Parameters<typeof createPhone>[0]

function memory() {
  let saved: unknown = []
  return { load: () => saved, save: (devices: unknown) => { saved = structuredClone(devices) } }
}

// Some runners deny TCP bind even on loopback. Keep Node's HTTP parser and
// transport intact by feeding it the server end of a connected Unix socket pair.
function socketPair(server: Server) {
  const child = spawn(process.execPath, ['-e', `
    const fs = require('node:fs')
    fs.writeFileSync(3, fs.readFileSync(0))
    const buf = Buffer.alloc(4096)
    let n
    while ((n = fs.readSync(3, buf))) fs.writeSync(1, buf, 0, n)
  `], { stdio: ['pipe', 'pipe', 'inherit', 'pipe'], timeout: 10_000 })
  const socket = child.stdio[3] as Socket
  server.emit('connection', socket)
  socket.resume()
  return { read: child.stdout!, write: child.stdin!, closed: once(child, 'close').then(([code]) => expect(code).toBe(0)) }
}

async function setup(options: Partial<Options> = {}, initial?: unknown) {
  let time = 100_000
  const act = vi.fn((_verb: unknown, _device: unknown) => {})
  const store = memory()
  const phone = createPhone({ page: phonePage, host, act, vault, now: () => time, store, ...options })
  expect(await phone.info()).toBeNull()
  if (initial) phone.publish(initial)
  const listen = vi.spyOn(Server.prototype, 'listen')
  let fallback = false
  let listener: Awaited<ReturnType<typeof phone.start>>
  try {
    listener = await phone.start(0)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM' || process.platform === 'win32') throw error
    fallback = true
    listen.mockImplementationOnce(function (this: Server) {
      vi.spyOn(this, 'address').mockReturnValue({ address: host, family: 'IPv4', port: 4272 })
      queueMicrotask(() => this.emit('listening'))
      return this
    })
    listener = await phone.start(0)
  }
  stop.push(listener.close)
  const server = listen.mock.instances.at(-1) as Server
  expect(listen).toHaveBeenLastCalledWith({ host, port: 0 })
  listen.mockRestore()
  expect(server.address()).toMatchObject({ address: host, port: listener.port })
  const authority = host + ':' + listener.port
  const origin = 'http://' + authority

  function open(wire: string) {
    function tcp() {
      const client = connect(listener.port, host)
      client.setTimeout(10_000, () => client.destroy(new Error('Phone did not close')))
      return { read: client, write: client, closed: once(client, 'close') }
    }
    const { read, write, closed } = fallback ? socketPair(server) : tcp()
    let response = ''
    read.setEncoding('utf8')
    read.on('data', chunk => { response += chunk })
    if (fallback) write.end(wire)
    else write.write(wire)
    return {
      events: () => [...response.matchAll(/^data: (.+)\n\n/gm)].map(m => JSON.parse(m[1])),
      response: () => response,
      done: closed.then(() => response),
    }
  }

  function request(path: string, data?: unknown, headers: string[] = []) {
    const body = data === undefined ? '' : JSON.stringify(data)
    return [
      (body ? 'POST' : 'GET') + ' ' + path + ' HTTP/1.1', 'Host: ' + authority, ...headers,
      ...(body ? ['Content-Type: application/json', 'Content-Length: ' + Buffer.byteLength(body)] : []), '', body,
    ].join('\r\n')
  }
  const send = (wire: string) => open(wire).done
  const status = async (wire: string) => Number(/^HTTP\/1\.1 (\d+)/.exec(await send(wire))?.[1])
  const json = async (wire: string) => {
    const response = await send(wire)
    expect(response.startsWith('HTTP/1.1 200'), response).toBe(true)
    return JSON.parse(response.split('\r\n\r\n')[1])
  }
  /** Both halves of pairing, the way the phone page does it. Gives the status when it is refused. */
  async function tryPair(code?: string, by: By = 'code', name: unknown = 'Tablet', headers: string[] = ['Origin: ' + origin]): Promise<number | Device> {
    const me = pairStart(code ?? (await phone.info())!.code, by)
    const first = await send(request('/link/pair', me.ask, headers))
    if (!first.startsWith('HTTP/1.1 200')) return Number(first.slice(9, 12))
    const keys = me.finish(JSON.parse(first.split('\r\n\r\n')[1]).y)
    const second = await send(request('/link/paired', { sid: me.ask.sid, d: seal(keys.up, 0, 'pair', { name }) }, headers))
    if (!second.startsWith('HTTP/1.1 200')) return Number(second.slice(9, 12))
    const { d } = JSON.parse(second.split('\r\n\r\n')[1])
    return { id: (unseal(keys.down, 0, 'pair', d) as { id: string }).id, key: keys.device }
  }
  async function pair(name = 'Tablet'): Promise<Device> {
    const d = await tryPair(undefined, 'code', name)
    if (typeof d === 'number') throw new Error('Not paired: ' + d)
    return d
  }
  async function session(d: Device, headers: string[] = []): Promise<Session> {
    const me = openStart(d.id, d.key)
    return { ...me.finish(await json(request('/link/open', me.ask, headers))), n: 0 }
  }
  const closed = (s: Session, about: string, data: unknown) => { const n = s.n++; return { s: s.s, n, d: seal(s.up, n, about, data) } }
  /** One thing said over a session. Gives what the computer answered, or the status when it is refused. */
  async function say(s: Session, data: unknown) {
    const body = closed(s, 'say', data)
    const r = await send(request('/link/say', body))
    return r.startsWith('HTTP/1.1 200') ? unseal(s.down, body.n, 'say', JSON.parse(r.split('\r\n\r\n')[1]).d) as { ok: boolean; error?: string } : Number(r.slice(9, 12))
  }
  function hear(s: Session) {
    const body = closed(s, 'hear', {})
    const stream = open(request('/link/hear', body))
    const key = streamKey(s.down, body.n)
    const lines = () => stream.response().split('\r\n\r\n').slice(1).join('').split(/\r?\n/).filter((l) => l.length > 24)
    return { ...stream, lines, parts: () => lines().map((l, i) => unseal(key, i, 'hear', l) as Partial<Hub> & { now: number }) }
  }
  return { phone, server, store, act, origin, authority, request, open, send, status, json, tryPair, pair, session, closed, say, hear, advance: (ms: number) => { time += ms } }
}

describe('phone deck', () => {
  it('stays off until started and refuses public, wildcard and invalid listen targets', async () => {
    const listen = vi.spyOn(Server.prototype, 'listen')
    for (const address of ['0.0.0.0', 'example.org', '172.32.1.1', '203.0.113.1', host]) {
      const phone = createPhone({ host: address, page: phonePage, act: vi.fn(), vault, store: memory() })
      expect(await phone.info(true)).toBeNull()
      await expect(phone.start(address === host ? -1 : 0)).rejects.toThrow()
    }
    expect(listen).not.toHaveBeenCalled()
  })

  it('serves the supplied page with exact script and style hashes and no CORS', async () => {
    const { request, send, origin, phone } = await setup()
    expect((await phone.info())!.url).toBe(origin)
    const response = await send(request('/'))
    expect(response).toMatch(/^HTTP\/1.1 200/)
    expect(response.endsWith(phonePage)).toBe(true)
    expect(response).toMatch(/Cache-Control: no-store/i)
    expect(response).not.toMatch(/Access-Control-/i)
    const policy = /Content-Security-Policy: (.+)/i.exec(response)![1]
    for (const tag of ['script', 'style']) {
      const content = phonePage.split('<' + tag + '>')[1].split('</' + tag + '>')[0]
      const hash = createHash('sha256').update(content).digest('base64')
      expect(policy).toContain(tag + "-src 'sha256-" + hash + "'")
    }
    for (const rule of ["default-src 'none'", "frame-ancestors 'none'", "connect-src 'self'", 'img-src data:']) expect(policy).toContain(rule)
    expect(policy).not.toMatch(/unsafe|\*/)
  })

  it('locks the code after five misses across connections and rotates on expiry or request', async () => {
    const { request, status, phone, advance, pair, tryPair } = await setup()
    const first = (await phone.info())!
    expect(/^\d{6}$/.test(first.code)).toBe(true)
    expect(first.codeExpires).toBe(400_000)
    const wrong = (code: string) => (code === '000000' ? '111111' : '000000')
    for (let i = 0; i < 4; i++) expect(await tryPair(wrong(first.code))).toBe(401)
    // A guess that is looked at and never finished counts just the same.
    expect(await status(request('/link/pair', pairStart(wrong(first.code), 'code').ask))).toBe(200)
    advance(299_999)
    expect(await tryPair(first.code)).toBe(429)
    expect((await phone.info())!.code === first.code).toBe(true)
    advance(1)
    expect(await tryPair(first.code)).toBe(401)
    const second = (await phone.info())!
    expect(second.code !== first.code && second.scan !== first.scan).toBe(true)
    expect(second.codeExpires).toBe(700_000)
    for (let i = 0; i < 4; i++) expect(await tryPair(wrong(second.code))).toBe(401)
    expect(await tryPair(second.code)).toBe(429)
    advance(60_000)
    await phone.info(true)
    expect(await tryPair(second.code)).toBe(401)
    await pair()
  })

  it('pairs from the QR code, once, and never through the short code\'s lock', async () => {
    const { phone, tryPair, session, origin, advance } = await setup()
    const { scan, code } = (await phone.info())!
    const secret = scan.split('#pair=')[1]!
    expect(scan.startsWith(origin + '/#pair=')).toBe(true)
    expect(secret.length).toBe(32)
    for (let i = 0; i < 5; i++) expect(await tryPair('no code')).toBe(401)
    expect(await tryPair(code)).toBe(429)
    advance(60_000)
    expect(await tryPair(code, 'scan')).toBe(401)
    const device = await tryPair(secret, 'scan', 'Photo') as Device
    await session(device)
    expect((await phone.info())!.devices.map((d) => d.name)).toEqual(['Photo'])
    expect(await tryPair(secret, 'scan')).toBe(401)
    for (const bad of [{}, { by: 'scan' }, { by: 'other', sid: 'x', y: 'y' }, { ...pairStart(secret, 'scan').ask, y: 'A'.repeat(43) }, { ...pairStart(secret, 'scan').ask, sid: 5 }]) {
      const { request, status } = await setup()
      expect(await status(request('/link/pair', bad))).toBe(400)
    }
  })

  it('keeps independent encrypted credentials across restarts and revokes by device id, even for like names', async () => {
    const a = await setup()
    const one = await a.pair('  Desk\n\u202e ')
    const two = await a.pair('Desk')
    expect(one.key.length === 32 && Buffer.compare(one.key, two.key) !== 0).toBe(true)
    const saved = JSON.stringify(a.store.load())
    for (const d of [one, two]) for (const how of ['base64', 'base64url', 'hex'] as const) expect(saved.includes(Buffer.from(d.key).toString(how))).toBe(false)
    const b = await setup({ store: a.store })
    const devices = (await b.phone.info())!.devices
    expect(devices).toEqual([1, 2].map(() => ({ id: expect.any(String), name: 'Desk', kind: 'phone', here: false, lastSeen: 100_000 })))
    expect(devices[0].id).not.toBe(devices[1].id)
    b.advance(300_000)
    const s = await b.session(one)
    await b.phone.revoke(devices[0].id)
    expect(await b.say(s, { do: 'read' })).toBe(410)
    expect(await b.status(b.request('/link/open', openStart(one.id, one.key).ask))).toBe(401)
    expect(await b.say(await b.session(two), { do: 'read' })).toEqual({ ok: true })
    expect((await b.phone.info())!.devices[0].lastSeen).toBe(400_000)
    const c = await setup({ store: a.store })
    expect(await c.status(c.request('/link/open', openStart(one.id, one.key).ask))).toBe(401)
    c.phone.erase()
    expect(await c.status(c.request('/link/open', openStart(two.id, two.key).ask))).toBe(401)
    expect(a.store.load()).toEqual([])
  })

  it('writes no key down when the computer has no safe place for it', async () => {
    const { store, pair, session, say, phone } = await setup({ vault: { ...vault, available: () => false } })
    expect(await say(await session(await pair()), { do: 'read' })).toEqual({ ok: true })
    expect(store.load()).toEqual([])
    expect((await phone.info())!.safe).toBe(false)
  })

  it('counts phones from before the encryption, and tells the page they still have open to pair again', async () => {
    const store = memory()
    store.save([{ id: 'old', name: 'Old phone', lastSeen: 5, hash: 'a'.repeat(64) }, { id: 'half' }, null])
    const { phone, status, request } = await setup({ store })
    expect(await phone.info()).toMatchObject({ old: 1, devices: [] })
    expect(await status(request('/api/events', undefined, ['Authorization: Bearer ' + 'x'.repeat(43)]))).toBe(401)
    expect(await status(request('/api/press', { id: 'desk' }))).toBe(401)
  })

  it('exposes only shared button artwork and forwards just an allowed id', async () => {
    const { phone, pair, session, say, hear, act } = await setup()
    const s = await session(await pair())
    const visible = { ...button, ...secret, hotkey: 'private' }
    phone.publish({ ...deck(visible, { ...button, id: 'twice' }, { ...button, id: 'twice' }, { ...button, id: ['bad'] }, { ...button, id: 'odd', kind: 'command' }, { ...button, id: 'vol', kind: 'slider' }, { ...button, id: 'f', kind: 'folder', to: 'home' }, null), ...secret, next: 'private' })
    visible.id = 'changed'
    const stream = hear(s)
    await vi.waitFor(() => expect(stream.parts()[0]?.deck!.boards[0].keys).toEqual([button, { ...button, id: 'vol', kind: 'slider' }, { ...button, id: 'f', kind: 'folder', to: 'home' }]))
    expect(JSON.stringify(stream.parts())).not.toContain('private')
    for (const id of ['changed', 'twice', 'bad', 'odd', 'constructor', 'f', 'vol', ['desk'], {}, undefined]) {
      expect(await say(s, { do: 'press', id })).toMatchObject({ ok: false })
    }
    expect(await say(s, { do: 'slide', id: 'desk', value: 0.5 })).toMatchObject({ ok: false })
    expect(await say(s, { do: 'slide', id: 'vol', value: 7 })).toMatchObject({ ok: false })
    for (const x of [{ do: 'run', command: 'x' }, { command: 'x' }, [], 'press']) expect(await say(s, x)).toMatchObject({ ok: false })
    expect(act).not.toHaveBeenCalled()
    expect(await say(s, { do: 'press', id: 'desk', ...secret })).toEqual({ ok: true })
    expect(await say(s, { do: 'slide', id: 'vol', value: 0.5, ...secret })).toEqual({ ok: true })
    expect(await say(s, { do: 'task', text: ' Buy milk\u202e ', ...secret })).toEqual({ ok: true })
    phone.publish(null)
    expect(await say(s, { do: 'press', id: 'desk' })).toMatchObject({ ok: false })
    expect(act.mock.calls.map(([v]) => v)).toEqual([{ do: 'press', id: 'desk' }, { do: 'slide', id: 'vol', value: 0.5 }, { do: 'task', text: 'Buy milk' }])
  })

  it('streams everything at first and then only what changed, and ends only the revoked streams', async () => {
    const { phone, pair, session, hear, status, request } = await setup({ timeoutMs: 500 })
    const one = await pair(), two = await pair()
    const timer = { label: 'Study', total: 60_000, endsAt: 200_000 }
    const input = { ...deck({ ...button, ...secret }), timer: { ...timer, ...secret }, tasks: [{ id: 't', title: 'Meet\n\nhi', done: false, ...secret }], keys: { desk: { on: true, ...secret }, other: { on: true } }, ...secret }
    phone.publish(input)
    const streams = [hear(await session(one)), hear(await session(one)), hear(await session(two))]
    await vi.waitFor(() => { for (const s of streams) expect(s.parts()).toMatchObject([{ ...deck(button), timer, tasks: [{ id: 't', title: 'Meet\n\nhi', done: false }], keys: { desk: { on: true } }, signals: [] }]) })
    expect(streams[0].response()).toMatch(/Content-Type: text\/plain/i)
    expect(JSON.stringify(streams[0].parts())).not.toMatch(/private|other/)
    await new Promise(resolve => setTimeout(resolve, 510))
    phone.publish(input)
    phone.publish({ ...input, timer: null })
    await vi.waitFor(() => expect(streams[2].parts().slice(1)).toEqual([{ now: 100_000, timer: null }]))
    await phone.revoke((await phone.info())!.devices[0].id)
    await Promise.all([streams[0].done, streams[1].done])
    expect(await status(request('/link/open', openStart(one.id, one.key).ask))).toBe(401)
    phone.publish({ ...deck({ ...button, icon: 'data:image/svg+xml;base64,abc', color: secret }), look: { bg: 'url(private)' }, timer: { ...timer, endsAt: secret }, front: 'nowhere' })
    await vi.waitFor(() => expect(streams[2].parts()[2]).toMatchObject({ deck: { boards: [{ keys: [{ ...button, icon: 'zap', color: '#ffb454' }] }] }, tasks: [] }))
    phone.erase()
    await streams[2].done
    expect(streams.map(s => s.parts().length)).toEqual([2, 2, 3])
  })

  it('leaves nothing readable on the wire, and refuses what is altered or sent again', async () => {
    const { phone, pair, session, closed, hear, request, send, status, act, tryPair } = await setup()
    phone.publish({ ...deck({ ...button, label: 'Payroll' }), tasks: [{ id: 't', title: 'Call the bank', done: false }] })
    const code = (await phone.info())!.code
    const wire: string[] = []
    const device = await tryPair(code, 'code', 'Kitchen tablet') as Device
    const me = openStart(device.id, device.key)
    const opening = request('/link/open', me.ask)
    const opened = await send(opening)
    const s: Session = { ...me.finish(JSON.parse(opened.split('\r\n\r\n')[1])), n: 0 }
    const stream = hear(s)
    await vi.waitFor(() => expect(stream.parts()).toHaveLength(1))
    const press = closed(s, 'say', { do: 'press', id: 'desk' })
    const pressed = request('/link/say', press)
    wire.push(opening, opened, stream.response(), pressed, await send(pressed))
    expect(act).toHaveBeenCalledOnce()
    for (const word of ['Payroll', 'desk', 'press', 'bank', 'Kitchen', code, Buffer.from(device.key).toString('base64url')]) expect(wire.join('')).not.toContain(word)
    // Sent again by somebody who listened, and changed on the way.
    expect(await status(pressed)).toBe(409)
    expect(await status(opening)).toBe(409)
    const next = closed(s, 'say', { do: 'press', id: 'desk' })
    const flip = Buffer.from(toBytes(next.d)); flip[3]! ^= 1
    expect(await status(request('/link/say', { ...next, d: flip.toString('base64url') }))).toBe(400)
    expect(await status(request('/link/say', { ...next, n: next.n + 1 }))).toBe(400)
    expect(await status(request('/link/hear', next))).toBe(400)
    expect(await status(request('/link/say', { ...next, s: (await session(await pair())).s }))).toBe(400)
    expect(act).toHaveBeenCalledOnce()
    expect(await status(request('/link/say', next))).toBe(200)
    expect(act).toHaveBeenCalledTimes(2)
  })

  it('does once what a phone asks for twice after a hiccup', async () => {
    const { phone, pair, session, say, act } = await setup()
    phone.publish(deck(button))
    const d = await pair()
    for (let i = 0; i < 2; i++) expect(await say(await session(d), { do: 'press', id: 'desk', once: 'abc' })).toEqual({ ok: true })
    expect(act).toHaveBeenCalledOnce()
  })

  it('says that it was done only once the main window has done it', async () => {
    let done!: (error: string | null) => void
    const act = vi.fn(() => new Promise<string | null>((yes) => { done = yes }))
    const { pair, session, say } = await setup({ act })
    const d = await pair()
    const answers: unknown[] = []
    const ask = async (once: string) => { answers.push(await say(await session(d), { do: 'task', text: 'Milk', once })) }
    const first = ask('a'), again = ask('a')
    await vi.waitFor(() => expect(act).toHaveBeenCalledOnce())
    await new Promise((r) => setTimeout(r, 60))
    expect(answers).toEqual([])
    done('It could not be saved.')
    await Promise.all([first, again])
    expect(answers).toEqual([{ ok: false, error: 'It could not be saved.' }, { ok: false, error: 'It could not be saved.' }])
    // Nothing came of it, so it may be asked again.
    const third = ask('a')
    await vi.waitFor(() => expect(act).toHaveBeenCalledTimes(2))
    done(null)
    await third
    expect(answers[2]).toEqual({ ok: true })
  })

  it('does not count on a window that does not answer', async () => {
    const sent: { n: number; until: number; verb: unknown }[] = []
    const errands = createErrands((x) => sent.push(x), 30)
    const lost = errands.ask({ do: 'task', text: 'Milk' })
    const found = errands.ask({ do: 'read' })
    expect(sent.map((x) => x.verb)).toEqual([{ do: 'task', text: 'Milk' }, { do: 'read' }])
    errands.done(sent[1]!.n, null)
    expect(await found).toBeNull()
    expect(await lost).toMatch(/did not arrive/)
    expect(sent[0]!.until).toBeLessThanOrEqual(Date.now())
    errands.done(sent[0]!.n, null)
  })

  it('does not call something lost that may still be saved, and knows the outcome when it is asked again', async () => {
    const sent: Errand[] = []
    const errands = createErrands((x) => sent.push(x), 20)
    const task = { do: 'task', text: 'Milk' } as const
    expect(await errands.ask(task, 'd a', { by: 'd' })).toBe(UNSURE)
    // Asked again while nobody knows: it goes out under the same number, so the window can tell.
    const again = errands.ask(task, 'd a', { by: 'd' })
    expect(sent.map((x) => [x.n, x.by])).toEqual([[1, 'd'], [1, 'd']])
    expect(sent[1]!.until).toBeGreaterThanOrEqual(sent[0]!.until)
    expect(await again).toBe(UNSURE)
    // It was saved after all, just too late for the answer.
    errands.done(1, null)
    expect(await errands.ask(task, 'd a')).toBeNull()
    expect(sent).toHaveLength(2)
    // It was refused after all, so asking again really tries again.
    expect(await errands.ask(task, 'd b')).toBe(UNSURE)
    errands.done(2, 'It could not be saved.')
    const third = errands.ask(task, 'd b')
    expect(sent.at(-1)!.n).toBe(3)
    errands.done(3, null)
    expect(await third).toBeNull()
  })

  it('tells the phone that something is not certain, and passes the same name on when it asks again', async () => {
    const act = vi.fn(async (_v: unknown, _d: unknown, _once?: string): Promise<string | null> => UNSURE)
    const { pair, session, say } = await setup({ act })
    const d = await pair(), ask = async () => say(await session(d), { do: 'task', text: 'Milk', once: 'x' })
    expect(await ask()).toEqual({ ok: false, error: UNSURE, unsure: true })
    act.mockResolvedValue(null)
    expect(await ask()).toEqual({ ok: true }); expect(await ask()).toEqual({ ok: true })
    expect(act.mock.calls.map(([, , once]) => once)).toEqual(['x', 'x'])
  })

  it('lets only the newest place of a slider through, for each device', async () => {
    const { phone, pair, session, closed, say, status, request, act } = await setup()
    phone.publish(deck({ ...button, id: 'vol', kind: 'slider' }, { ...button, id: 'dim', kind: 'slider' }))
    const s = await session(await pair())
    const slide = (id: string, value: number, turn?: number) => ({ do: 'slide', id, value, ...(turn !== undefined && { run: 'page', turn }) })
    const late = closed(s, 'say', slide('vol', 0.4, 1))
    expect(await say(s, slide('vol', 0.9, 2))).toEqual({ ok: true })
    expect(await status(request('/link/say', late))).toBe(200)
    expect(await say(s, slide('dim', 0.1, 1))).toEqual({ ok: true })
    // A page from before the counter goes by the number of the message.
    const old = closed(s, 'say', slide('vol', 0.2))
    expect(await say(s, slide('vol', 0.3))).toEqual({ ok: true })
    expect(await status(request('/link/say', old))).toBe(200)
    const other = await session(await pair())
    expect(await say(other, slide('vol', 0.5, 1))).toEqual({ ok: true })
    expect(act.mock.calls.map(([v]) => (v as { value: number }).value)).toEqual([0.9, 0.1, 0.3, 0.5])
  })

  it('rejects foreign origins, ambiguous headers and other hosts before pairing or pressing', async () => {
    const { origin, authority, request, send, status, pair, tryPair, session, closed, act, phone } = await setup()
    phone.publish(deck(button))
    const wire = request('/link/say', closed(await session(await pair()), 'say', { do: 'press', id: 'desk' }))
    for (const header of ['Origin: null', 'Origin: ', 'Origin: https://example.org', 'Host: ' + authority,
      'Origin: ' + origin + '\r\nOrigin: ' + origin, 'X:a\r\n'.repeat(1050) + 'Origin: null']) {
      const response = await send(wire.replace('Content-Type:', header + '\r\nContent-Type:'))
      expect(response).toMatch(/^HTTP\/1.1 403/)
      expect(response).not.toMatch(/access-control/i)
    }
    expect(await status(wire.replace(authority, 'example.org'))).toBe(403)
    expect(await status(wire.replace('application/json', 'text/plain'))).toBe(415)
    const preflight = await send(wire.replace('POST ', 'OPTIONS '))
    expect(preflight).toMatch(/^HTTP\/1.1 405/)
    expect(preflight).not.toMatch(/access-control/i)
    expect(await tryPair(undefined, 'code', 'x', ['Origin: null'])).toBe(403)
    expect((await phone.info())!.devices).toHaveLength(1)
    expect(act).not.toHaveBeenCalled()
  })

  it('lets the Pharos website in by name and no other one', async () => {
    const site = 'https://pharos.example'
    const { request, send, phone } = await setup({ sites: [site] })
    const ask = (from: string, more: string[] = []) => send(request('/link/open', {}, ['Origin: ' + from, 'Access-Control-Request-Method: POST', ...more]).replace('POST ', 'OPTIONS '))
    const yes = await ask(site, ['Access-Control-Request-Private-Network: true'])
    expect(yes).toMatch(/^HTTP\/1.1 204/)
    expect(yes).toMatch(/Access-Control-Allow-Origin: https:\/\/pharos\.example\r/)
    expect(yes).toMatch(/Access-Control-Allow-Private-Network: true/)
    expect(yes).toMatch(/Vary: Origin/)
    expect(await ask(site)).not.toMatch(/Private-Network/)
    for (const from of ['https://pharos.example.evil.org', 'http://pharos.example', 'https://pharos.example:8443', 'https://evil.org', 'null']) {
      const no = await ask(from)
      expect(no).toMatch(/^HTTP\/1.1 403/)
      expect(no).not.toMatch(/access-control/i)
    }
    expect((await phone.info())!.devices).toHaveLength(0)
  })

  it('asks for a website that comes over the Wi-Fi too, and turns it away while websites are off', async () => {
    const site = 'https://pharos.example'
    const allow = vi.fn(async (_name: string, _site: string) => false)
    const { phone, tryPair } = await setup({ sites: [site], allow })
    const go = () => tryPair(undefined, 'code', 'Web app', ['Origin: ' + site])
    expect(await go()).toBe(423)
    expect(allow).not.toHaveBeenCalled()
    const here = await phone.start(0, true)
    stop.push(here.close)
    expect(await go()).toBe(403)
    expect(allow).toHaveBeenCalledExactlyOnceWith('Web app', site)
    expect((await phone.info())!.devices).toEqual([])
    allow.mockResolvedValue(true)
    expect(typeof await go()).toBe('object')
    expect((await phone.info())!.devices).toMatchObject([{ name: 'Web app', kind: 'web' }])
    // The page this computer gives to a phone itself needs no question. The code is on the screen.
    expect(typeof await tryPair()).toBe('object')
    expect(allow).toHaveBeenCalledTimes(2)
  })

  it('ends what the website has open when websites are switched off, also over the Wi-Fi, and needs no new code later', async () => {
    const site = 'https://pharos.example', from = ['Origin: ' + site]
    const gone = vi.fn()
    const { phone, store, tryPair, pair, session, say, hear, status, request, act } = await setup({ sites: [site], allow: async () => true, gone })
    const here = await phone.start(0, true)
    stop.push(here.close)
    const web = await tryPair(undefined, 'code', 'Web app', from) as Device, tablet = await pair()
    const [w, t] = [await session(web, from), await session(tablet)]
    const [seen, other] = [hear(w), hear(t)]
    await vi.waitFor(() => { expect(seen.parts()).toHaveLength(1); expect(other.parts()).toHaveLength(1) })
    await here.close(); phone.off('web')
    await seen.done
    expect(gone.mock.calls).toEqual([[[web.id]]])
    expect(await say(w, { do: 'read' })).toBe(410)
    // Its key is known and gets nowhere, whether it says that it is the website or not.
    for (const h of [from, []]) expect(await status(request('/link/open', openStart(web.id, web.key).ask, h))).toBe(423)
    expect(act).not.toHaveBeenCalled()
    expect(await say(t, { do: 'read' })).toEqual({ ok: true })
    phone.publish(deck(button))
    await vi.waitFor(() => expect(other.parts()).toHaveLength(2))
    expect(seen.parts()).toHaveLength(1)
    // One saved without the mark goes by where its request comes from.
    const plain = memory()
    plain.save((store.load() as SavedDevice[]).map(({ kind: _, ...d }) => d))
    const b = await setup({ sites: [site], store: plain })
    expect(await b.status(b.request('/link/open', openStart(web.id, web.key).ask, from))).toBe(423)
    expect(await b.status(b.request('/link/open', openStart(web.id, web.key).ask))).toBe(423)
    expect(await b.say(await b.session(tablet), { do: 'read' })).toEqual({ ok: true })
    // Switched on again it is back by itself.
    stop.push((await phone.start(0, true)).close)
    expect(await say(await session(web, from), { do: 'read' })).toEqual({ ok: true })
  })

  it('turns phone pages away while only the website on this computer is let in', async () => {
    const lan = await setup()
    const here = await lan.phone.start(0, true)
    stop.push(here.close)
    const tablet = await lan.pair()
    const s = await lan.session(tablet)
    const ask = (path: string, body: unknown) => fetch(`http://127.0.0.1:${here.port}/link/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.status)
    expect(await ask('open', openStart(tablet.id, tablet.key).ask)).toBe(200)
    await stop.shift()!(); lan.phone.off('phone')
    expect(await ask('open', openStart(tablet.id, tablet.key).ask)).toBe(423)
    expect(await ask('say', lan.closed(s, 'say', { do: 'read' }))).toBe(410)
    expect(lan.act).not.toHaveBeenCalled()
    expect((await lan.phone.info())!.devices).toHaveLength(1)
  })

  it('says who lost access when a device is removed, also when that cannot be saved', async () => {
    const gone = vi.fn(), store = memory()
    const { phone, pair } = await setup({ gone, store })
    const [one, two] = [await pair(), await pair()]
    vi.spyOn(store, 'save').mockImplementationOnce(() => { throw new Error('disk full') })
    await expect(phone.revoke(one.id)).rejects.toThrow()
    phone.erase()
    expect(gone.mock.calls).toEqual([[[one.id]], [[two.id]]])
  })

  it('asks the person before a website on this computer is let in', async () => {
    const site = 'https://pharos.example'
    const allow = vi.fn(async (_name: string, _site: string) => false)
    const phone = createPhone({ page: phonePage, act: vi.fn(), vault, store: memory(), sites: [site], allow })
    const listener = await phone.start(0, true)
    stop.push(listener.close)
    const info = (await phone.info())!
    expect(info).toMatchObject({ url: '', scan: '', here: `http://127.0.0.1:${listener.port}` })
    const go = async () => {
      const me = pairStart((await phone.info())!.code, 'code')
      const post = (path: string, body: unknown) => fetch(info.here + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const keys = me.finish(((await (await post('/link/pair', me.ask)).json()) as { y: string }).y)
      return (await post('/link/paired', { sid: me.ask.sid, d: seal(keys.up, 0, 'pair', { name: 'Chrome' }) })).status
    }
    // Also for a program that does not say it is a website.
    expect(await go()).toBe(403)
    expect(allow).toHaveBeenCalledExactlyOnceWith('Chrome', info.here)
    expect((await phone.info())!.devices).toEqual([])
    allow.mockResolvedValue(true)
    expect(await go()).toBe(200)
    expect((await phone.info())!.devices).toMatchObject([{ name: 'Chrome', kind: 'web' }])
  })

  it('requires a key of its own on each protected route and accepts only the specified methods', async () => {
    const { pair, session, closed, request, status, act } = await setup()
    const d = await pair()
    const good = openStart(d.id, d.key).ask
    for (const bad of [{}, { ...good, id: undefined }, { ...good, id: 'x' }, { ...good, m: 'X'.repeat(43) }, openStart(d.id, new Uint8Array(32)).ask]) expect(await status(request('/link/open', bad))).toBe(401)
    const s = await session(d)
    for (const path of ['say', 'hear']) {
      expect(await status(request('/link/' + path, { ...closed(s, path, { do: 'press', id: 'desk' }), s: 'nobody' }))).toBe(410)
      expect(await status(request('/link/' + path, { s: s.s, n: 50, d: 'X'.repeat(80) }))).toBe(400)
      expect(await status(request('/link/' + path))).toBe(405)
    }
    expect(await status(request('/link/pair'))).toBe(405)
    expect(await status(request('/', {}))).toBe(405)
    expect(await status(request('/link/say?x=1', {}))).toBe(404)
    expect(await status(request('/link/say/', {}))).toBe(404)
    expect(act).not.toHaveBeenCalled()
  })

  it('rechecks sharing and revocation after receiving headers', async () => {
    const { phone, pair, session, closed, say, server, status, request, act } = await setup()
    phone.publish(deck(button))
    const s = await session(await pair())
    server.once('request', () => phone.publish(deck()))
    expect(await say(s, { do: 'press', id: 'desk' })).toMatchObject({ ok: false })
    phone.publish(deck(button))
    const id = (await phone.info())!.devices[0].id
    server.once('request', () => void phone.revoke(id))
    expect(await status(request('/link/say', closed(s, 'say', { do: 'press', id: 'desk' })))).toBe(410)
    expect(act).not.toHaveBeenCalled()
  })

  it('enforces byte limits on headers, declared and chunked bodies and refuses trailers and malformed JSON', async () => {
    const { phone, request, status, pair, session, closed, act } = await setup()
    phone.publish(deck(button))
    const data = closed(await session(await pair()), 'say', { do: 'press', id: 'desk' })
    const wire = request('/link/say', data)
    const prefix = wire.split('Content-Length:')[0] + 'Transfer-Encoding: chunked\r\n\r\n'
    const chunk = (part: string) => Buffer.byteLength(part).toString(16) + '\r\n' + part + '\r\n'
    const body = JSON.stringify(data).padEnd(16384)
    expect(await status(request('/', undefined, ['X: ' + 'a'.repeat(8192)]))).toBe(431)
    expect(await status(wire.replace(/Content-Length: \d+/, 'Content-Length: 16385'))).toBe(413)
    expect(await status(prefix + chunk(body) + chunk(' ') + '0\r\n\r\n')).toBe(413)
    expect(await status(prefix + chunk(body) + '0\r\nOrigin: null\r\n\r\n')).toBe(400)
    expect(await status(prefix + chunk('{') + '0\r\n\r\n')).toBe(400)
    expect(act).not.toHaveBeenCalled()
    expect(await status(prefix + chunk(body) + '0\r\n\r\n')).toBe(200)
    expect(act).toHaveBeenCalledOnce()
  })

  it('limits connections and counts even unauthorized requests in the rolling minute, apart from a paired device', async () => {
    const { server, request, status, advance, pair, session, say } = await setup()
    expect(server.maxConnections).toBe(32)
    expect(server.maxRequestsPerSocket).toBe(1)
    const s = await session(await pair())
    advance(60_000)
    const wire = request('/link/open', {})
    for (let i = 0; i < 30; i++) expect(await status(wire)).toBe(401)
    advance(59_999)
    expect(await status(wire)).toBe(429)
    expect(await status(request('/'))).toBe(429)
    expect(await say(s, { do: 'read' })).toEqual({ ok: true })
    advance(1)
    expect(await status(wire)).toBe(401)
  })

  it('cuts off partial headers and bodies, including attempts to keep an event socket open', async () => {
    const { request, pair, session, closed, send, act, status } = await setup({ timeoutMs: 300 })
    const s = await session(await pair())
    expect(await status(request('/', undefined, ['Content-Length: 1']))).toBe(400)
    await Promise.all(['GET / HTTP/1.1\r\n', request('/link/hear', closed(s, 'hear', {})).slice(0, -1), request('/link/say', closed(s, 'say', { do: 'read' })).slice(0, -1)].map(async wire => {
      const start = performance.now()
      expect(await send(wire)).toBe('')
      expect(performance.now() - start).toBeGreaterThanOrEqual(250)
    }))
    expect(act).not.toHaveBeenCalled()
  })

  it('keeps failed pairing out of memory and returns no internal error details', async () => {
    const fail = () => { throw new Error('private detail') }
    const store = memory()
    const { phone, tryPair, pair, session, say } = await setup({ store, act: fail })
    const save = vi.spyOn(store, 'save').mockImplementationOnce(fail)
    expect(await tryPair()).toBe(500)
    expect((await phone.info())!.devices).toEqual([])
    save.mockRestore()
    phone.publish(deck(button))
    expect(await say(await session(await pair()), { do: 'press', id: 'desk' })).toEqual({ ok: false, error: 'That did not work.' })
  })

  it('cuts off access and reports the error if revocation cannot be saved', async () => {
    const { phone, pair, session, hear, request, status, store } = await setup()
    const device = await pair()
    const stream = hear(await session(device))
    await vi.waitFor(() => expect(stream.parts()).toHaveLength(1))
    expect((await phone.info())!.devices[0].here).toBe(true)
    const id = (await phone.info())!.devices[0].id
    vi.spyOn(store, 'save').mockImplementationOnce(() => { throw new Error('disk full') })
    await expect(phone.revoke(id)).rejects.toThrow('disk full')
    await stream.done
    expect(await status(request('/link/open', openStart(device.id, device.key).ask))).toBe(401)
    await phone.revoke(id)
    expect(store.load() as SavedDevice[]).toEqual([])
  })

  it('says that a removal is not saved yet, and saves it as soon as that works', async () => {
    const store = memory()
    const { phone, pair, status, request } = await setup({ store, retryMs: 20 })
    const [one, two] = [await pair(), await pair()]
    expect((await phone.info())!.unsaved).toBe(false)
    const save = vi.spyOn(store, 'save').mockImplementation(() => { throw new Error('disk full') })
    await expect(phone.revoke(one.id)).rejects.toThrow()
    expect(await phone.info()).toMatchObject({ unsaved: true, devices: [{ id: two.id }] })
    await vi.waitFor(() => expect(save.mock.calls.length).toBeGreaterThan(2))
    expect(await status(request('/link/open', openStart(one.id, one.key).ask))).toBe(401)
    save.mockRestore()
    await vi.waitFor(async () => expect((await phone.info())!.unsaved).toBe(false))
    expect((store.load() as SavedDevice[]).map((d) => d.id)).toEqual([two.id])
  })

  it('keeps a deck published before start and closes active event streams on shutdown', async () => {
    const { phone, pair, session, hear } = await setup({}, deck(button))
    const stream = hear(await session(await pair()))
    await vi.waitFor(() => expect(stream.parts()[0]?.deck!.boards[0].keys).toEqual([button]))
    await stop.pop()!()
    await stream.done
    expect(await phone.info()).toBeNull()
  })
})

it('retains unreadable 3.1.0 pairings across saves until revoked or erased', async () => {
  const store = memory()
  const saved = JSON.parse((await import('node:fs')).readFileSync('tests/fixtures/phones.json', 'utf8'))
  store.save(saved)
  const a = await setup({ store, vault: { ...vault, decrypt() { throw Error('locked') } } })
  await a.phone.revoke(saved[0].id)
  expect(store.load()).toEqual(saved.slice(1))
  const b = await setup({ store })
  expect((await b.phone.info())?.devices[0].id).toBe(saved[1].id)
  a.phone.erase()
  expect(store.load()).toEqual([])
})

it('isolates the mirror, rejects writes and projects only display fields on each update', async () => {
  const phone = await setup()
  const deckOnly = await phone.pair()
  const m = await setup({ mirror: () => undefined })
  expect(await m.status(m.request('/link/open', openStart(deckOnly.id, deckOnly.key).ask))).toBe(401)
  expect(await m.status(m.request('/link/hear', {}))).not.toBe(200)
  expect(await m.status(m.request('/../phones.json'))).toBe(404)
  const screen = await m.pair()
  const session = await m.session(screen)
  expect(await m.status(m.request('/link/say', m.closed(session, 'say', { do: 'read' })))).toBe(403)
  expect(m.act).not.toHaveBeenCalled()
  const stream = m.hear(session)
  await vi.waitFor(() => expect(stream.parts()).toHaveLength(1))
  m.phone.publish({
    connections: [{ id: 'test', source: 'canvas', keys: ['fake-key'], set: { token: 'fake-token' },
      feed: { data: { courses: [{ id: 'math', name: 'Math', url: 'https://private.example' }], token: 'hidden' } } }],
    settings: { theme: 'night', key: 'fake-token', webhook: 'fake-hook' },
    boards: [{ slots: [{ action: { label: 'Home', command: 'fake-command', path: '/home/secret', url: 'https://private.example' } }] }],
    data: { tasks: [{ title: 'Lunch', picture: '/home/secret' }] },
  })
  await vi.waitFor(() => expect(stream.parts()).toHaveLength(2))
  expect(stream.parts()[1]).toEqual({ now: expect.any(Number), screen: {
    connections: [{ id: 'test', source: 'canvas', feed: { data: { courses: [{ id: 'math', name: 'Math' }] } } }],
    settings: { theme: 'night' }, boards: [{ slots: [{ action: { label: 'Home' } }] }],
    data: { tasks: [{ title: 'Lunch' }] },
  } })
  await m.phone.revoke(screen.id)
  await stream.done
  expect(await m.status(m.request('/link/open', openStart(screen.id, screen.key).ask))).toBe(401)
})
