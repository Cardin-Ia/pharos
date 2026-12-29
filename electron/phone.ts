import { randomBytes, randomInt, randomUUID, createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { isIPv4, type AddressInfo, type Socket } from 'node:net'
import { networkInterfaces } from 'node:os'
import { Once, openAnswer, openAsked, pairAnswer, seal, streamKey, toBytes, toText, unseal, type By } from '../src/link/crypto'
import { cleanHub, cleanVerb, PARTS, type Hub, type Part, type Verb } from '../src/link/words'
import type { Platform } from '../src/platform/types'

type Kind = 'phone' | 'web'
interface Device { id: string; name: string; kind: Kind; lastSeen: number; key: Uint8Array }
/** What is written down. The key only ever encrypted, by the computer's own key store. */
export interface SavedDevice { id: string; name: string; kind: Kind; lastSeen: number; key: string }
interface Options {
  page: string
  /** What a device asked for, already checked. Resolves once it is done, with what went wrong if something did. */
  act(verb: Verb, device: { id: string; name: string }): void | Promise<string | null | void>
  store: { load(): unknown; save(devices: SavedDevice[]): void }
  vault: { available(): boolean; encrypt(text: string): Buffer; decrypt(data: Buffer): string }
  /** Asks the person here before a website, or a program on this computer, is let in. */
  allow?(name: string, origin: string): Promise<boolean>
  /** Tells the person here that something was paired. */
  joined?(name: string): void
  /** How many are connected, each time that changes. */
  watching?(n: number): void
  /** The websites that are Pharos. No other page may ask anything. */
  sites?: readonly string[]
  icon?: Buffer
  host?: string
  now?: () => number
  timeoutMs?: number
  /** How long to wait before a removal that could not be saved is tried again. */
  retryMs?: number
}

const lifetime = 5 * 60_000
const maxBytes = 16 * 1024
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
const count = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0

function pagePolicy(page: string) {
  // Hash the inline blocks as parsed by HTML, including whitespace.
  const hashes = (blocks: RegExp) => Array.from(page.replace(/\r\n?/g, '\n').matchAll(blocks),
    m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ') || "'none'"
  return [
    "default-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'none'",
    "connect-src 'self'", "img-src data: 'self'",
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

/** How often each thing may happen in a minute. Strangers share one small allowance and cannot use up a paired device's. */
const LIMITS = { strangers: 30, open: 40, say: 600 }

/** Passes on what devices ask for and waits until the main window says it is done. A window that is still loading hears nothing, so silence means no. Shorter than a request may take, so that the phone hears of it. */
export function createErrands(send: (x: { n: number; until: number; verb: Verb }) => void, patience = 4000) {
  const waiting = new Map<number, (error: string | null) => void>()
  let last = 0
  return {
    ask: (verb: Verb) => new Promise<string | null>((yes) => {
      const n = ++last
      const stop = setTimeout(() => { waiting.delete(n); yes('It did not arrive. Pharos on your computer is still starting, or busy. Try again.') }, patience)
      waiting.set(n, (error) => { clearTimeout(stop); waiting.delete(n); yes(error) })
      // After that moment the window leaves it alone, so what was reported as lost does not turn up later. It gets a little less time than is waited here, to save it.
      send({ n, until: Date.now() + patience * 0.9, verb })
    }),
    done(n: unknown, error: unknown) { waiting.get(n as number)?.(typeof error === 'string' ? error.slice(0, 200) : null) },
  }
}

/** One registry survives disabling or changing ports. Nothing listens until main calls start. */
export function createPhone({ page, act, store, vault, allow, joined, watching, sites = [], icon, host, now = Date.now, timeoutMs = 5000, retryMs = 5000 }: Options) {
  const policy = pagePolicy(page)
  let old = 0
  let devices = restore(store.load())
  let state: Hub = cleanHub(null)
  let sent = frames(state)
  interface Stream { device: Device; key: Uint8Array; n: number }
  const streams = new Map<ServerResponse, Stream>()
  interface Session { device: Device; up: Uint8Array; down: Uint8Array; once: Once; since: number; proved: boolean }
  const sessions = new Map<string, Session>()
  const pairing = new Map<string, { keys: ReturnType<typeof pairAnswer>['keys']; by: By; until: number }>()
  const hits = new Map<string, number[]>()
  let url = '', near = '', code = '', secret = '', codeExpires = 0, wrong = 0

  /** Devices from before the traffic was encrypted cannot connect any more. They are counted, so the person hears about it. */
  function restore(input: unknown): Device[] {
    if (!Array.isArray(input)) return []
    const out: Device[] = []
    for (const item of input) {
      const { id, name, kind, lastSeen, key, hash } = record(item)
      if (typeof id !== 'string' || !id || !count(lastSeen)) continue
      if (typeof hash === 'string') { old++; continue }
      try { out.push({ id, name: deviceName(name), kind: kind === 'web' ? 'web' : 'phone', lastSeen, key: toBytes(vault.decrypt(Buffer.from(String(key), 'base64')), 32) }) } catch { /* Its key cannot be read here, so it has to pair again. */ }
    }
    return out
  }
  function save(next: Device[]) {
    // Without a safe place for keys nothing is written down, and pairing lasts until Pharos is closed.
    // Whatever is written is the whole list, so a removal that waited is in it too.
    store.save(vault.available() ? next.map(({ key, ...d }) => ({ ...d, key: vault.encrypt(toText(key)).toString('base64') })) : [])
    clearTimeout(retry)
    retry = undefined
  }
  /** Set while a removal is only true until Pharos closes, because the list could not be written. */
  let retry: NodeJS.Timeout | undefined
  function saveLater() {
    clearTimeout(retry)
    retry = setTimeout(() => { try { save(devices) } catch { saveLater() } }, retryMs)
    retry.unref?.()
  }

  function frames(s: Hub) { return Object.fromEntries(PARTS.map(p => [p, JSON.stringify(s[p])])) as Record<Part, string> }
  function push(res: ServerResponse, s: Stream, parts: Partial<Hub>) {
    // A stalled phone can reconnect for a fresh start instead of queuing updates.
    if (res.writableNeedDrain) return void res.destroy()
    if (!res.writableEnded) res.write(seal(s.key, s.n++, 'hear', { now: now(), ...parts }) + '\n')
  }
  const beat = setInterval(() => { for (const [res, s] of streams) push(res, s, {}) }, 20_000)
  beat.unref?.()

  function often(who: string, limit: number) {
    const list = hits.get(who) ?? []
    hits.set(who, list)
    const time = now()
    while (list.length && time - list[0] >= 60_000) list.shift()
    if (list.length >= limit) return true
    list.push(time)
    return false
  }

  function refresh(fresh = false) {
    const time = now()
    if (!fresh && time < codeExpires && time >= codeExpires - lifetime) return
    let next: string
    do { next = String(randomInt(1_000_000)).padStart(6, '0') } while (next === code)
    code = next
    secret = randomBytes(24).toString('base64url')
    codeExpires = time + lifetime
    wrong = 0
    pairing.clear()
  }

  /** What was asked for lately, and what came of it. */
  const asked = new WeakMap<Device, Map<string, Promise<string | null>>>()
  /** The last place of each slider, for each page of a device that moves it. */
  const slid = new WeakMap<Device, Map<string, number>>()
  const opened = new WeakMap<Device, Set<string>>()
  const seenOf = (all: WeakMap<Device, Set<string>>, d: Device) => { let s = all.get(d); if (!s) all.set(d, (s = new Set())); return s }
  const remember = (all: Set<string>, x: string, max: number) => { all.add(x); if (all.size > max) all.delete(all.values().next().value!) }

  const mapOf = <T,>(all: WeakMap<Device, Map<string, T>>, d: Device) => { let m = all.get(d); if (!m) all.set(d, (m = new Map())); return m }
  const put = <T,>(all: Map<string, T>, k: string, v: T, max: number) => { all.delete(k); all.set(k, v); if (all.size > max) all.delete(all.keys().next().value!) }

  type Reply = (status: number, data?: unknown) => void

  /** The website asks over the Wi-Fi too. While websites are switched off here it gets nowhere, whatever code it has. */
  const barred = (site: string | null) => !!site && !near
  function pair(body: Record<string, unknown>, reply: Reply, site: string | null) {
    if (barred(site)) return reply(423)
    refresh()
    const by = body.by
    if (by !== 'code' && by !== 'scan') return reply(400)
    // Every start counts as a wrong try until the device proves the code. A guess that is never finished was still a guess.
    if (by === 'code' && wrong >= 5) return reply(429)
    for (const [k, p] of pairing) if (p.until <= now()) pairing.delete(k)
    if (pairing.size >= 20 || (typeof body.sid === 'string' && pairing.has(body.sid))) return reply(429)
    let got: ReturnType<typeof pairAnswer>
    try { got = pairAnswer(by === 'code' ? code : secret, by, body.sid, body.y) } catch { return reply(400) }
    if (by === 'code') wrong++
    pairing.set(body.sid as string, { keys: got.keys, by, until: now() + 60_000 })
    reply(200, { y: got.y })
  }

  async function paired(body: Record<string, unknown>, reply: Reply, site: string | null) {
    if (barred(site)) return reply(423)
    refresh()
    const p = typeof body.sid === 'string' ? pairing.get(body.sid) : undefined
    // One try for each start.
    if (p) pairing.delete(body.sid as string)
    if (!p || p.until <= now()) return reply(401)
    let hello: Record<string, unknown>
    try { hello = record(unseal(p.keys.up, 0, 'pair', body.d)) } catch { return reply(401) }
    // It worked, so this code is used up.
    refresh(true)
    const device: Device = { id: randomUUID(), name: deviceName(hello.name), kind: site ? 'web' : 'phone', lastSeen: now(), key: p.keys.device }
    if (site && !(await allow?.(device.name, site).catch(() => false))) return reply(403)
    // New credentials only work after a durable save.
    try { save([...devices, device]) } catch { return reply(500) }
    devices.push(device)
    joined?.(device.name)
    reply(200, { d: seal(p.keys.down, 0, 'pair', { id: device.id }) })
  }

  function open(body: Record<string, unknown>, reply: Reply) {
    const device = devices.find(d => d.id === body.id)
    if (!device || !openAsked(device.key, body as { id: string })) return often('strangers', LIMITS.strangers) ? reply(429) : reply(401)
    // An opening that was sent before is somebody repeating what they heard.
    const used = seenOf(opened, device)
    if (used.has(body.e as string)) return often('strangers', LIMITS.strangers) ? reply(429) : reply(409)
    if (often(`open ${device.id}`, LIMITS.open)) return reply(429)
    remember(used, body.e as string, 2000)
    let got: ReturnType<typeof openAnswer>
    try { got = openAnswer(device.key, device.id, body.e) } catch { return reply(400) }
    // Those that were never used go first when there are many.
    const mine = [...sessions].filter(([, s]) => s.device === device).sort(([, a], [, b]) => +a.proved - +b.proved || a.since - b.since)
    for (const [k] of mine.slice(0, Math.max(0, mine.length - 7))) sessions.delete(k)
    sessions.set(got.answer.s, { device, up: got.up, down: got.down, once: new Once(), since: now(), proved: false })
    reply(200, got.answer)
  }

  /** Opens a message of a paired device. Each number counts once, so nothing can be sent again by somebody who listened. */
  function read(body: Record<string, unknown>, about: string, reply: Reply) {
    const s = typeof body.s === 'string' ? sessions.get(body.s) : undefined
    const refuse = (status: number) => { reply(often('strangers', LIMITS.strangers) ? 429 : status); return null }
    if (!s) return refuse(410)
    if (!s.once.fresh(body.n)) return refuse(409)
    let data: Record<string, unknown>
    try { data = record(unseal(s.up, body.n, about, body.d)) } catch { return refuse(400) }
    s.once.take(body.n)
    if (often(`say ${s.device.id}`, LIMITS.say)) { reply(429); return null }
    s.proved = true
    s.device.lastSeen = now()
    return { s, n: body.n, data }
  }

  async function say(body: Record<string, unknown>, reply: Reply) {
    const got = read(body, 'say', reply)
    if (!got) return
    const { s, n, data } = got
    const answer = (a: unknown) => reply(200, { d: seal(s.down, n, 'say', a) })
    // A page that was open since before an update sends the whole list, which would undo what another phone did.
    if (data.do === 'pages') return answer({ ok: false, error: 'This page is older than Pharos on your computer. Load it again to arrange it.' })
    const verb = cleanVerb(data)
    if (!verb) return answer({ ok: false, error: 'Pharos on your computer does not know that. Is it up to date?' })
    if (verb.do === 'press' || verb.do === 'slide') {
      const key = state.deck.boards.flatMap(b => b.keys).find(k => k.id === verb.id)
      if (!key || (verb.do === 'slide') !== (key.kind === 'slider') || key.kind === 'folder') return answer({ ok: false, error: 'That button is not shared with this device any more.' })
    }
    if (verb.do === 'slide') {
      // Messages can overtake each other. A place from before the last one is old news. Pages from before the counter go by the number of the message.
      const counted = typeof data.run === 'string' && count(data.turn)
      const [who, turn] = counted ? [String(data.run).slice(0, 40), data.turn as number] : [String(body.s), n]
      const places = mapOf(slid, s.device), k = `${who} ${verb.id}`
      if (turn <= (places.get(k) ?? -1)) return answer({ ok: true })
      put(places, k, turn, 200)
    }
    // A phone that got no answer may ask again. What was done is not done twice.
    const did = mapOf(asked, s.device)
    const once = typeof data.once === 'string' ? data.once.slice(0, 40) : null
    let job = once === null ? undefined : did.get(once)
    if (!job) {
      job = (async () => (await act(verb, { id: s.device.id, name: s.device.name })) ?? null)().catch(() => 'That did not work.')
      if (once !== null) put(did, once, job, 200)
    }
    const error = await job
    if (error && once !== null && did.get(once) === job) did.delete(once)
    answer(error ? { ok: false, error } : { ok: true })
  }
  function remove(id: string | null) {
    // Stop access immediately even if the disk write fails. Then it is tried again, and the caller hears of it.
    const gone = (d: Device) => id === null || d.id === id
    devices = devices.filter(d => !gone(d))
    for (const [k, s] of sessions) if (gone(s.device)) sessions.delete(k)
    for (const k of hits.keys()) if (id === null || k.endsWith(` ${id}`)) hits.delete(k)
    for (const [res, s] of streams) if (gone(s.device)) res.end()
    try { save(devices) } catch (e) { saveLater(); throw e }
  }

  const phone: Platform['phone'] = {
    async info(fresh = false) {
      if (!url && !near) return null
      refresh(fresh)
      const connected = new Set([...streams.values()].map(s => s.device.id))
      return { url, here: near, code, codeExpires, scan: url && `${url}/#pair=${secret}`, old, safe: vault.available(), unsaved: !!retry, devices: devices.map(({ id, name, kind, lastSeen }) => ({ id, name, kind, lastSeen, here: connected.has(id) })) }
    },
    async revoke(id) { if (typeof id === 'string') remove(id) },
    publish(input) {
      const next = cleanHub(input)
      const now = frames(next)
      const changed = PARTS.filter(p => now[p] !== sent[p])
      state = next
      sent = now
      if (!changed.length) return
      const parts = Object.fromEntries(changed.map(p => [p, next[p]]))
      for (const [res, s] of streams) push(res, s, parts)
    },
  }

  /** `here` is for the website on this very computer: it listens where no other machine can reach, and always asks the person. */
  async function start(port = 4272, here = false) {
    const address = here ? '127.0.0.1' : host ?? lanAddress()
    if (!address || !local(address)) throw new Error('No private IPv4 address available.')
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('Invalid phone port')
    const deadlines = new Map<Socket, NodeJS.Timeout>()
    let origin: URL

    function handle(req: IncomingMessage, res: ServerResponse) {
      res.setHeader('Connection', 'close')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      const reply: Reply = (status, data) => {
        if (res.destroyed || res.writableEnded) return
        const body = data === undefined ? '' : JSON.stringify(data)
        res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) })
        res.end(body)
      }
      const headers = req.headersDistinct
      const from = headers.origin
      const site = from?.length === 1 && sites.includes(from[0]) ? from[0] : null
      if (headers.host?.length !== 1 || headers.host[0] !== origin.host ||
        (from && !site && (from.length !== 1 || from[0] !== origin.origin))) return reply(403)
      if (site) {
        res.setHeader('Access-Control-Allow-Origin', site)
        res.setHeader('Vary', 'Origin')
      }
      const path = req.url ?? ''
      const link = /^\/link\/(pair|paired|open|say|hear)$/.exec(path)?.[1]
      const plain = path === '/' || (path === '/icon.png' && !!icon)
      // The page from before this link existed. Its sign-in is gone, and this makes it say so.
      const before = /^\/api\/(?:pair|press|deck|events)$/.test(path)
      if (site && link && req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'POST')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
        if (headers['access-control-request-private-network']?.[0] === 'true') res.setHeader('Access-Control-Allow-Private-Network', 'true')
        return reply(204)
      }
      // What a paired device sends is counted once it is known who it is.
      if ((plain || before || link === 'pair' || link === 'paired' || !link) && often('strangers', LIMITS.strangers)) return reply(429)
      if (!link && !plain && !before) return reply(404)
      if (before) return reply(401)
      if (req.method !== (link ? 'POST' : 'GET')) return reply(405)
      if (Number(req.headers['content-length']) > maxBytes) return reply(413)
      if (plain && (headers['transfer-encoding'] || Number(req.headers['content-length']))) return reply(400)
      if (link && (headers['content-type']?.length !== 1 || !/^application\/json(?:\s*;|$)/i.test(headers['content-type'][0]))) return reply(415)
      if (req.headers.expect) res.writeContinue()
      const chunks: Buffer[] = []
      let size = 0
      req.on('error', () => res.destroy())
      req.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > maxBytes) return reply(413)
        chunks.push(chunk)
      })
      req.on('end', () => {
        if (res.writableEnded || res.destroyed || req.socket.destroyed || (here ? near : url) !== origin.origin) return
        if (req.rawTrailers.length) return reply(400)
        if (plain) {
          const body = path === '/' ? Buffer.from(page) : icon!
          res.writeHead(200, {
            'Content-Type': path === '/' ? 'text/html; charset=utf-8' : 'image/png', 'Content-Length': body.length,
            'Content-Security-Policy': policy, 'Referrer-Policy': 'no-referrer',
          })
          return res.end(body)
        }
        let body: Record<string, unknown>
        try {
          body = record(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))))
        } catch { return reply(400) }
        const who = site ?? (here ? origin.origin : null)
        if (link === 'pair') return pair(body, reply, who)
        // The person may take a while to answer, and nothing of theirs is kept waiting for it.
        if (link === 'paired') { clearTimeout(deadlines.get(req.socket)); return void paired(body, reply, who) }
        if (link === 'open') return open(body, reply)
        if (link === 'say') return void say(body, reply)
        const got = read(body, 'hear', reply)
        if (!got) return
        // Only a complete, authenticated request can outlive the request deadline.
        clearTimeout(deadlines.get(req.socket))
        req.socket.setKeepAlive(true, 30_000)
        const mine = [...streams].filter(([, s]) => s.device === got.s.device)
        for (const [other] of mine.slice(0, Math.max(0, mine.length - 5))) other.end()
        const stream: Stream = { device: got.s.device, key: streamKey(got.s.down, got.n), n: 0 }
        streams.set(res, stream)
        watching?.(streams.size)
        res.once('close', () => { streams.delete(res); watching?.(streams.size) })
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' })
        push(res, stream, state)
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
    if (here) near = origin.origin
    else url = origin.origin
    refresh(true)
    return {
      port,
      close: () => new Promise<void>(resolve => {
        if (here && near === origin.origin) near = ''
        if (!here && url === origin.origin) url = ''
        server.close(() => resolve())
        server.closeAllConnections()
      }),
    }
  }

  function erase() {
    refresh(true)
    old = 0
    try { remove(null) } finally { phone.publish(null) }
  }
  return { ...phone, start, erase }
}
