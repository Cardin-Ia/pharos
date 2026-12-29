import { Trouble, type Answer, type Ask } from './types'

/** What is kept for each key: the key, and the only hosts it may go to. */
export interface KeptKey { v: string; hosts: string[] }
export const keyName = (link: string, key: string) => `link.${link}.${key}` as const
export const KEY_NAME = /^link\.[\w-]{1,40}\.[a-zA-Z]\w{0,30}$/
export const packKey = (v: string, hosts: string[]) => JSON.stringify({ v, hosts } satisfies KeptKey)
export function openKey(text: string | null | undefined): KeptKey | null {
  try { const k = JSON.parse(text ?? '') as KeptKey; return typeof k?.v === 'string' && Array.isArray(k.hosts) && k.hosts.every((h) => typeof h === 'string') ? k : null } catch { return null }
}

/** This computer or something on the same network, where https is seldom to be had. */
export const isNear = (host: string) => /^(localhost|127(\.\d+){3}|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2}|\[::1\]|[\w-]+\.local)$/.test(host)
const HOLE = /\{\{([a-zA-Z]\w{0,30})\}\}/g

export interface Ready { url: string; method: 'GET' | 'POST' | 'PUT'; headers: Record<string, string>; body?: string; /** A key is in the headers or the body, so it must not follow a redirect to somewhere else. */ strict: boolean; /** The keys in it, so they can be taken out of what comes back. */ used?: string[] }
/** What is tried before it is kept has its keys under a name of its own, so a wrong one never takes the place of one that works. */
export const trial = (link: string) => `${link}-try`
/** Requests that change something somewhere else. None are open to connections, whoever asks. */
export const mayAsk = (ask: Ask) => { if ((ask?.method && ask.method !== 'GET') || Object.keys(ask?.headers ?? {}).some((k) => /^x-(?:http-method(?:-override)?|method-override)$/i.test(k))) throw new Trouble('Connections only read. A request that changes something has to be a saved button.') }
/**
 * Puts the keys in, right before a request goes out. A key only ever goes to the hosts it was saved for, over https unless
 * that host is on this network. Both the page and the desktop app go through here.
 */
export function ready(ask: Ask, link: string, get: (name: string) => string | null | undefined): Ready {
  const used: KeptKey[] = []
  const hide: string[] = []
  const key = (name: string) => {
    const k = openKey(get(keyName(link, name))) ?? (link.endsWith('-try') ? openKey(get(keyName(link.slice(0, -4), name))) : null)
    if (!k) throw new Trouble('The key for this is not on this device. Open the connection and fill it in again.')
    used.push(k)
    if (name === 'signin' || k.v.length > 5) hide.push(k.v)
    return k.v
  }
  const fill = (text: string, how: (v: string) => string) => text.replace(HOLE, (_, n: string) => how(key(n)))
  if (typeof ask?.url !== 'string' || ask.url.length > 4000) throw new Trouble('That is not a web address.')
  // An address that is a key as a whole, like the private link of a calendar, goes in as it is.
  const whole = /^\{\{[a-zA-Z]\w{0,30}\}\}$/.test(ask.url)
  let u: URL
  const text = fill(ask.url, whole ? (v) => v.replace(/^webcal:/i, 'https:') : encodeURIComponent)
  try { u = new URL(text) } catch { throw new Trouble('That is not a web address.') }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Trouble('Only plain http and https addresses work here.')
  if (whole) hide.push(u.href)
  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(ask.headers ?? {})) {
    if (!/^[\w-]{1,80}$/.test(k) || typeof v !== 'string') throw new Trouble(`"${k.slice(0, 40)}" cannot be the name of a header.`)
    headers[k] = fill(v, (x) => x.replace(/[\r\n]+/g, ''))
  }
  const json = /json/i.test(Object.entries(headers).find(([k]) => /^content-type$/i.test(k))?.[1] ?? '')
  const method = ask.method === 'POST' ? 'POST' : 'GET'
  const body = method === 'POST' && ask.body !== undefined ? fill(ask.body, json ? (v) => JSON.stringify(v).slice(1, -1) : encodeURIComponent) : undefined
  for (const k of used) {
    if (!k.hosts.includes(u.host)) throw new Trouble('The address changed since this key was saved. Type the key again to use it there.')
    if (u.protocol !== 'https:' && !isNear(u.hostname)) throw new Trouble('A key is only sent over https.')
  }
  return { url: u.href, method, headers, body, strict: used.length > (whole ? 1 : 0), used: hide }
}

const MOST = 8_000_000
const KEEP = ['retry-after', 'link', 'content-type', 'x-ratelimit-reset', 'x-poll-interval', 'last-modified']
/** Sends it and reads the answer, but never more than a page could sensibly use. */
export async function send(r: Ready, fetcher: typeof fetch): Promise<Answer> {
  const a = await fetcher(r.url, { method: r.method, headers: r.headers, body: r.body, credentials: 'omit', redirect: r.strict ? 'error' : 'follow', signal: AbortSignal.timeout(20_000) })
  const headers = Object.fromEntries(KEEP.flatMap((k) => { const v = a.headers.get(k); return v ? [[k, v]] : [] }))
  const hide = new Set((r.used ?? []).flatMap((k) => [k, encodeURIComponent(k)]))
  const clean = (text: string) => {
    for (const k of hide) text = text.replaceAll(k, '(key)')
    return text
  }
  for (const name in headers) headers[name] = clean(headers[name])
  if (!a.body) return { status: a.status, text: '', headers }
  const parts: Uint8Array[] = []
  let size = 0
  const reader = a.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > MOST) { void reader.cancel(); throw new Trouble('The answer is too big to use.') }
    parts.push(value)
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const p of parts) { all.set(p, at); at += p.length }
  // Old feeds are not always in UTF-8, and say so in the header or the first line.
  const said = /charset=["']?([\w-]+)/i.exec(headers['content-type'] ?? '')?.[1] ?? /^<\?xml[^>]*encoding=["']([\w-]+)/i.exec(new TextDecoder('latin1').decode(all.subarray(0, 200)))?.[1]
  let read = new TextDecoder()
  try { if (said) read = new TextDecoder(said) } catch { /* an unknown name, so UTF-8 it is */ }
  // Some services repeat the request in their answer. What is shown, kept or told to other windows never has the key in it.
  const text = clean(read.decode(all))
  return { status: a.status, text, headers }
}

/** How long the other side asked to be left alone. */
export function waitOf(a: Answer, now: number): number {
  const v = a.headers['retry-after']
  const ms = v ? (/^\d+$/.test(v) ? +v * 1000 : new Date(v).getTime() - now) : a.headers['x-ratelimit-reset'] ? +a.headers['x-ratelimit-reset']! * 1000 - now : 0
  return Number.isFinite(ms) && ms > 0 ? Math.min(ms, 6 * 3600e3) : 0
}
/** Turns a refusal into words. */
export function refuse(name: string, a: Answer, now: number): Trouble {
  if (a.status === 401) return new Trouble(`${name} did not accept the key. It may have expired or been typed wrong.`)
  if (a.status === 403) return new Trouble(`${name} said no. The key may lack a permission, or this is not open to you.`)
  if (a.status === 404) return new Trouble(`${name} has nothing at that address. Check what you typed.`)
  if (a.status === 429) return new Trouble(`${name} asks for a pause. Pharos tries again later.`, waitOf(a, now) || 10 * 60e3)
  if (a.status >= 500) return new Trouble(`${name} has a problem of its own right now (${a.status}).`, waitOf(a, now))
  return new Trouble(`${name} answered ${a.status}.`)
}
