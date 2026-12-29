import type { Action, Deck, Step } from './types'

/** Stands in for a header value that is kept in the key store instead of in the deck. The id is random, and never leaves this device. */
const SAVED = /^\{\{saved(?::([\w-]+))?\}\}$/
const GONE = '{{saved}}'

/** Words that make a name private. They are compared word by word, so `author` and `max_tokens` are left alone. */
const WORDS = new Set(['auth', 'authorization', 'authentication', 'bearer', 'jwt', 'token', 'secret', 'password', 'passwd', 'passphrase', 'passcode', 'pwd', 'pass', 'pin', 'cookie', 'cookies', 'credential', 'credentials', 'signature', 'sig', 'apikey', 'sessionid'])
/** The same, for names written as one word. */
const RUN = /(token|secret|password|passwd|passphrase|passcode|apikey|accesskey|privatekey|secretkey|sessionid|sessionkey)$/
const isPrivateName = (name: string) => {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  return words.some((w) => WORDS.has(w) || RUN.test(w)) || words.at(-1) === 'key' || /session (id|key)$/.test(words.join(' '))
}
/** More names that carry a key in the address of a request. On an ordinary page, `k` or `code` is just part of a search. */
const PARAM = /^(k|code|pw|hash|hmac|access|appid|app_id|client_id|sid)$/i
/** Headers that say what is being sent and never who is sending it. Every other header is treated as private. */
const OPEN = /^(accept|accept-(charset|encoding|language)|cache-control|content-(encoding|language|type)|date|dnt|expect|if-(match|none-match|modified-since)|origin|pragma|prefer|range|referer|user-agent|x-requested-with|title|x-title|priority|x-priority|tags|x-tags|markdown)$/i
/** Something in quotes, with any quotes inside it, also when the quotes themselves are escaped. */
const Q = String.raw`"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\\"(?:(?!\\").)*\\"`
const NAME = String.raw`(?:api[-_]?key|access[-_]?key|private[-_]?key|token|secret|passw(?:or)?d|pwd|passphrase|passcode|signature|sig|authorization|cookie)`
const FLAG = String.raw`(?<=(?:^|\s)--?(?:[\w-]*-)?(?:password|passwd|pass|token|secret|api-?key|key|auth)(?:\s+|=))`
/** Shapes that well-known services use for keys, plus `token=...` style pairs. */
const SHAPES = [
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, /\bsk-[A-Za-z0-9_-]{16,}\b/g, /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g, /\bAIza[0-9A-Za-z_-]{30,}\b/g, /\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g,
  /(?<=\b(?:bearer|basic)\s+)(?!REMOVED)[A-Za-z0-9._~+/=-]{8,}/gi,
  // name="two words", then name: to the end of the line, then name=word
  new RegExp(String.raw`(?<=${NAME}\\?["']?\s*[=:]\s*)(?:${Q})`, 'gi'),
  new RegExp(String.raw`(?<=${NAME}\s*:\s+)(?!\{\{|(?:bearer |basic )?REMOVED|\\?["'{[])[^\n",;}]+`, 'gi'),
  new RegExp(String.raw`(?<=${NAME}\\?["']?\s*[=:]\s*)(?!\{\{|(?:bearer |basic )?REMOVED|\\?["'{[])[^\s"'&,;}]+`, 'gi'),
  new RegExp(`${FLAG}(?:${Q})`, 'gi'),
  new RegExp(String.raw`${FLAG}(?!REMOVED)[^\s"'-][^\s"']{2,}`, 'gi'),
  /(?<=\s-(?:u|-user)\s+["']?[^\s:"']+:)[^\s"']+/g,
  /(?<=:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/g,
]
/** Long runs that mix cases and digits are nearly always a key. Words, dates and plain numbers are not. */
const RANDOM = /[A-Za-z0-9_-]{20,}/g
/** ProjectReportDecember2026 falls apart into a few long words. A key falls apart into many short scraps. */
const wordy = (s: string) => s.length / (s.match(/[A-Z]?[a-z]+|[A-Z]+|\d+/g)?.length ?? 1) >= 5
const random = (s: string) => /^[0-9a-f]{32,}$/i.test(s) || (!wordy(s) && ((/[0-9]/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s)) || (s.length >= 24 && /[0-9]/.test(s) && /[a-z]/i.test(s) && !/[-_]/.test(s))))

export interface HeaderLine { name: string; value: string }
export const readHeaders = (text = ''): HeaderLine[] =>
  text.split('\n').flatMap((l) => { const i = l.indexOf(':'); return i > 0 ? [{ name: l.slice(0, i).trim(), value: l.slice(i + 1).trim() }] : [] })
const writeHeaders = (h: HeaderLine[]) => h.map((x) => `${x.name}: ${x.value}`).join('\n')

/** Better one harmless header too many in the key store than one key in a file. */
export const isSecretHeader = (h: HeaderLine) => !SAVED.test(h.value) && h.value !== '' && (!OPEN.test(h.name) || blankUrl(h.value).found > 0)
/** Everything a button can do, both halves of a switch. */
export const stepsOf = (a: Pick<Action, 'steps' | 'off'>): Step[] => (a.off ? [...a.steps, ...a.off] : a.steps)
/** Names in the key store that this action's headers point at. */
export const savedKeys = (a: Pick<Action, 'steps' | 'off'>): string[] =>
  stepsOf(a).flatMap((s) => (s.type === 'request' ? readHeaders(s.headers).flatMap((h) => { const m = SAVED.exec(h.value); return m?.[1] ? [`deck.${m[1]}`] : [] }) : []))
/** Headers without anything private in them, for files that leave this device or arrive from another one. */
export function stripHeaders(headers: string): { text: string; removed: number } {
  let removed = 0
  const text = writeHeaders(readHeaders(headers).map((h) => (SAVED.test(h.value) ? { ...h, value: GONE } : isSecretHeader(h) ? (removed++, { ...h, value: GONE }) : h)))
  return { text, removed }
}

function blank(text: string, strict = true): { text: string; found: number } {
  let found = 0
  let out = text
  // Quotes stay, so what is left can still be read as what it was.
  const gone = (m: string) => { found++; const q = /^\\?["']/.exec(m)?.[0] ?? ''; return `${q}REMOVED${q}` }
  for (const re of SHAPES) out = out.replace(re, gone)
  if (strict) out = out.replace(RANDOM, (s) => (random(s) ? gone(s) : s))
  return { text: out, found }
}

/** Any setting as it may stand in a file: addresses and texts lose what looks like a key. */
export const blankText = (text: string) => (/^https?:/i.test(text) ? blankUrl(text) : blank(text))

/** What a request sends. JSON and form fields are gone through by name, so the result is still JSON or a form. */
function blankBody(text: string): { text: string; found: number } {
  let j: unknown
  try { j = JSON.parse(text) } catch { j = undefined }
  if (j && typeof j === 'object') {
    let found = 0
    const walk = (v: unknown, hot: boolean): unknown => {
      if (typeof v === 'string' || typeof v === 'number') {
        if (v === '') return v
        if (hot) { found++; return 'REMOVED' }
        if (typeof v === 'number') return v
        const b = /^https?:/i.test(v) ? blankUrl(v) : blankBody(v)
        found += b.found
        return b.text
      }
      if (Array.isArray(v)) return v.map((x) => walk(x, hot))
      if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, hot || isPrivateName(k))]))
      return v
    }
    const out = walk(j, false)
    return { text: found ? JSON.stringify(out, null, text.includes('\n') ? 2 : undefined) : text, found }
  }
  if (/^[^\s=&]+=[^\s&]*(&[^\s=&]+=[^\s&]*)*$/.test(text)) {
    let found = 0
    const read = (x: string) => { try { return decodeURIComponent(x.replace(/\+/g, ' ')) } catch { return x } }
    const out = text.split('&').map((p) => {
      const i = p.indexOf('=')
      const v = read(p.slice(i + 1))
      if (!v || !(isPrivateName(read(p.slice(0, i))) || blank(v).found)) return p
      found++
      return `${p.slice(0, i)}=REMOVED`
    }).join('&')
    return { text: out, found }
  }
  return blank(text)
}

/**
 * Addresses often carry a key after the question mark, in a hook's path, or before the @. A page that opens in the
 * browser is let off more lightly: the long id of a shared document is an address, not a key.
 */
function blankUrl(text: string, strict = true): { text: string; found: number } {
  let u: URL
  try { u = new URL(text) } catch { return blank(text) }
  let found = 0
  const secret = (s: string) => blank(s, strict).found > 0
  if (u.password) { u.password = 'REMOVED'; found++ }
  if (u.username && secret(u.username)) { u.username = 'REMOVED'; found++ }
  for (const [k, v] of [...u.searchParams]) if (v && (isPrivateName(k) || (strict && PARAM.test(k)) || secret(v))) { u.searchParams.set(k, 'REMOVED'); found++ }
  const path = u.pathname.split('/').map((p) => (p && secret(p) ? (found++, 'REMOVED') : p)).join('/')
  if (path !== u.pathname) u.pathname = path
  if (u.hash && secret(u.hash)) { u.hash = ''; found++ }
  return { text: found ? u.href : text, found }
}

/** Takes key-like header values out of an action so they can be stored safely. */
export function splitSecrets(a: Action, id: () => string): { action: Action; secrets: Record<string, string> } {
  const secrets: Record<string, string> = {}
  const clean = (s: Step): Step => {
    if (s.type !== 'request' || !s.headers) return s
    return { ...s, headers: writeHeaders(readHeaders(s.headers).map((h) => {
      if (!isSecretHeader(h)) return h
      const k = id()
      secrets[`deck.${k}`] = h.value
      return { ...h, value: `{{saved:${k}}}` }
    })) }
  }
  return { action: { ...a, steps: a.steps.map(clean), ...(a.off && { off: a.off.map(clean) }) }, secrets }
}

/** Puts stored values back, just before a request goes out. Says which one is missing rather than sending a broken request. */
export function fillHeaders(text: string | undefined, get: (name: string) => string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {}
  for (const h of readHeaders(text)) {
    const m = SAVED.exec(h.value)
    const v = m ? m[1] && get(`deck.${m[1]}`) : h.value
    if (!v) { if (m) throw new Error(`The value for ${h.name} is not on this device. Edit the button and type it again.`); continue }
    out[h.name] = v
  }
  return out
}

/** A copy of the deck that is safe to put in a file, and how many values had to be blanked. */
export function deckForExport(d: Deck): { deck: Deck; removed: number } {
  let removed = 0
  const wipe = (v: string | undefined, how: (v: string) => { text: string; found: number } = (x) => blank(x)) => {
    if (!v) return v
    const b = how(v)
    removed += b.found
    return b.text
  }
  const heads = (v: string | undefined) => { if (!v) return v; const h = stripHeaders(v); removed += h.removed; return h.text }
  const step = (s: Step): Step => {
    switch (s.type) {
      case 'request': return { ...s, url: wipe(s.url, (x) => blankUrl(x))!, body: wipe(s.body, blankBody), headers: heads(s.headers) }
      case 'url': return { ...s, url: wipe(s.url, (x) => blankUrl(x, false))! }
      case 'command': return { ...s, command: wipe(s.command)! }
      case 'script': case 'app': return { ...s, args: wipe(s.args) }
      case 'copy': return { ...s, text: wipe(s.text)! }
      case 'notify': return { ...s, title: wipe(s.title)!, body: wipe(s.body) }
      default: return s
    }
  }
  const boards = Object.fromEntries(Object.entries(d.boards).map(([k, b]) => [k, { ...b, slots: b.slots.map((s) => (s.kind === 'action' ? { ...s, action: { ...s.action, steps: s.action.steps.map(step), ...(s.action.off && { off: s.action.off.map(step) }) } } : s)) }]))
  return { deck: { pages: d.pages, boards }, removed }
}

const PLAIN = /^(channel_id|playlist_id|user|format|type|output|page|limit|per_page|lang|hl|gl|ceid|q|query|search|category|cat|tag|sort|feed|rss|units|lat|lon|latitude|longitude|symbol|topic|section|v|list|index|start|t)$/i
/** An address that may open something for whoever has it, like the private feed of a podcast. Better one too many than one too few. */
export function looksPrivate(address: string): boolean {
  let u: URL
  try { u = new URL(address) } catch { return false }
  if (u.username || u.password) return true
  if ([...u.searchParams].some(([k, v]) => v.length > 5 && !PLAIN.test(k))) return true
  // These give every public thing a long name. What makes one of them private is behind the question mark.
  if (/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be|spotify\.com|soundcloud\.com|vimeo\.com|twitch\.tv)$/.test(u.hostname)) return false
  // A name or a title is made of words and numbers. A key is one long run, or pieces that are neither.
  return u.pathname.split('/').some((s) => {
    const parts = s.replace(/\.\w{2,5}$/, '').split(/[-_.]/)
    return s.length > 15 && (parts.some((w) => w.length > 24) || parts.filter((w) => /^([A-Z]?[a-z]+|[A-Z]+|\d{1,8})$/.test(w)).length < parts.length / 2)
  })
}
