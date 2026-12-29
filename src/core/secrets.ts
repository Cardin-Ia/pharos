import type { Action, Deck, Step } from './types'

/** Stands in for a header value that is kept in the key store instead of in the deck. The id is random, and never leaves this device. */
const SAVED = /^\{\{saved(?::([\w-]+))?\}\}$/
const GONE = '{{saved}}'

const NAMES = /auth|token|secret|passw|cookie|credential|session|signature|api[-_]?key|(^|[-_])(key|sig|pwd|pass)$/i
/** More names that carry a key in the address of a request. On an ordinary page, `k` or `code` is just part of a search. */
const PARAM = /^(k|code|pin|pw|hash|hmac|access|appid|app_id|client_id|sid|jwt)$/i
/** Headers that say what is being sent and never who is sending it. Every other header is treated as private. */
const OPEN = /^(accept|accept-(charset|encoding|language)|cache-control|content-(encoding|language|type)|date|dnt|expect|if-(match|none-match|modified-since)|origin|pragma|prefer|range|referer|user-agent|x-requested-with|title|x-title|priority|x-priority|tags|x-tags|markdown)$/i
const Q = `"[^"\\n]*"|'[^'\\n]*'`
/** Shapes that well-known services use for keys, plus `token=...` style pairs. */
const SHAPES = [
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, /\bsk-[A-Za-z0-9_-]{16,}\b/g, /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g, /\bAIza[0-9A-Za-z_-]{30,}\b/g, /\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g,
  /(?<=\b(?:bearer|basic)\s+)[A-Za-z0-9._~+/=-]{8,}/gi,
  // name="two words", then name: to the end of the line, then name=word
  new RegExp(`(?<=(?:api[-_]?key|access[-_]?token|token|secret|passw(?:or)?d|pwd|passphrase|passcode|signature|sig)["']?\\s*[=:]\\s*)(?:${Q})`, 'gi'),
  /(?<=(?:api[-_]?key|access[-_]?token|token|secret|passw(?:or)?d|pwd|passphrase|passcode|signature|sig)\s*:\s+)(?!\{\{|REMOVED|"|')[^\n",;}]{4,}/gi,
  /(?<=(?:api[-_]?key|access[-_]?token|token|secret|passw(?:or)?d|pwd|passphrase|passcode|signature|sig)["']?\s*[=:]\s*)(?!\{\{|REMOVED)[^\s"'&,;}]{4,}/gi,
  new RegExp(`(?<=--?(?:password|passwd|pass|token|secret|api-key|key)(?:\\s+|=))(?:${Q})`, 'gi'),
  /(?<=--?(?:password|passwd|pass|token|secret|api-key)(?:\s+|=))(?!REMOVED)[^\s"'-][^\s"']{3,}/gi,
  /(?<=\s-(?:u|-user)\s+["']?[^\s:"']+:)[^\s"']+/g,
  /(?<=:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/g,
]
/** Long runs that mix cases and digits are nearly always a key. Words, dates and plain numbers are not. */
const RANDOM = /[A-Za-z0-9_-]{20,}/g
const random = (s: string) => /[0-9]/.test(s) && /[a-z]/.test(s) && /[A-Z]/.test(s) || /^[0-9a-f]{32,}$/i.test(s) || (s.length >= 24 && /[0-9]/.test(s) && /[a-z]/i.test(s) && !/[-_]/.test(s))

export interface HeaderLine { name: string; value: string }
export const readHeaders = (text = ''): HeaderLine[] =>
  text.split('\n').flatMap((l) => { const i = l.indexOf(':'); return i > 0 ? [{ name: l.slice(0, i).trim(), value: l.slice(i + 1).trim() }] : [] })
const writeHeaders = (h: HeaderLine[]) => h.map((x) => `${x.name}: ${x.value}`).join('\n')

/** Better one harmless header too many in the key store than one key in a file. */
export const isSecretHeader = (h: HeaderLine) => !SAVED.test(h.value) && h.value !== '' && (!OPEN.test(h.name) || blank(h.value).found > 0)
/** Names in the key store that this action's headers point at. */
export const savedKeys = (a: Pick<Action, 'steps'>): string[] =>
  a.steps.flatMap((s) => (s.type === 'request' ? readHeaders(s.headers).flatMap((h) => { const m = SAVED.exec(h.value); return m?.[1] ? [`deck.${m[1]}`] : [] }) : []))
/** Headers without anything private in them, for files that leave this device or arrive from another one. */
export function stripHeaders(headers: string): { text: string; removed: number } {
  let removed = 0
  const text = writeHeaders(readHeaders(headers).map((h) => (SAVED.test(h.value) ? { ...h, value: GONE } : isSecretHeader(h) ? (removed++, { ...h, value: GONE }) : h)))
  return { text, removed }
}

function blank(text: string, strict = true): { text: string; found: number } {
  let found = 0
  let out = text
  const gone = () => { found++; return 'REMOVED' }
  for (const re of SHAPES) out = out.replace(re, gone)
  if (strict) out = out.replace(RANDOM, (s) => (random(s) ? gone() : s))
  return { text: out, found }
}
export const looksSecret = (text: string) => blank(text).found > 0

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
  for (const [k, v] of [...u.searchParams]) if (v && (NAMES.test(k) || (strict && PARAM.test(k)) || secret(v))) { u.searchParams.set(k, 'REMOVED'); found++ }
  const path = u.pathname.split('/').map((p) => (p && secret(p) ? (found++, 'REMOVED') : p)).join('/')
  if (path !== u.pathname) u.pathname = path
  if (u.hash && secret(u.hash)) { u.hash = ''; found++ }
  return { text: found ? u.href : text, found }
}

/** Takes key-like header values out of an action so they can be stored safely. */
export function splitSecrets(a: Action, id: () => string): { action: Action; secrets: Record<string, string> } {
  const secrets: Record<string, string> = {}
  const steps = a.steps.map((s): Step => {
    if (s.type !== 'request' || !s.headers) return s
    return { ...s, headers: writeHeaders(readHeaders(s.headers).map((h) => {
      if (!isSecretHeader(h)) return h
      const k = id()
      secrets[`deck.${k}`] = h.value
      return { ...h, value: `{{saved:${k}}}` }
    })) }
  })
  return { action: { ...a, steps }, secrets }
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
      case 'request': return { ...s, url: wipe(s.url, (x) => blankUrl(x))!, body: wipe(s.body), headers: heads(s.headers) }
      case 'url': return { ...s, url: wipe(s.url, (x) => blankUrl(x, false))! }
      case 'command': return { ...s, command: wipe(s.command)! }
      case 'script': case 'app': return { ...s, args: wipe(s.args) }
      case 'notify': return { ...s, title: wipe(s.title)!, body: wipe(s.body) }
      default: return s
    }
  }
  const boards = Object.fromEntries(Object.entries(d.boards).map(([k, b]) => [k, { ...b, slots: b.slots.map((s) => (s.kind === 'action' ? { ...s, action: { ...s.action, steps: s.action.steps.map(step) } } : s)) }]))
  return { deck: { pages: d.pages, boards }, removed }
}
