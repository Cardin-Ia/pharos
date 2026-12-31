import { openStart, pairStart, seal, streamKey, toBytes, toText, random, unseal, type By } from './crypto'
import { cleanParts, type Hub, type Verb } from './words'

/** What a device keeps after pairing. The key opens this one device's connection and nothing else. */
export interface Paired { url: string; id: string; key: string }
export type Status = 'looking' | 'on' | 'removed'
/** What came of something a device asked for. `asks` means the computer is waiting for a yes there. */
export type Said = { ok: true } | { ok: false; error: string }

/** The number is what the hub answered, or 0 when nothing came back. */
export class NoLink extends Error { constructor(readonly status: number, message: string) { super(message) } }

/** Reads a scanned code or a typed address. */
export function readAddress(text: string): { url: string; secret?: string } | null {
  const t = text.trim()
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `http://${t}`)
    if (u.protocol !== 'http:' || !u.port || !isNear(u.hostname)) return null
    const secret = /^#pair=([\w-]{22,64})$/.exec(u.hash)?.[1]
    return { url: u.origin, ...(secret && { secret }) }
  } catch { return null }
}
const loopback = (host: string) => /^127\.|^localhost$/.test(host)
/** Addresses at home. Nothing else is ever asked, so a code from a stranger cannot lead out of the house. */
export const isNear = (host: string) => /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)\d+(?:\.\d+)*$/.test(host)

/** On an https page a browser wants to hear beforehand that this is for the home network or this computer. Not all of them know the word. */
function near(url: string): RequestInit {
  if (typeof location === 'undefined' || location.protocol !== 'https:' || !('targetAddressSpace' in Request.prototype)) return {}
  const init = { targetAddressSpace: loopback(new URL(url).hostname) ? 'loopback' : 'local' } as RequestInit
  try { new Request(url, init); return init } catch { return {} }
}
const safari = () => /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent) || /iPhone|iPad|iPod/.test(navigator.userAgent)
/** What to say when nothing answered, by what this browser is known to allow. */
export function whyNot(url: string): string {
  const here = loopback(new URL(url).hostname)
  if (location.protocol === 'https:' && safari()) return here ? 'Safari does not let a website talk to an app on the same computer. Chrome, Edge and Firefox do.' : `This browser does not let a website reach your computer. Open ${url} instead.`
  if (location.protocol === 'https:' && !here && !('targetAddressSpace' in Request.prototype)) return `This browser does not let a website reach a computer on your Wi-Fi. Open ${url} instead.`
  return here ? 'The desktop app did not answer. Is it open, and is this switched on in its Settings, under Phone? If the browser asked about apps on this device, it needs a yes.' : 'Your computer did not answer. Is Pharos open there, and are both on the same Wi-Fi?'
}

async function post(url: string, path: string, body: unknown, signal: AbortSignal = AbortSignal.timeout(10_000)): Promise<Response> {
  let r: Response
  try { r = await fetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', credentials: 'omit', redirect: 'error', signal, ...near(url) }) }
  catch { throw new NoLink(0, 'No answer') }
  if (!r.ok) throw new NoLink(r.status, `Answered ${r.status}`)
  return r
}

/** Pairs this device. It is only paired once the computer has proved that it knew the code too. */
export async function pair(url: string, secret: string, by: By, name: string, kind: 'phone' | 'web' | 'mirror'): Promise<Paired> {
  const me = pairStart(secret, by)
  const { y } = await (await post(url, '/link/pair', me.ask)).json() as { y: string }
  const keys = me.finish(y)
  // The person may have to say yes on the computer first.
  const { d } = await (await post(url, '/link/paired', { sid: me.ask.sid, d: seal(keys.up, 0, 'pair', { name, kind }) }, AbortSignal.timeout(120_000))).json() as { d: string }
  const { id } = unseal(keys.down, 0, 'pair', d) as { id: string }
  return { url, id, key: toText(keys.device) }
}

interface Session { s: string; up: Uint8Array; down: Uint8Array; n: number }
export interface Line { say(v: Verb): Promise<Said>; /** Tries again now, instead of waiting for the next time. */ wake(): void; stop(): void }

/** How long asking for the same thing again counts as asking about the one that nobody knows the outcome of. */
const AGAIN = 2 * 60_000
/** What may be asked again by itself. A press or a song that comes later than it was wanted is worse than none. */
const PATIENT = new Set<Verb['do']>(['task', 'note', 'remind', 'page', 'tick'])

/** Stays connected for as long as the page is in sight, and says what changed. */
export function connect(p: Paired, on: { screen?(value: unknown): void; state(parts: Partial<Hub>, ahead: number): void; status(s: Status): void }): Line {
  const key = toBytes(p.key, 32)
  let session: Promise<Session> | null = null
  let stopped = false
  let stream: AbortController | null = null
  let nap: { end(): void } | null = null
  let wait = 1000
  /** This page, and how often it moved a slider. The last place wins, in whatever order the messages arrive. */
  const run = toText(random(9))
  let turn = 0
  /** What the computer did not say the outcome of, and the name it was asked under. Under the same name it is never done twice. */
  const unsure = new Map<string, { once: string; at: number }>()

  const open = () => (session ??= (async () => {
    const me = openStart(p.id, key)
    const r = me.finish(await (await post(p.url, '/link/open', me.ask)).json())
    return { ...r, n: 0 }
  })().catch((e) => { session = null; throw e }))
  /** Sends under the next number. When the computer has started again since, it starts over once. */
  async function send(path: string, about: string, data: object, signal?: AbortSignal): Promise<{ r: Response; s: Session; n: number }> {
    for (let again = false; ; again = true) {
      const s = await open()
      const n = s.n++
      try { return { r: await post(p.url, path, { s: s.s, n, d: seal(s.up, n, about, data) }, signal), s, n } } catch (e) {
        if (!(e instanceof NoLink) || e.status !== 410 || again) throw e
        session = null
      }
    }
  }
  const sleep = (ms: number) => new Promise<void>((yes) => { const t = setTimeout(yes, ms); nap = { end: () => { clearTimeout(t); yes() } } })

  async function listen() {
    while (!stopped) {
      if (typeof document !== 'undefined' && document.hidden) { await sleep(3600e3); continue }
      const stop = stream = new AbortController()
      let watch: ReturnType<typeof setTimeout> | undefined
      /** The hub says something every 20 seconds, if only that it is there. */
      const alive = () => { clearTimeout(watch); watch = setTimeout(() => stop.abort(), 50_000) }
      try {
        alive()
        const { r, s, n } = await send('/link/hear', 'hear', {}, stop.signal)
        const k = streamKey(s.down, n)
        const read = r.body!.pipeThrough(new TextDecoderStream()).getReader()
        let text = ''
        for (let i = 0; ;) {
          const { done, value } = await read.read()
          if (done || stopped) break
          text += value
          for (let end; (end = text.indexOf('\n')) >= 0; i++) {
            const { now, ...parts } = unseal(k, i, 'hear', text.slice(0, end)) as { now: number }
            text = text.slice(end + 1)
            if (i === 0) { wait = 1000; on.status('on') }
            alive()
            if (on.screen) {
              if ('screen' in parts) {
                if (parts.screen === 'removed') {
                  stopped = true
                  clearTimeout(watch)
                  on.status('removed')
                  return
                }
                on.screen(parts.screen)
              }
              continue
            }
            on.state(cleanParts(parts), typeof now === 'number' ? now - Date.now() : 0)
          }
        }
      } catch (e) {
        if (e instanceof NoLink && e.status === 401) { stopped = true; clearTimeout(watch); on.status('removed'); return }
      }
      clearTimeout(watch)
      stop.abort()
      if (stopped) return
      session = null
      on.status('looking')
      await sleep(wait)
      wait = Math.min(wait * 2, 15_000)
    }
  }
  const offline = () => { if (on.screen) stream?.abort() }
  const wake = () => { wait = 1000; nap?.end() }
  let bed: ReturnType<typeof setTimeout> | undefined
  const seen = () => { clearTimeout(bed); if (document.hidden) bed = setTimeout(() => stream?.abort(), 60_000); else wake() }
  if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', seen); addEventListener('online', wake); addEventListener('offline', offline) }
  void listen()

  return {
    wake,
    stop: () => { stopped = true; stream?.abort(); nap?.end(); clearTimeout(bed); if (typeof document !== 'undefined') { document.removeEventListener('visibilitychange', seen); removeEventListener('online', wake); removeEventListener('offline', offline) } },
    async say(v) {
      const place = v.do === 'slide' ? { run, turn: ++turn } : {}
      const what = JSON.stringify(v)
      const old = v.do === 'slide' ? undefined : unsure.get(what)
      const once = old && Date.now() - old.at < AGAIN ? old.once : toText(random(12))
      unsure.delete(what)
      const open = () => { if (v.do !== 'slide') unsure.set(what, { once, at: Date.now() }) }
      try {
        // The same thing arriving twice, after a hiccup, happens once.
        for (let left = PATIENT.has(v.do) ? 2 : 0; ; left--) {
          const { r, s, n } = await send('/link/say', 'say', { ...v, ...place, once })
          const a = unseal(s.down, n, 'say', ((await r.json()) as { d: string }).d) as { ok?: unknown; error?: unknown; unsure?: unknown }
          if (a.ok === true) return { ok: true }
          if (a.unsure === true && left > 0 && !stopped) continue
          if (a.unsure === true) open()
          return { ok: false, error: typeof a.error === 'string' ? a.error.slice(0, 200) : 'That did not work.' }
        }
      } catch (e) {
        // Without an answer, or with half of one, it may have been done all the same.
        if (!(e instanceof NoLink) || e.status === 0 || old) open()
        if (e instanceof NoLink && e.status === 423) return { ok: false, error: 'This is switched off on your computer, in Settings, under Phone.' }
        if (e instanceof NoLink && e.status === 429) return { ok: false, error: 'That was a lot at once. Wait a moment.' }
        if (e instanceof NoLink && e.status === 401) { on.status('removed'); return { ok: false, error: 'This device was removed.' } }
        return { ok: false, error: 'Your computer did not answer.' }
      }
    },
  }
}
