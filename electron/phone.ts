import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { isIPv4, type AddressInfo, type Socket } from 'node:net'
import { networkInterfaces } from 'node:os'
import { cleanAction } from '../src/core/actions'
import type { PhoneInfo, Platform } from '../src/platform/types'

type Device = PhoneInfo['devices'][number] & { hash: string }
type Button = { id: string; label: string; icon: string; color: string }
interface Options {
  page: string
  press(id: string): void | Promise<void>
  store: { load(): unknown; save(devices: Device[]): void }
  host?: string
  now?: () => number
  timeoutMs?: number
}

const lifetime = 5 * 60_000
const maxBytes = 16 * 1024
const digest = (value: string) => createHash('sha256').update(value).digest()
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
const color = (v: unknown, fallback: string) => typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v) ? v : fallback
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

function cleanState(input: unknown) {
  const s = record(input), theme = record(s.theme), timer = record(s.timer)
  const unique = new Map<string, Button | null>()
  if (Array.isArray(s.buttons)) {
    for (const raw of s.buttons) {
      const { id, label, icon, color, phone } = record(raw)
      const a = cleanAction({ id, label, icon, color, steps: [] })
      if (!a) continue
      // An ambiguous id cannot safely identify the button that was shared.
      unique.set(a.id, phone === true && !unique.has(a.id)
        ? { id: a.id, label: a.label, icon: a.icon, color: a.color } : null)
    }
  }
  return {
    buttons: [...unique.values()].filter(b => b !== null),
    time24: s.time24 === true,
    theme: {
      bg: color(theme.bg, '#04171c'), surface: color(theme.surface, '#0d2b31'),
      ink: color(theme.ink, '#eaf4f1'), accent: color(theme.accent, '#ffc861'),
    },
    next: typeof s.next === 'string' ? s.next.slice(0, 256) : null,
    timer: typeof timer.label === 'string' && count(timer.endsAt) && typeof timer.running === 'boolean'
      ? { label: timer.label.slice(0, 80), endsAt: timer.endsAt, running: timer.running } : null,
    unread: count(s.unread) ? s.unread : 0,
  }
}

function pagePolicy(page: string) {
  // Hash the inline blocks as parsed by HTML, including whitespace.
  const hashes = (blocks: RegExp) => Array.from(page.replace(/\r\n?/g, '\n').matchAll(blocks),
    m => `'sha256-${digest(m[1]).toString('base64')}'`).join(' ') || "'none'"
  return [
    "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'",
    "connect-src 'self'", 'img-src data:',
    'script-src ' + hashes(/<script\b[^>]*>([\s\S]*?)<\/script>/gi),
    'style-src ' + hashes(/<style\b[^>]*>([\s\S]*?)<\/style>/gi),
  ].join('; ')
}

function local(address: string) {
  return isIPv4(address) && /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(address)
}

// Virtual machines, containers and VPNs have private addresses too, but no phone can reach them.
const unlikely = /vethernet|virtual|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|vpn|^(?:br-|veth|tun|tap|utun|wg|bridge|awdl|llw)/i

export function lanAddress(all = networkInterfaces()) {
  const found = Object.entries(all).flatMap(([name, list]) => (list ?? []).filter(i => !i.internal && local(i.address)).map(i => ({ name, address: i.address })))
  return (found.find(i => !unlikely.test(i.name)) ?? found[0])?.address
}

function deviceName(name: unknown) {
  if (typeof name !== 'string') return 'Phone'
  return name.replace(/[\p{Cc}\p{Bidi_Control}]/gu, '').trim().slice(0, 40) || 'Phone'
}

function restore(input: unknown): Device[] {
  if (!Array.isArray(input)) return []
  const devices: Device[] = []
  for (const item of input) {
    const { id, name, lastSeen, hash } = record(item)
    if (typeof id === 'string' && id && typeof hash === 'string' && /^[a-f\d]{64}$/.test(hash) && count(lastSeen)) {
      devices.push({ id, name: deviceName(name), lastSeen, hash })
    }
  }
  return devices
}

/** One registry survives disabling or changing ports. Nothing listens until main calls start. */
export function createPhone({ page, press, store, host, now = Date.now, timeoutMs = 5000 }: Options) {
  const policy = pagePolicy(page)
  let devices = restore(store.load())
  let state = cleanState(null)
  let frame = event()
  const streams = new Map<ServerResponse, Device>()
  const requests: number[] = []
  const taps = new Map<string, number[]>()
  let url = '', code = '', codeExpires = 0, wrong = 0

  function event() { return 'data: ' + JSON.stringify(state) + '\n\n' }

  function refresh(fresh = false) {
    const time = now()
    if (!fresh && time < codeExpires && time >= codeExpires - lifetime) return
    let next: string
    do { next = String(randomInt(1_000_000)).padStart(6, '0') } while (next === code)
    code = next
    codeExpires = time + lifetime
    wrong = 0
  }

  function save(next: Device[]) {
    store.save(next.map(d => ({ ...d })))
  }

  function pair(body: Record<string, unknown>, reply: (status: number, data?: unknown) => void) {
    refresh()
    if (wrong >= 5) return reply(429)
    const supplied = body.code
    if (typeof supplied !== 'string' || !/^\d{6}$/.test(supplied) || !timingSafeEqual(Buffer.from(code), Buffer.from(supplied))) {
      wrong++
      return reply(401)
    }
    const token = randomBytes(32).toString('base64url')
    const device = { id: randomUUID(), name: deviceName(body.name), lastSeen: now(), hash: digest(token).toString('hex') }
    // New credentials only work after a durable save.
    try { save([...devices, device]) } catch { return reply(500) }
    devices.push(device)
    reply(200, { token })
  }

  function remove(id: string | null) {
    // Stop access immediately even if the disk write fails. Let main report that failure.
    devices = id === null ? [] : devices.filter(d => d.id !== id)
    if (id === null) taps.clear()
    else taps.delete(id)
    for (const [res, device] of streams) {
      if (id === null || device.id === id) res.end()
    }
    save(devices)
  }

  const phone: Platform['phone'] = {
    async info(fresh = false) {
      if (!url) return null
      refresh(fresh)
      return { url, code, codeExpires, devices: devices.map(({ id, name, lastSeen }) => ({ id, name, lastSeen })) }
    },
    async revoke(id) { if (typeof id === 'string') remove(id) },
    publish(input) {
      state = cleanState(input)
      const next = event()
      if (frame === next) return
      frame = next
      for (const res of streams.keys()) {
        // A stalled phone can reconnect for a fresh snapshot instead of queuing updates.
        if (res.writableNeedDrain) res.destroy()
        else if (!res.writableEnded) res.write(frame)
      }
    },
  }

  function authorize(req: IncomingMessage) {
    const auth = req.headersDistinct.authorization
    const token = auth?.length === 1 && /^Bearer +([\w-]{43})$/i.exec(auth[0])?.[1]
    if (!token) return
    const hash = digest(token)
    return devices.find(d => timingSafeEqual(hash, Buffer.from(d.hash, 'hex')))
  }

  async function start(port = 4272) {
    const address = host ?? lanAddress()
    if (!address || !local(address)) throw new Error('No private IPv4 address available.')
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('Invalid phone port')
    const deadlines = new Map<Socket, NodeJS.Timeout>()
    let origin: URL

    function handle(req: IncomingMessage, res: ServerResponse) {
      res.setHeader('Connection', 'close')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      const reply = (status: number, data?: unknown) => {
        if (res.destroyed || res.writableEnded) return
        const body = data === undefined ? '' : JSON.stringify(data)
        res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) })
        res.end(body)
      }
      const headers = req.headersDistinct
      if (headers.host?.length !== 1 || headers.host[0] !== origin.host ||
        (headers.origin && (headers.origin.length !== 1 || headers.origin[0] !== origin.origin))) return reply(403)
      // A paired phone has its own, larger allowance. Fast tapping is fine, and a stranger cannot use it up.
      const paired = authorize(req)
      const list = paired ? taps.get(paired.id) ?? [] : requests
      if (paired) taps.set(paired.id, list)
      const time = now()
      while (list.length && time - list[0] >= 60_000) list.shift()
      if (list.length >= (paired ? 300 : 30)) return reply(429)
      list.push(time)
      const path = req.url
      const post = path === '/api/pair' || path === '/api/press'
      if (!post && path !== '/' && path !== '/api/deck' && path !== '/api/events') return reply(404)
      if (req.method !== (post ? 'POST' : 'GET')) return reply(405)
      if (Number(req.headers['content-length']) > maxBytes) return reply(413)
      if (!post && (headers['transfer-encoding'] || Number(req.headers['content-length']))) return reply(400)
      if (post && (headers['content-type']?.length !== 1 || !/^application\/json(?:\s*;|$)/i.test(headers['content-type'][0]))) return reply(415)
      if (req.headers.expect) res.writeContinue()
      const chunks: Buffer[] = []
      let size = 0
      req.on('error', () => res.destroy())
      req.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > maxBytes) return reply(413)
        chunks.push(chunk)
      })
      req.on('end', async () => {
        if (res.writableEnded || res.destroyed || req.socket.destroyed || url !== origin.origin) return
        if (req.rawTrailers.length) return reply(400)
        if (path === '/') {
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8', 'Content-Length': Buffer.byteLength(page),
            'Content-Security-Policy': policy, 'Referrer-Policy': 'no-referrer',
          })
          return res.end(page)
        }
        let body: Record<string, unknown> = {}
        if (post) {
          try {
            body = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))))
          } catch { return reply(400) }
        }
        if (path === '/api/pair') return pair(body, reply)
        // Check authority and the current button list only after the entire body has arrived.
        const device = authorize(req)
        if (!device) return reply(401)
        device.lastSeen = now()
        if (path === '/api/deck') return reply(200, { buttons: state.buttons })
        if (path === '/api/press') {
          const button = state.buttons.find(b => b.id === body.id)
          if (!button) return reply(404)
          try { await press(button.id) } catch { return reply(500) }
          return reply(204)
        }
        // Only a complete, authenticated event request can outlive the request deadline.
        clearTimeout(deadlines.get(req.socket))
        req.socket.setKeepAlive(true, 30_000)
        streams.set(res, device)
        res.once('close', () => streams.delete(res))
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
        res.write(frame)
      })
    }

    const server = createServer({ maxHeaderSize: 8192 }, handle)
    server.maxHeadersCount = 0
    server.maxConnections = 32
    server.maxRequestsPerSocket = 1
    server.on('checkContinue', handle)
    server.on('connection', socket => {
      if (socket.remoteAddress && !local(socket.remoteAddress)) return socket.destroy()
      const timer = setTimeout(() => socket.destroy(), timeoutMs)
      deadlines.set(socket, timer)
      socket.once('close', () => { clearTimeout(timer); deadlines.delete(socket) })
    })
    server.listen({ host: address, port })
    await once(server, 'listening')
    port = (server.address() as AddressInfo).port
    origin = new URL(`http://${address}:${port}`)
    url = origin.origin
    refresh(true)
    return {
      port,
      close: () => new Promise<void>(resolve => {
        if (url === origin.origin) url = ''
        server.close(() => resolve())
        server.closeAllConnections()
      }),
    }
  }

  function erase() {
    refresh(true)
    try { remove(null) } finally { phone.publish(null) }
  }
  return { ...phone, start, erase }
}
