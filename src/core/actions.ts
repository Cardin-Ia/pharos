import { appLink } from './applinks'
import { stepsOf, stripHeaders } from './secrets'
import { minutesAt as slideMinutes } from '../link/words'
import type { Action, Deck, Shows, Slot, SlideOf, Step, StepType } from './types'

/** Steps the operating system or network carries out. These need approval in the desktop app. */
export const PRIVILEGED: ReadonlySet<StepType> = new Set(['app', 'file', 'command', 'script', 'request', 'copy'])
/** Steps a browser tab cannot do, apart from apps that have a link. */
export const DESKTOP_ONLY: ReadonlySet<StepType> = new Set(['app', 'file', 'command', 'script', 'volume', 'mute'])

export { stepsOf }
export const isPrivileged = (s: Step) => PRIVILEGED.has(s.type)
/** Steps for the computer itself and the tray need the desktop app. Everything else runs in a browser too, several in a row included. */
/** An app with a link of its own, like spotify: or vscode:, can be opened by a browser as well. */
export const stepNeedsDesktop = (s: Step) => (DESKTOP_ONLY.has(s.type) && !(s.type === 'app' && !s.args && appLink(s.target))) || (s.type === 'mode' && s.mode === 'tray')
export const needsDesktop = (a: Pick<Action, 'steps' | 'off' | 'slide'>) => a.slide === 'volume' || stepsOf(a).some(stepNeedsDesktop)
export const needsApproval = (a: Pick<Action, 'steps' | 'off'>) => stepsOf(a).some(isPrivileged)
/** The steps of one half of a switch, or all there are. */
export const halfOf = (a: Pick<Action, 'steps' | 'off'>, half?: 'off') => (half === 'off' ? (a.off ?? []) : a.steps)
/** What an approval, a phone and the screen call it. */
export const SLIDES: Record<SlideOf, { name: string; text(v: number): string }> = {
  volume: { name: "The computer's volume", text: (v) => `${Math.round(v * 100)} %` },
  sounds: { name: 'The sounds of Pharos', text: (v) => `${Math.round(v * 100)} %` },
  dim: { name: 'How dark the background is', text: (v) => `${Math.round(v * 100)} %` },
  timer: { name: 'A timer of up to two hours', text: (v) => (slideMinutes(v) ? `${slideMinutes(v)} min` : 'Off') },
}
export { slideMinutes }

const DESTRUCTIVE = [
  /\brm\s+(-\w+\s+)*[^\s]/i, /\brmdir\b/i, /\bdel(ete)?\b/i, /\berase\b/i, /\bformat\b/i, /\bmkfs/i, /\bdd\s+if=/i,
  /\bshutdown\b/i, /\breboot\b/i, /\bhalt\b/i, /\bpoweroff\b/i, /\blogoff\b/i, /\bkill(all)?\b/i, /\btaskkill\b/i, /\bpkill\b/i,
  /remove-item/i, /clear-recyclebin/i, /stop-computer/i, /restart-computer/i, /\breg\s+(delete|add)\b/i, /\bdiskpart\b/i,
  /git\s+(?:-\S+\s+(?:"[^"]*"|\S+)\s+)*(push\s+.*(-f|--force|--delete)|reset|restore|clean|checkout\s+(--|\.)|stash\s+(drop|clear)|branch\s+-D)/i, /\bdrop\s+(table|database)\b/i, /\btruncate\b/i, /\bsudo\b/i,
  /(curl|wget|iwr|invoke-webrequest)[^|]*\|\s*(sh|bash|zsh|iex|python)/i, /\bnpm\s+publish\b/i, />\s*\/dev\/(sd|disk)/i,
]

export function isDestructive(s: Step): boolean {
  if (s.type === 'command') return DESTRUCTIVE.some((r) => r.test(s.command))
  if (s.type === 'script' || s.type === 'app') return DESTRUCTIVE.some((r) => r.test(`${'path' in s ? s.path : s.target} ${s.args ?? ''}`))
  if (s.type === 'request') return s.method === 'DELETE'
  return false
}

/** Files that run when they are opened, instead of being shown. */
const RUNS = /\.(exe|com|scr|msi|msix|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|reg|jar|lnk|pif|cpl|sh|bash|zsh|fish|command|tool|workflow|scpt|applescript|app|pkg|run|py|pyw|rb|pl|php)["']?\s*$/i
/** Programs are opened by name all day long, so of those only scripts and names like these count. */
const SCRIPT = /\.(bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|hta|reg|sh|bash|zsh|fish|command|tool|workflow|applescript|jar|scpt|py|pyw|rb|pl|php)["']?\s*$/i
const HARSH = /(clean(er|up)?|uninstall|unins\d*|wipe|purge|delete|remove|erase|reset|format|destroy|nuke|kill|shutdown|reboot|restart|factory)/i
const baseName = (p: string) => p.trim().replace(/["']/g, '').split(/[\\/]/).filter(Boolean).at(-1) ?? p

/** What these steps will do cannot be known from what they say: commands, scripts, files that run, and requests that send something. */
export function isUnknowable(s: Step): boolean {
  switch (s.type) {
    case 'command': case 'script': return true
    case 'request': return s.method !== 'GET'
    case 'file': return RUNS.test(s.path)
    case 'app': return SCRIPT.test(s.target) || HARSH.test(baseName(s.target)) || !!s.args
    default: return false
  }
}

/**
 * Known destructive steps always ask. Everything whose effect cannot be known asks too, until the person
 * who made the button turns that off for it. The question counts for the whole button, so for both halves of a switch.
 */
export const mustConfirm = (a: Pick<Action, 'steps' | 'off' | 'confirm'>) => stepsOf(a).some(isDestructive) || (a.confirm ?? stepsOf(a).some(isUnknowable))
/** Whether something in it runs or opens on the computer in a way that a press from elsewhere should not start unseen. */
export const runsCode = (a: Pick<Action, 'steps' | 'off'>) => stepsOf(a).some((s) => s.type === 'command' || s.type === 'script' || s.type === 'file' || (s.type === 'app' && isUnknowable(s)))
/** Whether a press from a paired device waits for a yes at the computer. */
export const asksPhone = (a: Pick<Action, 'steps' | 'off' | 'confirm' | 'phoneFree'>) => mustConfirm(a) || (runsCode(a) && !a.phoneFree)

export function describeStep(s: Step): string {
  switch (s.type) {
    case 'app': return `Open app: ${s.target}${s.args ? ` ${s.args}` : ''}`
    case 'url': return `Open website: ${s.url}`
    case 'file': return `Open: ${s.path}`
    case 'command': return `Run command: ${s.command}${s.cwd ? `\nin folder: ${s.cwd}` : ''}${s.showOutput ? '\nand show what it prints' : ''}`
    case 'script': return `Run script: ${s.path}${s.args ? ` ${s.args}` : ''}`
    case 'request': return [`${s.method} request to ${s.url}`, s.headers && `with headers:\n${s.headers}`, s.body && `with body:\n${s.body}`].filter(Boolean).join('\n')
    case 'sound': return `Play sound: ${s.sound}`
    case 'theme': return `Change theme to ${s.theme}`
    case 'mode': return `Switch to ${s.mode} mode`
    case 'timer': return `Start a ${s.minutes} minute timer${s.label ? `: ${s.label}` : ''}`
    case 'notify': return `Show notification: ${s.title}${s.body ? `\nsaying: ${s.body}` : ''}`
    case 'dnd': return s.value === 'toggle' ? 'Toggle do not disturb' : `Turn do not disturb ${s.value}`
    case 'profile': return `Switch layout to ${s.profile}`
    case 'wait': return `Wait ${s.ms} ms`
    case 'stop': return 'Stop the timer'
    case 'media': return s.cmd === 'toggle' ? 'Play or pause the music' : s.cmd === 'next' ? 'Next song' : 'Previous song'
    case 'volume': return `Set the volume to ${s.to} %`
    case 'mute': return s.value === 'toggle' ? 'Mute or unmute the sound' : s.value === 'on' ? 'Mute the sound' : 'Unmute the sound'
    case 'rule': return s.value === 'toggle' ? `Switch a rule on or off: ${s.name || 'one without a name'}` : `Switch ${s.value} a rule: ${s.name || 'one without a name'}`
    case 'copy': return `Copy this text: ${s.text}`
  }
}

/** Two actions with the same fingerprint do the same thing and can be set off the same ways. Labels and colors do not count. */
export function fingerprint(a: Action): string {
  const norm = (all: object[]) => all.map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== '').sort(([x], [y]) => (x < y ? -1 : 1))))
  // Only a switch or a slider adds to it, so a plain button that was allowed before stays allowed.
  const more = a.shows || a.off || a.slide ? [norm([a.shows ?? {}]), norm(a.off ?? []), !!a.off, a.slide ?? null] : []
  const text = JSON.stringify([a.id, norm(a.steps), a.confirm ?? null, a.hotkey ?? null, !!a.phone, ...more, ...(a.phoneFree ? ['phone free'] : [])])
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

const str = (v: unknown, max = 2000): string | null => (typeof v === 'string' && v.trim() && v.length <= max && !v.includes('\u0000') ? v : null)
const opt = (v: unknown, max = 2000): string | undefined => str(v, max) ?? undefined
/** An optional field that is there but unusable spoils the step. Dropping it would change what the step does. */
const bad = (v: unknown, max = 2000) => v !== undefined && v !== null && v !== '' && str(v, max) === null
const MODES = ['dashboard', 'minimal', 'island', 'dock', 'deck', 'tray']
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

function httpUrl(v: unknown): string | null {
  const s = str(v)
  if (!s) return null
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

/** Rebuilds a step from untrusted data. Unknown fields are dropped and bad steps return null. */
export function cleanStep(x: unknown): Step | null {
  if (!x || typeof x !== 'object') return null
  const s = x as Record<string, unknown>
  switch (s.type) {
    case 'app': { const target = str(s.target); return target && !bad(s.args) ? { type: 'app', target, args: opt(s.args) } : null }
    case 'url': { const url = httpUrl(s.url); return url ? { type: 'url', url } : null }
    case 'file': { const path = str(s.path); return path ? { type: 'file', path } : null }
    case 'command': { const command = str(s.command, 4000); return command && !bad(s.cwd) ? { type: 'command', command, cwd: opt(s.cwd), showOutput: s.showOutput === true || undefined } : null }
    case 'script': { const path = str(s.path); return path && !bad(s.args) ? { type: 'script', path, args: opt(s.args) } : null }
    case 'request': {
      const url = httpUrl(s.url)
      if (!url || !METHODS.includes(s.method as string) || bad(s.headers) || bad(s.body, 20000)) return null
      return { type: 'request', method: s.method as 'GET', url, headers: opt(s.headers), body: opt(s.body, 20000) }
    }
    case 'sound': { const sound = str(s.sound, 60); return sound ? { type: 'sound', sound } : null }
    case 'theme': { const theme = str(s.theme, 60); return theme ? { type: 'theme', theme } : null }
    case 'mode': return MODES.includes(s.mode as string) ? { type: 'mode', mode: s.mode as 'dock' } : null
    case 'timer': return typeof s.minutes === 'number' && s.minutes > 0 && s.minutes <= 1440 ? { type: 'timer', minutes: s.minutes, label: opt(s.label, 80) } : null
    case 'notify': { const title = str(s.title, 140); return title ? { type: 'notify', title, body: opt(s.body, 600) } : null }
    case 'dnd': return s.value === 'on' || s.value === 'off' || s.value === 'toggle' ? { type: 'dnd', value: s.value } : null
    case 'profile': { const profile = str(s.profile, 60); return profile ? { type: 'profile', profile } : null }
    case 'wait': return typeof s.ms === 'number' && s.ms >= 0 && s.ms <= 600000 ? { type: 'wait', ms: s.ms } : null
    case 'stop': return { type: 'stop' }
    case 'media': return s.cmd === 'toggle' || s.cmd === 'next' || s.cmd === 'previous' ? { type: 'media', cmd: s.cmd } : null
    case 'volume': return typeof s.to === 'number' && s.to >= 0 && s.to <= 100 ? { type: 'volume', to: Math.round(s.to) } : null
    case 'mute': return s.value === 'on' || s.value === 'off' || s.value === 'toggle' ? { type: 'mute', value: s.value } : null
    case 'rule': { const rule = str(s.rule, 80); return rule && (s.value === 'on' || s.value === 'off' || s.value === 'toggle') ? { type: 'rule', rule, name: opt(s.name, 80), value: s.value } : null }
    case 'copy': { const text = str(s.text, 4000); return text ? { type: 'copy', text } : null }
    default: return null
  }
}

function cleanShows(v: unknown): Shows | null {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  switch (s.of) {
    case 'last': case 'dnd': case 'timer': case 'playing': case 'muted': return { of: s.of }
    case 'theme': case 'profile': case 'rule': case 'link': { const id = str(s.id, 80); return id ? { of: s.of, id } : null }
    default: return null
  }
}

/** An icon is a built-in name, an emoji, or a small bitmap. Never SVG, which can carry script. */
export function cleanIcon(v: unknown, fallback: string): string {
  if (typeof v !== 'string' || !v) return fallback
  if (v.startsWith('data:')) return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length < 60_000 ? v : fallback
  return v.length <= 40 && !/[<>]/.test(v) && !(v in {}) ? v : fallback
}

export const MAX_STEPS = 30

export function cleanAction(x: unknown): Action | null {
  if (!x || typeof x !== 'object') return null
  const a = x as Record<string, unknown>
  const id = str(a.id, 80)
  const steps = Array.isArray(a.steps) ? a.steps.map(cleanStep) : []
  // A button is taken whole or not at all. Half a macro can do something nobody wrote.
  const off = a.off === undefined ? undefined : Array.isArray(a.off) ? a.off.map(cleanStep) : [null]
  const shows = a.shows === undefined ? undefined : cleanShows(a.shows)
  if (!id || steps.length > MAX_STEPS || steps.some((s) => !s) || (off && (off.length > MAX_STEPS || off.some((s) => !s))) || shows === null) return null
  if (a.slide !== undefined && (typeof a.slide !== 'string' || !Object.hasOwn(SLIDES, a.slide) || steps.length || off || shows)) return null
  return {
    id,
    label: str(a.label, 40) ?? 'Untitled',
    icon: cleanIcon(a.icon, 'zap'),
    color: typeof a.color === 'string' && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : '#ffb454',
    steps: steps as Step[],
    confirm: typeof a.confirm === 'boolean' ? a.confirm : undefined,
    hotkey: opt(a.hotkey, 60),
    phone: a.phone === true || undefined, ...(a.phone === true && a.phoneFree === true && { phoneFree: true }),
    ...(shows && { shows }), ...(off && { off: off as Step[] }), ...(a.slide !== undefined && { slide: a.slide as SlideOf }),
  }
}

/**
 * Rebuilds a deck from a file. Every id is made new, so nothing in the file can stand in for a button that is
 * already here. Hotkeys, phone sharing and "do not ask" are left behind: only the person here can grant those.
 * Folders are walked from the pages down, so loops and boards nobody can reach never make it in.
 */
export function cleanDeck(x: unknown, id: () => string = () => crypto.randomUUID()): { deck: Deck; buttons: Map<string, string | null>; /** The new id of each page and folder. */ places: Map<string, string>; skipped: number; pages: number; keys: number } | null {
  if (!x || typeof x !== 'object') return null
  const d = x as Record<string, any>
  if (!Array.isArray(d.pages) || !d.boards || typeof d.boards !== 'object') return null
  const boards: Deck['boards'] = {}
  const buttons = new Map<string, string | null>()
  const places = new Map<string, string>()
  let skipped = 0
  let keys = 0
  const take = (old: unknown, parent?: string): string | null => {
    if (typeof old !== 'string' || !Object.hasOwn(d.boards, old) || places.has(old) || places.size >= 100) return null
    const raw = d.boards[old]
    if (!raw || !Array.isArray(raw.slots)) return null
    const me = id()
    places.set(old, me)
    const apps = Array.isArray(raw.apps) ? raw.apps.slice(0, 20).flatMap((n: unknown) => str(n, 80) ?? []) : []
    const board = { id: me, name: str(raw.name, 40) ?? 'Page', parent, ...(apps.length && { apps }), slots: [] as Slot[] }
    boards[me] = board
    skipped += Math.max(0, raw.slots.length - 60)
    for (const s of raw.slots.slice(0, 60)) {
      if (s?.kind === 'action') {
        const a = cleanAction(s.action)
        if (!a) { skipped++; continue }
        // A key written out in a file is not taken over. It belongs in the key store, typed in by the person.
        const strip = (q: Step): Step => { if (q.type !== 'request' || !q.headers) return q; const h = stripHeaders(q.headers); keys += h.removed; return { ...q, headers: h.text } }
        const action: Action = { ...a, steps: a.steps.map(strip), ...(a.off && { off: a.off.map(strip) }), id: id(), confirm: a.confirm || undefined, hotkey: undefined, phone: undefined, phoneFree: undefined }
        // A rule cannot tell two buttons with the same old id apart.
        buttons.set(a.id, buttons.has(a.id) ? null : action.id)
        board.slots.push({ kind: 'action', id: action.id, action })
      } else if (s?.kind === 'folder') {
        const to = take(s.board, me)
        if (!to) { skipped++; continue }
        board.slots.push({ kind: 'folder', id: id(), label: str(s.label, 40) ?? 'Folder', icon: cleanIcon(s.icon, 'folder'), color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#7aa2ff', board: to })
      } else skipped++
    }
    return me
  }
  const pages = d.pages.slice(0, 30).map((p: unknown) => take(p)).filter((p: string | null): p is string => !!p)
  return pages.length ? { deck: { pages, boards }, buttons, places, skipped, pages: d.pages.length - pages.length, keys } : null
}

/** A board and everything inside its folders. */
export function boardsUnder(d: Deck, root: string, into = new Set<string>()): Set<string> {
  if (into.has(root) || !Object.hasOwn(d.boards, root)) return into
  into.add(root)
  for (const s of d.boards[root]!.slots) if (s.kind === 'folder') boardsUnder(d, s.board, into)
  return into
}

/** Boards are never changed in place, so looking them over once per version is enough. */
const byId = new WeakMap<Deck['boards'], Map<string, Action | null>>()
/** The one action with this id. Two with the same id means something is wrong, so neither runs. */
export function findAction(d: Deck, id: string): Action | null {
  let all = byId.get(d.boards)
  if (!all) {
    all = new Map()
    for (const a of allActions(d)) all.set(a.id, all.has(a.id) ? null : a)
    byId.set(d.boards, all)
  }
  return all.get(id) ?? null
}

export const allActions = (d: Deck): Action[] =>
  Object.values(d.boards).flatMap((b) => b.slots.flatMap((s) => (s.kind === 'action' ? [s.action] : [])))
