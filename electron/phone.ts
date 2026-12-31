import { randomBytes, randomInt, randomUUID, createHash } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { isIPv4, type AddressInfo, type Socket } from 'node:net'
import { networkInterfaces } from 'node:os'
import { Once, openAnswer, openAsked, pairAnswer, seal, streamKey, toBytes, toText, unseal, type By } from '../src/link/crypto'
import { cleanHub, cleanVerb, PARTS, type Hub, type Part, type Verb } from '../src/link/words'
import type { Platform } from '../src/platform/types'

import { project } from '../src/mirror/project'

type Kind = 'phone' | 'web' | 'mirror'
interface Device { id: string; name: string; /** Whether it is the website or a page this computer gave to a phone. Not known for one saved before that was written down. */ kind?: Kind; lastSeen: number; key: Uint8Array }
/** What is written down. The key only ever encrypted, by the computer's own key store. */
export interface SavedDevice { id: string; name: string; kind?: Kind; lastSeen: number; key: string }
interface Options {
  mirror?: (path: string) => { body: Buffer; type: string } | undefined
  page: string
  /** What a device asked for, already checked. Resolves once it is done, with what went wrong if something did. */
  act(verb: Verb, device: { id: string; name: string }, /** The same for the same thing asked again. */ once?: string): void | Promise<string | null | void>
  store: { load(): unknown; save(devices: SavedDevice[]): void }
  vault: { available(): boolean; encrypt(text: string): Buffer; decrypt(data: Buffer): string }
  /** Asks the person here before a website, or a program on this computer, is let in. */
  allow?(name: string, origin: string): Promise<boolean>
  /** Tells the person here that something was paired. */
  joined?(name: string): void
  /** Devices that lost their access just now, because they were removed or their kind was switched off. What they started has to end. */
  gone?(ids: string[]): void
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

/** Said when the main window did not answer in time. Nobody can know then whether it still will be done. */
export const UNSURE = 'Pharos on your computer did not answer in time, so it may be that it did not arrive. Try again.'
export interface Errand { n: number; until: number; verb: Verb; /** Who asked, and the number of a press. The window hands them back. */ by?: string; press?: number }
/**
 * Passes on what devices ask for and waits until the main window says it is done. A window that is still loading hears
 * nothing, so silence means that it is not certain. Then the errand is kept under its key: asked for again, it goes out under
 * the same number, and the window does not do that one twice. Shorter than a request may take, so that the phone hears of it.
 */
export function createErrands(send: (x: Errand) => void, patience = 4000) {
  interface Open { n: number; key?: string; result?: string | null; tell?: (error: string | null) => void }
  const all = new Map<number, Open>()
  const byKey = new Map<string, Open>()
  let last = 0
  const forget = (o: Open) => { all.delete(o.n); if (o.key !== undefined && byKey.get(o.key) === o) byKey.delete(o.key) }
  return {
    ask: (verb: Verb, key?: string, more: Pick<Errand, 'by' | 'press'> = {}) => new Promise<string | null>((yes) => {
      const old = key === undefined ? undefined : byKey.get(key)
      // The answer came after all, when nobody was waiting for it any more. If it said that nothing was done, it may be tried now.
      if (old && old.result !== undefined) { forget(old); if (old.result === null) return yes(null) }
      const o: Open = old && old.result === undefined ? old : { n: ++last, key }
      all.set(o.n, o)
      if (key !== undefined) byKey.set(key, o)
      if (all.size > 500) forget(all.values().next().value!)
      const stop = setTimeout(() => { o.tell = undefined; if (key === undefined) forget(o); yes(UNSURE) }, patience)
      o.tell = (error) => { clearTimeout(stop); forget(o); yes(error) }
      // After that moment the window does not begin with it any more. It gets a little less time than is waited here, to save it.
      send({ n: o.n, until: Date.now() + patience * 0.9, verb, ...more })
    }),
    done(n: unknown, error: unknown) {
      const o = all.get(n as number)
      const result = typeof error === 'string' ? error.slice(0, 200) : null
      if (o?.tell) o.tell(result)
      else if (o) o.result = result
    },
  }
}

/** One registry survives disabling or changing ports. Nothing listens until main calls start. */
export function createPhone({ mirror, page, act, store, vault, allow, joined, gone, watching, sites = [], icon, host, now = Date.now, timeoutMs = 5000, retryMs = 5000 }: Options) {
  let screen: { screen: unknown } = { screen: null }
  const policy = mirror ? "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" : pagePolicy(page)
  let old = 0
  const retained = new Map<string, SavedDevice>()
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
      if (!!mirror !== (kind === 'mirror')) continue
      if (typeof key === "string") retained.set(id, item as SavedDevice)
      try { out.push({ id, name: deviceName(name), kind: mirror ? 'mirror' : kind === 'web' || kind === 'phone' ? kind : undefined, lastSeen, key: toBytes(vault.decrypt(Buffer.from(String(key), 'base64')), 32) }) } catch { /* Keep the encrypted record for a later startup. */ }
    }
    return out
  }
  function save(next: Device[]) {
    // Without a safe place for keys nothing is written down, and pairing lasts until Pharos is closed.
    // Whatever is written is the whole list, so a removal that waited is in it too.
    const records = new Map(retained)
    if (vault.available()) {
      for (const { key, ...d } of next) {
        const sealed = retained.get(d.id)?.key ?? vault.encrypt(toText(key)).toString('base64')
        records.set(d.id, { ...d, key: sealed })
      }
    }
    store.save([...records.values()])
    for (const [id, record] of records) retained.set(id, record)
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
  function push(res: ServerResponse, s: Stream, parts: Partial<Hub> | typeof screen) {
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

  /**
   * The website asks over the Wi-Fi too. While websites are switched off here it gets nowhere, whatever code or key it has
   * and whichever address it uses. The same goes for phone pages while only the website is let in.
   */
  const barred = (kind?: Kind) => (kind === 'web' ? !near : !url)
  /** Ends all that devices have open right now, and tells what they started. */
  function cut(which: (d: Device) => boolean) {
    for (const [k, s] of sessions) if (which(s.device)) sessions.delete(k)
    for (const [res, s] of streams) if (which(s.device)) res.end()
    const ids = devices.filter(which).map((d) => d.id)
    if (ids.length) gone?.(ids)
  }
  function pair(body: Record<string, unknown>, reply: Reply, site: string | null) {
    if (barred(site ? 'web' : 'phone')) return reply(423)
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
    if (barred(site ? 'web' : 'phone')) return reply(423)
    refresh()
    const p = typeof body.sid === 'string' ? pairing.get(body.sid) : undefined
    // One try for each start.
    if (p) pairing.delete(body.sid as string)
    if (!p || p.until <= now()) return reply(401)
    let hello: Record<string, unknown>
    try { hello = record(unseal(p.keys.up, 0, 'pair', body.d)) } catch { return reply(401) }
    // It worked, so this code is used up.
    refresh(true)
    const device: Device = { id: randomUUID(), name: deviceName(hello.name), kind: mirror ? 'mirror' : site ? 'web' : 'phone', lastSeen: now(), key: p.keys.device }
    if (site && !(await allow?.(device.name, site).catch(() => false))) return reply(403)
    // It may have been switched off while the question was open.
    if (barred(device.kind)) return reply(423)
    // New credentials only work after a durable save.
    try { save([...devices, device]) } catch { return reply(500) }
    devices.push(device)
    joined?.(device.name)
    reply(200, { d: seal(p.keys.down, 0, 'pair', { id: device.id }) })
  }

  function open(body: Record<string, unknown>, reply: Reply, site: string | null) {
    const device = devices.find(d => d.id === body.id)
    // A temporarily locked key is not a revocation. Let the client retry.
    if (!device && typeof body.id === 'string' && retained.has(body.id)) return reply(423)
    if (!device || !openAsked(device.key, body as { id: string })) return often('strangers', LIMITS.strangers) ? reply(429) : reply(401)
    // An opening that was sent before is somebody repeating what they heard.
    const used = seenOf(opened, device)
    if (used.has(body.e as string)) return often('strangers', LIMITS.strangers) ? reply(429) : reply(409)
    if (often(`open ${device.id}`, LIMITS.open)) return reply(429)
    device.kind ??= site ? 'web' : 'phone'
    // It stays paired. When its kind is switched on again it is back by itself.
    if (barred(device.kind) || (site && !near)) return reply(423)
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
      job = (async () => (await act(verb, { id: s.device.id, name: s.device.name }, once ?? undefined)) ?? null)().catch(() => 'That did not work.')
      if (once !== null) put(did, once, job, 200)
    }
    const error = await job
    if (error && once !== null && did.get(once) === job) did.delete(once)
    // Not certain is not the same as failed. The page asks again under the same name and hears what really came of it.
    answer(error ? { ok: false, error, ...(error === UNSURE && { unsure: true }) } : { ok: true })
  }
  function remove(id: string | null) {
    // Stop access immediately even if the disk write fails. Then it is tried again, and the caller hears of it.
    const left = (d: Device) => id === null || d.id === id
    if (mirror) for (const [res, stream] of streams) {
      if (left(stream.device)) push(res, stream, { screen: 'removed' })
    }
    cut(left)
    if (id === null) retained.clear()
    else retained.delete(id)
    devices = devices.filter(d => !left(d))
    for (const k of hits.keys()) if (id === null || k.endsWith(` ${id}`)) hits.delete(k)
    try { save(devices) } catch (e) { saveLater(); throw e }
  }

  const phone: Platform['phone'] = {
    async info(fresh = false) {
      if (!url && !near) return null
      refresh(fresh)
      const connected = new Set([...streams.values()].map(s => s.device.id))
      return { url, here: near, code, codeExpires, scan: url && `${url}/#pair=${secret}`, old, safe: vault.available(), unsaved: !!retry, devices: devices.map(({ id, name, kind = 'phone', lastSeen }) => ({ id, name, kind, lastSeen, here: connected.has(id) })) }
    },
    async revoke(id) { if (typeof id === 'string') remove(id) },
    publish(input) {
      if (mirror) {
        screen = { screen: project(input) }
        for (const [res, s] of streams) push(res, s, screen)
        return
      }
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
      if (mirror && link === 'say') return reply(403)
      if (mirror && req.method === 'GET' && !link) {
        if (often('files', 900)) return reply(429)
        const file = mirror(path)
        if (!file) return reply(404)
        res.writeHead(200, { 'Content-Type': file.type, 'Content-Security-Policy': policy, 'Referrer-Policy': 'no-referrer' })
        return res.end(file.body)
      }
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
        if (link === 'open') return open(body, reply, who)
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
        push(res, stream, mirror ? screen : state)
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
        if (mirror) {
          for (const res of streams.keys()) res.end()
          screen = { screen: null }
        }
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
  /** The person switched this kind off, after its listener was closed. Moving to another network is not that, and what runs may go on then. */
  const off = (kind: Kind) => cut(d => (d.kind ?? 'phone') === kind)
  return { ...phone, start, off, erase }
}
