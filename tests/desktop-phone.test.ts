import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { Server } from 'node:http'
import { connect, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPhone } from '../electron/phone'
import { phonePage } from '../electron/phone-page'

const host = '127.0.0.1'
const button = { id: 'desk', label: 'Work', icon: 'zap', color: '#123abc' }
const shared = { ...button, phone: true }
const secret = { steps: [{ type: 'command', command: 'private' }] }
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
  const press = vi.fn((_id: string) => {})
  const store = memory()
  const phone = createPhone({ page: phonePage, host, press, now: () => time, store, ...options })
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

  function request(path: string, token?: string, data?: unknown, headers: string[] = []) {
    const body = data === undefined ? '' : JSON.stringify(data)
    return [
      (body ? 'POST' : 'GET') + ' ' + path + ' HTTP/1.1', 'Host: ' + authority,
      ...(token ? ['Authorization: Bearer ' + token] : []), ...headers,
      ...(body ? ['Content-Type: application/json', 'Content-Length: ' + Buffer.byteLength(body)] : []), '', body,
    ].join('\r\n')
  }
  const send = (wire: string) => open(wire).done
  const status = async (wire: string) => Number(/^HTTP\/1\.1 (\d+)/.exec(await send(wire))?.[1])
  const json = async (wire: string) => {
    const response = await send(wire)
    expect(response.startsWith('HTTP/1.1 200')).toBe(true)
    return JSON.parse(response.split('\r\n\r\n')[1])
  }
  async function pair(name = 'Tablet'): Promise<string> {
    const body = await json(request('/api/pair', undefined, { code: (await phone.info())!.code, name }, ['Origin: ' + origin]))
    expect(Object.keys(body)).toEqual(['token'])
    return body.token
  }
  return { phone, server, store, press, origin, authority, request, open, send, status, json, pair, advance: (ms: number) => { time += ms } }
}

describe('phone deck', () => {
  it('stays off until started and refuses public, wildcard and invalid listen targets', async () => {
    const listen = vi.spyOn(Server.prototype, 'listen')
    for (const address of ['0.0.0.0', 'example.org', '172.32.1.1', '203.0.113.1', host]) {
      const phone = createPhone({ host: address, page: phonePage, press: vi.fn(), store: memory() })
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
    const { request, status, phone, advance, pair } = await setup()
    const first = (await phone.info())!
    expect(/^\d{6}$/.test(first.code)).toBe(true)
    expect(first.codeExpires).toBe(400_000)
    const attempt = (code: unknown) => status(request('/api/pair', undefined, { code }))
    for (const bad of [Number(first.code), [first.code], null, '12345', first.code + '0']) expect(await attempt(bad)).toBe(401)
    advance(299_999)
    expect(await attempt(first.code)).toBe(429)
    expect((await phone.info())!.code === first.code).toBe(true)
    advance(1)
    expect(await attempt(first.code)).toBe(401)
    const second = (await phone.info())!
    expect(second.code !== first.code).toBe(true)
    expect(second.codeExpires).toBe(700_000)
    for (let i = 0; i < 4; i++) expect(await attempt('')).toBe(401)
    expect(await attempt(second.code)).toBe(429)
    await phone.info(true)
    expect(await attempt(second.code)).toBe(401)
    await pair()
  })

  it('keeps independent hashed credentials across restarts and revokes by device id, even for like names', async () => {
    const a = await setup()
    const one = await a.pair('  Desk\n\u202e ')
    const two = await a.pair('Desk')
    expect(one !== two && one.length >= 40).toBe(true)
    const saved = JSON.stringify(a.store.load())
    expect(saved.includes(one) || saved.includes(two)).toBe(false)
    expect(saved.includes(createHash('sha256').update(one).digest('hex'))).toBe(true)
    const b = await setup({ store: a.store })
    const devices = (await b.phone.info())!.devices
    expect(devices).toEqual([1, 2].map(() => ({ id: expect.any(String), name: 'Desk', lastSeen: 100_000 })))
    expect(devices[0].id).not.toBe(devices[1].id)
    b.advance(300_000)
    await b.phone.revoke(devices[0].id)
    expect(await b.status(b.request('/api/deck', one))).toBe(401)
    expect(await b.status(b.request('/api/deck', two))).toBe(200)
    expect((await b.phone.info())!.devices[0].lastSeen).toBe(400_000)
    const c = await setup({ store: a.store })
    expect(await c.status(c.request('/api/deck', one))).toBe(401)
    c.phone.erase()
    expect(await c.status(c.request('/api/deck', two))).toBe(401)
    expect(a.store.load()).toEqual([])
  })

  it('exposes only shared button artwork and forwards just an allowed id', async () => {
    const { request, phone, pair, status, press, json } = await setup()
    const token = await pair()
    const visible = { ...shared, ...secret, hotkey: 'private' }
    phone.publish({ buttons: [visible, { ...shared, id: 'hidden', phone: 'true' }, { ...button, id: 'local' },
      { ...shared, id: 'twice' }, { ...button, id: 'twice' }, { ...shared, id: ['bad'] }, null], next: 'private' })
    visible.id = 'changed'
    expect(await json(request('/api/deck', token))).toEqual({ buttons: [button] })
    for (const id of ['local', 'hidden', 'changed', 'twice', 'bad', 'constructor', ['desk'], {}, undefined]) {
      expect(await status(request('/api/press', token, { id }))).toBe(404)
    }
    expect(await status(request('/api/press', token, { id: 'desk', ...secret }))).toBe(204)
    phone.publish(null)
    expect(await status(request('/api/press', token, { id: 'desk' }))).toBe(404)
    expect(press).toHaveBeenCalledExactlyOnceWith('desk')
  })

  it('streams full clean snapshots immediately and on change, then ends only the revoked streams', async () => {
    const { request, phone, pair, open, status } = await setup({ timeoutMs: 500 })
    const one = await pair(), two = await pair()
    const theme = { bg: '#123456', surface: '#abcdef', ink: '#113355', accent: '#332211' }
    const timer = { label: 'Study', endsAt: 200_000, running: true }
    const state = { buttons: [button], theme, next: 'Meet\n\ndata: hi', timer, time24: true, unread: 2 }
    const input = { ...state, ...secret, buttons: [{ ...shared, ...secret }, button.id, { ...button, id: 'hide' }],
      theme: { ...theme, ...secret }, timer: { ...timer, ...secret } }
    phone.publish(input)
    const streams = [one, one, two].map(t => open(request('/api/events', t)))
    await vi.waitFor(() => expect(streams.map(s => s.events())).toEqual([[state], [state], [state]]))
    expect(streams[0].response()).toMatch(/Content-Type: text\/event-stream/i)
    await new Promise(resolve => setTimeout(resolve, 510))
    phone.publish(input)
    phone.publish({ ...input, timer: null, unread: 3 })
    await vi.waitFor(() => expect(streams[2].events()).toEqual([state, { ...state, timer: null, unread: 3 }]))
    await phone.revoke((await phone.info())!.devices[0].id)
    await Promise.all([streams[0].done, streams[1].done])
    expect(await status(request('/api/events', one))).toBe(401)
    phone.publish({ ...input, theme: { bg: 'url(private)' }, timer: { ...timer, endsAt: secret },
      next: secret, unread: -1, buttons: [{ ...shared, icon: 'data:image/svg+xml;base64,abc', color: secret }] })
    await vi.waitFor(() => expect(streams[2].events()[2]).toMatchObject({
      buttons: [{ ...button, icon: 'zap', color: '#ffb454' }], timer: null, next: null, unread: 0, theme: { bg: '#04171c' },
    }))
    phone.erase()
    await streams[2].done
    expect(streams.map(s => s.events().length)).toEqual([2, 2, 3])
  })

  it('rejects foreign origins, ambiguous headers and other hosts before pairing or pressing', async () => {
    const { origin, authority, request, send, status, pair, press, phone } = await setup()
    phone.publish({ buttons: [shared] })
    const token = await pair()
    const wire = request('/api/press', token, { id: 'desk' })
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
    expect(await status(request('/api/pair', undefined, { code: (await phone.info())!.code }, ['Origin: null']))).toBe(403)
    expect((await phone.info())!.devices).toHaveLength(1)
    expect(press).not.toHaveBeenCalled()
  })

  it('requires a single bearer credential on each protected route and accepts only the specified methods', async () => {
    const { pair, request, status, press } = await setup()
    const token = await pair()
    for (const path of ['/api/deck', '/api/press', '/api/events']) {
      const data = path === '/api/press' ? { id: 'desk' } : undefined
      for (const bad of [undefined, token.slice(1), token + 'a', 'X'.repeat(43)]) {
        expect(await status(request(path, bad, data))).toBe(401)
      }
      expect(await status(request(path, token, data, ['Authorization: Bearer ' + token]))).toBe(401)
      expect(await status(request(path, token, data ? undefined : {}))).toBe(405)
    }
    expect(await status(request('/api/pair'))).toBe(405)
    expect(await status(request('/api/deck?x=1', token))).toBe(404)
    expect(await status(request('/api/press/', token, { id: 'desk' }))).toBe(404)
    expect(press).not.toHaveBeenCalled()
  })

  it('rechecks sharing and revocation after receiving headers', async () => {
    const { phone, pair, server, status, request, press } = await setup()
    phone.publish({ buttons: [shared] })
    const wire = request('/api/press', await pair(), { id: 'desk' })
    server.once('request', () => phone.publish({ buttons: [] }))
    expect(await status(wire)).toBe(404)
    phone.publish({ buttons: [shared] })
    const id = (await phone.info())!.devices[0].id
    server.once('request', () => void phone.revoke(id))
    expect(await status(wire)).toBe(401)
    expect(press).not.toHaveBeenCalled()
  })

  it('enforces byte limits on headers, declared and chunked bodies and refuses trailers and malformed JSON', async () => {
    const { phone, request, status, pair, press } = await setup()
    phone.publish({ buttons: [shared] })
    const token = await pair()
    const data = { id: 'desk' }
    const wire = request('/api/press', token, data)
    const prefix = wire.split('Content-Length:')[0] + 'Transfer-Encoding: chunked\r\n\r\n'
    const chunk = (part: string) => Buffer.byteLength(part).toString(16) + '\r\n' + part + '\r\n'
    const body = JSON.stringify(data).padEnd(16384)
    expect(await status(request('/', undefined, undefined, ['X: ' + 'a'.repeat(8192)]))).toBe(431)
    expect(await status(wire.replace(/Content-Length: \d+/, 'Content-Length: 16385'))).toBe(413)
    expect(await status(prefix + chunk(body) + chunk(' ') + '0\r\n\r\n')).toBe(413)
    expect(await status(prefix + chunk(body) + '0\r\nOrigin: null\r\n\r\n')).toBe(400)
    expect(await status(prefix + chunk('{') + '0\r\n\r\n')).toBe(400)
    expect(await status(prefix + chunk(body) + '0\r\n\r\n')).toBe(204)
    expect(press).toHaveBeenCalledExactlyOnceWith('desk')
  })

  it('limits connections and counts even unauthorized requests in the rolling minute', async () => {
    const { server, request, status, advance } = await setup()
    expect(server.maxConnections).toBe(32)
    expect(server.maxRequestsPerSocket).toBe(1)
    const wire = request('/api/deck')
    for (let i = 0; i < 30; i++) expect(await status(wire)).toBe(401)
    advance(59_999)
    expect(await status(wire)).toBe(429)
    advance(1)
    expect(await status(wire)).toBe(401)
  })

  it('cuts off partial headers and bodies, including attempts to keep an event socket open', async () => {
    const { request, pair, send, press, status } = await setup({ timeoutMs: 300 })
    const token = await pair()
    expect(await status(request('/api/events', token, undefined, ['Content-Length: 1']))).toBe(400)
    await Promise.all(['GET /api/events HTTP/1.1\r\n', request('/api/press', token, { id: 'desk' }).slice(0, -1)].map(async wire => {
      const start = performance.now()
      expect(await send(wire)).toBe('')
      expect(performance.now() - start).toBeGreaterThanOrEqual(250)
    }))
    expect(press).not.toHaveBeenCalled()
  })

  it('keeps failed pairing out of memory and returns no internal error details', async () => {
    const fail = () => { throw new Error('private detail') }
    const store = memory()
    const { request, phone, pair, send } = await setup({ store, press: fail })
    const save = vi.spyOn(store, 'save').mockImplementationOnce(fail)
    const response = await send(request('/api/pair', undefined, { code: (await phone.info())!.code }))
    expect(response).toMatch(/^HTTP\/1.1 500/)
    expect(response).not.toContain('private detail')
    expect((await phone.info())!.devices).toEqual([])
    save.mockRestore()
    phone.publish({ buttons: [shared] })
    const result = await send(request('/api/press', await pair(), { id: 'desk' }))
    expect(result).toMatch(/^HTTP\/1.1 500/)
    expect(result).not.toContain('private detail')
  })

  it('cuts off access and reports the error if revocation cannot be saved', async () => {
    const { phone, pair, request, open, status, store } = await setup()
    const token = await pair()
    const stream = open(request('/api/events', token))
    await vi.waitFor(() => expect(stream.events()).toHaveLength(1))
    const id = (await phone.info())!.devices[0].id
    vi.spyOn(store, 'save').mockImplementationOnce(() => { throw new Error('disk full') })
    await expect(phone.revoke(id)).rejects.toThrow('disk full')
    await stream.done
    expect(await status(request('/api/deck', token))).toBe(401)
    await phone.revoke(id)
    expect(store.load()).toEqual([])
  })

  it('keeps a deck published before start and closes active event streams on shutdown', async () => {
    const { phone, pair, request, open } = await setup({}, { buttons: [shared] })
    const stream = open(request('/api/events', await pair()))
    await vi.waitFor(() => expect(stream.events()[0]?.buttons).toEqual([button]))
    await stop.pop()!()
    await stream.done
    expect(await phone.info()).toBeNull()
  })
})
