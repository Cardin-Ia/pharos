import type { Action, Deck, Slot, Step, StepType } from './types'

/** Steps the operating system or network carries out. These need approval in the desktop app. */
export const PRIVILEGED: ReadonlySet<StepType> = new Set(['app', 'file', 'command', 'script', 'request'])
/** Steps a browser tab cannot do at all. */
export const DESKTOP_ONLY: ReadonlySet<StepType> = new Set(['app', 'file', 'command', 'script'])

export const isPrivileged = (s: Step) => PRIVILEGED.has(s.type)
export const needsDesktop = (a: Action) => a.steps.some((s) => DESKTOP_ONLY.has(s.type))
export const needsApproval = (a: Action) => a.steps.some(isPrivileged)

const DESTRUCTIVE = [
  /\brm\s+(-\w+\s+)*[^\s]/i, /\brmdir\b/i, /\bdel(ete)?\b/i, /\berase\b/i, /\bformat\b/i, /\bmkfs/i, /\bdd\s+if=/i,
  /\bshutdown\b/i, /\breboot\b/i, /\bhalt\b/i, /\bpoweroff\b/i, /\blogoff\b/i, /\bkill(all)?\b/i, /\btaskkill\b/i, /\bpkill\b/i,
  /remove-item/i, /clear-recyclebin/i, /stop-computer/i, /restart-computer/i, /\breg\s+(delete|add)\b/i, /\bdiskpart\b/i,
  /git\s+(push\s+.*(-f|--force)|reset\s+--hard|clean\s+-\w*f)/i, /\bdrop\s+(table|database)\b/i, /\btruncate\b/i, /\bsudo\b/i,
  /(curl|wget|iwr|invoke-webrequest)[^|]*\|\s*(sh|bash|zsh|iex|python)/i, /\bnpm\s+publish\b/i, />\s*\/dev\/(sd|disk)/i,
]

export function isDestructive(s: Step): boolean {
  if (s.type === 'command') return DESTRUCTIVE.some((r) => r.test(s.command))
  if (s.type === 'script' || s.type === 'app') return DESTRUCTIVE.some((r) => r.test(`${'path' in s ? s.path : s.target} ${s.args ?? ''}`))
  if (s.type === 'request') return s.method === 'DELETE'
  return false
}

export const mustConfirm = (a: Action) => !!a.confirm || a.steps.some(isDestructive)

export function describeStep(s: Step): string {
  switch (s.type) {
    case 'app': return `Open app: ${s.target}${s.args ? ` ${s.args}` : ''}`
    case 'url': return `Open website: ${s.url}`
    case 'file': return `Open: ${s.path}`
    case 'command': return `Run command: ${s.command}${s.cwd ? `  (in ${s.cwd})` : ''}`
    case 'script': return `Run script: ${s.path}${s.args ? ` ${s.args}` : ''}`
    case 'request': return `${s.method} request to ${s.url}${s.body ? ` with body ${s.body.slice(0, 200)}` : ''}`
    case 'sound': return `Play sound: ${s.sound}`
    case 'theme': return `Change theme to ${s.theme}`
    case 'mode': return `Switch to ${s.mode} mode`
    case 'timer': return `Start a ${s.minutes} minute timer${s.label ? `: ${s.label}` : ''}`
    case 'notify': return `Show notification: ${s.title}`
    case 'dnd': return s.value === 'toggle' ? 'Toggle do not disturb' : `Turn do not disturb ${s.value}`
    case 'profile': return `Switch layout to ${s.profile}`
    case 'wait': return `Wait ${s.ms} ms`
  }
}

/** Two actions with the same fingerprint do exactly the same thing. Labels and colors do not count. */
export function fingerprint(a: Action): string {
  const norm = a.steps.map((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== '').sort(([x], [y]) => (x < y ? -1 : 1))))
  const text = JSON.stringify([a.id, norm, !!a.confirm])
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
    case 'app': { const target = str(s.target); return target ? { type: 'app', target, args: opt(s.args) } : null }
    case 'url': { const url = httpUrl(s.url); return url ? { type: 'url', url } : null }
    case 'file': { const path = str(s.path); return path ? { type: 'file', path } : null }
    case 'command': { const command = str(s.command, 4000); return command ? { type: 'command', command, cwd: opt(s.cwd), showOutput: s.showOutput === true || undefined } : null }
    case 'script': { const path = str(s.path); return path ? { type: 'script', path, args: opt(s.args) } : null }
    case 'request': {
      const url = httpUrl(s.url)
      if (!url || !METHODS.includes(s.method as string)) return null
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
    default: return null
  }
}

/** An icon is a built-in name, an emoji, or a small bitmap. Never SVG, which can carry script. */
export function cleanIcon(v: unknown, fallback: string): string {
  if (typeof v !== 'string' || !v) return fallback
  if (v.startsWith('data:')) return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length < 60_000 ? v : fallback
  return v.length <= 40 && !/[<>]/.test(v) ? v : fallback
}

export function cleanAction(x: unknown): Action | null {
  if (!x || typeof x !== 'object') return null
  const a = x as Record<string, unknown>
  const id = str(a.id, 80)
  const steps = Array.isArray(a.steps) ? a.steps.slice(0, 30).map(cleanStep) : []
  if (!id || steps.some((s) => !s)) return null
  return {
    id,
    label: str(a.label, 40) ?? 'Untitled',
    icon: cleanIcon(a.icon, 'zap'),
    color: typeof a.color === 'string' && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : '#ffb454',
    steps: steps as Step[],
    confirm: a.confirm === true || undefined,
    hotkey: opt(a.hotkey, 60),
    phone: a.phone === true || undefined,
  }
}

export function cleanDeck(x: unknown): Deck | null {
  if (!x || typeof x !== 'object') return null
  const d = x as Record<string, any>
  if (!Array.isArray(d.pages) || !d.boards || typeof d.boards !== 'object') return null
  const boards: Deck['boards'] = {}
  for (const [id, raw] of Object.entries(d.boards as Record<string, any>).slice(0, 100)) {
    if (!raw || !Array.isArray(raw.slots)) continue
    const slots: Slot[] = []
    for (const s of raw.slots.slice(0, 60)) {
      if (s?.kind === 'action') {
        const action = cleanAction(s.action)
        if (action) slots.push({ kind: 'action', id: str(s.id, 80) ?? action.id, action })
      } else if (s?.kind === 'folder' && str(s.board, 80)) {
        slots.push({ kind: 'folder', id: str(s.id, 80) ?? s.board, label: str(s.label, 40) ?? 'Folder', icon: cleanIcon(s.icon, 'folder'), color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : '#7aa2ff', board: s.board })
      }
    }
    boards[id] = { id, name: str(raw.name, 40) ?? 'Page', parent: opt(raw.parent, 80), slots }
  }
  const pages = d.pages.filter((p: unknown): p is string => typeof p === 'string' && !!boards[p])
  if (!pages.length) return null
  for (const b of Object.values(boards)) b.slots = b.slots.filter((s) => s.kind === 'action' || boards[s.board])
  return { pages, boards }
}

export const allActions = (d: Deck): Action[] =>
  Object.values(d.boards).flatMap((b) => b.slots.flatMap((s) => (s.kind === 'action' ? [s.action] : [])))
