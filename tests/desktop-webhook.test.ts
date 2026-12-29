import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { Server } from 'node:http'
import { connect, type Socket } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startWebhook } from '../electron/webhook'
import { parseWebhook } from '../src/core/notify'

const host = '127.0.0.1'
const credential = randomUUID()
const auth = `Authorization: Bearer ${credential}`
const valid = JSON.stringify({ title: 'Done' })

function post(body = valid, headers = [auth], authority = host) {
  return [
    'POST /notify HTTP/1.1', `Host: ${authority}`, ...headers, 'Content-Type: application/json',
    `Content-Length: ${Buffer.byteLength(body)}`, '', body,
  ].join('\r\n')
}

// Some offline runners deny bind(2) even on loopback. Pass the same HTTP bytes over
// a connected Unix socket pair in that case, with the child owning the client end.
function socketPair(server: Server, wire: string) {
  const child = spawn(process.execPath, ['-e', `
    const fs = require('node:fs')
    fs.writeFileSync(3, fs.readFileSync(0))
    const buf = Buffer.alloc(4096)
    let n
    while ((n = fs.readSync(3, buf))) fs.writeSync(1, buf, 0, n)
  `], { stdio: ['pipe', 'pipe', 'inherit', 'pipe'], timeout: 5000 })
  const socket = child.stdio[3] as Socket
  server.emit('connection', socket)
  socket.resume()
  child.stdin!.end(wire)
  return child
}

let stop: (() => Promise<void>) | undefined
afterEach(async () => {
  await stop?.()
  stop = undefined
  vi.restoreAllMocks()
})

async function setup(options: Partial<Parameters<typeof startWebhook>[0]> = {}) {
  const incoming = vi.fn((_body: unknown) => {})
  const listen = vi.spyOn(Server.prototype, 'listen')
  let port: number | undefined
  try {
    const hook = await startWebhook({ port: 0, token: () => credential, incoming, ...options })
    stop = hook.close
    port = hook.port
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM' || process.platform === 'win32') throw error
  }
  expect(listen).toHaveBeenCalledWith({ host, port: 'port' in options ? options.port ?? 4271 : 0 })
  const server = listen.mock.instances[0] as Server
  listen.mockRestore()
  if (port !== undefined) expect(server.address()).toMatchObject({ address: host, port })

  async function send(wire: string) {
    let response = ''
    if (port === undefined) {
      const child = socketPair(server, wire)
      child.stdout!.on('data', chunk => { response += chunk })
      const [code] = await once(child, 'close')
      expect(code).toBe(0)
    } else {
      const client = connect(port, host)
      client.setTimeout(5000, () => client.destroy(new Error('Webhook did not close')))
      client.write(wire)
      for await (const chunk of client) response += chunk
    }
    return response
  }
  async function status(wire: string) {
    return Number(/^HTTP\/1\.1 (\d+)/.exec(await send(wire))?.[1])
  }
  return { send, status, incoming }
}

describe('local notification webhook', () => {
  it('defaults to loopback port 4271 and refuses non-numeric listen targets', async () => {
    await expect(startWebhook({ port: '4271' as unknown as number, token: () => null, incoming: vi.fn() }))
      .rejects.toThrow(RangeError)
    const { status } = await setup({ port: undefined })
    expect(await status(post(valid, [auth], 'localhost:4271'))).toBe(204)
  })

  it('forwards only parsed notification fields and preserves deduplication on the second parse', async () => {
    const { status, incoming } = await setup()
    const payload = {
      title: '  Build 🔔 ', body: 'ok', priority: 'high', kind: 'code', source: 'CI:build', key: ' job ',
      url: 'javascript:alert(1)', id: 'launch', run: 'launch', action: { id: 'launch' }, deck: {},
      steps: [{ type: 'command', command: 'calc' }], command: 'calc', dedupeKey: 'privileged',
    }
    expect(await status(post(JSON.stringify(payload), [auth], 'LOCALHOST'))).toBe(204)
    expect(incoming).toHaveBeenCalledExactlyOnceWith({
      title: 'Build 🔔', body: 'ok', priority: 'high', kind: 'code', source: 'CI:build', key: 'job', url: undefined,
    })
    expect(parseWebhook(incoming.mock.calls[0][0])).toEqual(parseWebhook(payload))
  })

  it('rejects every Origin, ambiguous headers and non-local hosts without CORS', async () => {
    const { send, status, incoming } = await setup()
    for (const origin of ['', 'null', 'http://localhost']) {
      const response = await send(post(valid, [auth, `oRiGiN: ${origin}`]))
      expect(response).toMatch(/^HTTP\/1.1 403/)
      expect(response).not.toMatch(/access-control/i)
    }
    for (const authority of ['localhost.example', '127.0.0.1@evil', '[::1]', '127.1', 'localhost:65536', 'localhost:abc']) {
      expect(await status(post(valid, [auth], authority))).toBe(403)
    }
    expect(await status(post(valid, [auth, 'Host: localhost']))).toBe(403)
    expect(await status(post().replace(`Host: ${host}\r\n`, ''))).toBe(400)
    expect(await status(post(valid, [auth, 'X:a\r\n'.repeat(1050) + 'Origin: null']))).toBe(403)
    expect(incoming).not.toHaveBeenCalled()
  })

  it('requires exactly one valid bearer credential, reflecting rotation or removal immediately', async () => {
    let current: string | null = credential
    const { status, incoming } = await setup({ token: () => current })
    for (const headers of [[], [auth, auth], ['Authorization: Bearer'], [auth.slice(0, -1)], [auth + 'x'],
      [`Authorization: Bearer ${randomUUID()}`], [`Authorization: Basic ${credential}`]]) {
      expect(await status(post(valid, headers))).toBe(401)
    }
    current = randomUUID()
    expect(await status(post())).toBe(401)
    expect(await status(post(valid, [`Authorization: bearer ${current}`]))).toBe(204)
    current = null
    expect(await status(post())).toBe(401)
    expect(incoming).toHaveBeenCalledTimes(1)
  })

  it('accepts only POST /notify and valid JSON notifications', async () => {
    const { status, incoming } = await setup()
    for (const route of ['/notify?x=1', '/notify/', '/api/press']) {
      expect(await status(post().replace('/notify', route))).toBe(404)
    }
    for (const method of ['OPTIONS', 'GET', 'PUT']) {
      expect(await status(post().replace('POST', method))).toBe(405)
    }
    for (const body of ['', '{', 'null', '[]', '{"title":"  "}', '{"title":5}']) {
      expect(await status(post(body))).toBe(400)
    }
    expect(incoming).not.toHaveBeenCalled()
  })

  it('fails closed on a locked store or rotation while reading the body', async () => {
    const token = vi.fn((): string => { throw new Error('locked') })
    const { status, incoming } = await setup({ token })
    expect(await status(post())).toBe(401)
    token.mockReturnValueOnce(credential).mockReturnValueOnce(randomUUID())
    expect(await status(post())).toBe(401)
    expect(incoming).not.toHaveBeenCalled()
  })

  it('bounds both declared and streamed bytes and checks trailers before delivery', async () => {
    const { status, incoming } = await setup()
    const prefix = ['POST /notify HTTP/1.1', 'Host: localhost', auth, 'Transfer-Encoding: chunked', '', ''].join('\r\n')
    const chunk = (part: string) => Buffer.byteLength(part).toString(16) + '\r\n' + part + '\r\n'
    const exact = valid.padEnd(16384)
    expect(await status(post(exact))).toBe(204)
    expect(await status(post(valid).replace(/Content-Length: \d+/, 'Content-Length: 16385'))).toBe(413)
    expect(await status(prefix + chunk(exact) + chunk(' ') + '0\r\n\r\n')).toBe(413)
    expect(await status(prefix + chunk(valid) + '0\r\nOrigin: null\r\n\r\n')).toBe(400)
    expect(await status(prefix + chunk('{"title":') + chunk('"界"}') + '0\r\n\r\n')).toBe(204)
    expect(incoming).toHaveBeenCalledTimes(2)
  })

  it('limits requests across sockets, including failed authentication, and recovers after a minute', async () => {
    let now = 100
    const { status, incoming } = await setup({ now: () => now })
    expect(await status(post(valid, []))).toBe(401)
    for (let i = 0; i < 29; i++) expect(await status(post())).toBe(204)
    now += 59_999
    expect(await status(post())).toBe(429)
    now++
    expect(await status(post())).toBe(204)
    expect(incoming).toHaveBeenCalledTimes(30)
  })

  it('closes unfinished headers and unfinished bodies on a deadline', async () => {
    const { send, incoming } = await setup({ timeoutMs: 300 })
    await Promise.all(['POST /notify HTTP/1.1\r\n', post().slice(0, -1)].map(async wire => {
      const start = performance.now()
      expect(await send(wire)).toBe('')
      expect(performance.now() - start).toBeGreaterThanOrEqual(250)
    }))
    expect(incoming).not.toHaveBeenCalled()
  })

  it('returns no private details if delivery fails', async () => {
    const { send } = await setup({ incoming: async () => { throw new Error('private detail') } })
    const response = await send(post())
    expect(response).toMatch(/^HTTP\/1.1 500/)
    expect(response).not.toContain('private detail')
  })
})
