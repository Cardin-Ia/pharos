import type { Action, Deck, Step } from './types'

/** Stands in for a header value that is kept in the key store instead of in the deck. The id is random, and never leaves this device. */
const SAVED = /^\{\{saved(?::([\w-]+))?\}\}$/
const GONE = '{{saved}}'

const NAMES = /auth|token|secret|passw|cookie|credential|session|signature|api[-_]?key|(^|[-_])key$/i
/** Shapes that well-known services use for keys, plus `token=...` style pairs. */
const SHAPES = [
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, /\bsk-[A-Za-z0-9_-]{16,}\b/g, /\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g, /\bAIza[0-9A-Za-z_-]{30,}\b/g, /\bey[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/g,
  /(?<=\b(?:bearer|basic)\s+)[A-Za-z0-9._~+/=-]{8,}/gi,
  /(?<=(?:api[-_]?key|access[-_]?token|token|secret|passw(?:or)?d|pwd|passphrase|signature|sig)["']?\s*[=:]\s*["']?)(?!\{\{)[^\s"'&,;}]{4,}/gi,
  /(?<=--?(?:password|passwd|token|secret|api-key)\s+)[^\s"'-][^\s"']{3,}/gi,
  /(?<=:\/\/[^\s/:@]+:)[^\s/@]+(?=@)/g,
]

export interface HeaderLine { name: string; value: string }
export const readHeaders = (text = ''): HeaderLine[] =>
  text.split('\n').flatMap((l) => { const i = l.indexOf(':'); return i > 0 ? [{ name: l.slice(0, i).trim(), value: l.slice(i + 1).trim() }] : [] })
const writeHeaders = (h: HeaderLine[]) => h.map((x) => `${x.name}: ${x.value}`).join('\n')

export const isSecretHeader = (h: HeaderLine) => !SAVED.test(h.value) && h.value !== '' && (NAMES.test(h.name) || blank(h.value).found > 0)
/** Names in the key store that this action's headers point at. */
export const savedKeys = (a: Pick<Action, 'steps'>): string[] =>
  a.steps.flatMap((s) => (s.type === 'request' ? readHeaders(s.headers).flatMap((h) => { const m = SAVED.exec(h.value); return m?.[1] ? [`deck.${m[1]}`] : [] }) : []))
/** Points every saved header at nothing. Used on files, so a file can never name a value stored here. */
export const forgetSaved = (headers: string | undefined) => headers && writeHeaders(readHeaders(headers).map((h) => (SAVED.test(h.value) ? { ...h, value: GONE } : h)))

function blank(text: string): { text: string; found: number } {
  let found = 0
  let out = text
  for (const re of SHAPES) out = out.replace(re, () => { found++; return 'REMOVED' })
  return { text: out, found }
}
export const looksSecret = (text: string) => blank(text).found > 0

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
  const wipe = (v: string | undefined) => {
    if (!v) return v
    const b = blank(v)
    removed += b.found
    return b.text
  }
  const step = (s: Step): Step => {
    switch (s.type) {
      case 'request': return { ...s, url: wipe(s.url)!, body: wipe(s.body), headers: s.headers && writeHeaders(readHeaders(s.headers).map((h) => (SAVED.test(h.value) ? { ...h, value: GONE } : isSecretHeader(h) ? (removed++, { ...h, value: GONE }) : h))) }
      case 'url': return { ...s, url: wipe(s.url)! }
      case 'command': return { ...s, command: wipe(s.command)! }
      case 'script': case 'app': return { ...s, args: wipe(s.args) }
      case 'notify': return { ...s, title: wipe(s.title)!, body: wipe(s.body) }
      default: return s
    }
  }
  const boards = Object.fromEntries(Object.entries(d.boards).map(([k, b]) => [k, { ...b, slots: b.slots.map((s) => (s.kind === 'action' ? { ...s, action: { ...s.action, steps: s.action.steps.map(step) } } : s)) }]))
  return { deck: { pages: d.pages, boards }, removed }
}
