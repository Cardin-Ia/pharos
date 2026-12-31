import { BUDDIES } from '../buddies/list'
import { validPanel } from './workspaces'
import { isPrivileged, stepsOf } from './actions'
import { clockText } from './when'
import type { Action, Deadline, Effect, Mode, Notif, Priority, Rule, Task, Trigger } from './types'

/** Something that just happened and that a rule may be waiting for. */
export type Happening =
  | { type: 'signal'; n: Notif }
  | { type: 'song'; title: string; artist: string }
  | { type: 'focus'; what: 'start' | 'end' }
  | { type: 'task'; title: string }
  | { type: 'open' }
  | { type: 'app'; what: 'front' | 'end'; app: string }

/**
 * Only the clock and opening Pharos are sure to come from the person. A webhook can send a signal, a website can change
 * the song, any program can call itself what it likes, dates and finished tasks can come from a file, and a phone or another rule can start the timer. A rule that
 * waits for one of those never runs a button that starts apps, files or commands. It offers the button on a signal
 * instead, and the person presses it. This goes by what is safe, so a new kind of trigger starts out as not.
 */
export const fromOutside = (t: Trigger) => t.type !== 'time' && t.type !== 'open'
export const mayRun = (t: Trigger, a: Pick<Action, 'steps' | 'off'>) => !fromOutside(t) || !stepsOf(a).some((s) => isPrivileged(s) || s.type === 'request' || s.type === 'url' || s.type === 'rule')

/** The buttons a rule presses by itself. */
export const pressedBy = (r: Pick<Rule, 'then'>) => r.then.flatMap((e) => (e.type === 'button' ? [e.id] : []))

const has = (text: string, words?: string) => {
  const want = (words ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const t = text.toLowerCase()
  return want.every((w) => t.includes(w))
}

/** Windows says Code and people write code.exe. */
const appName = (n: string) => n.trim().toLowerCase().replace(/\.(exe|app)$/, '')

/** Whether this rule is waiting for what just happened. Rules by the clock and by due dates are looked at apart. */
export function fits(t: Trigger, h: Happening): boolean {
  if (t.type === 'signal') return h.type === 'signal' && !h.n.rule && (!t.source || h.n.source.toLowerCase() === t.source.toLowerCase()) && (!t.kind || h.n.kind === t.kind) && has(`${h.n.title} ${h.n.body ?? ''}`, t.words)
  if (t.type === 'song') return h.type === 'song' && has(`${h.title} ${h.artist}`, t.words)
  if (t.type === 'focus') return h.type === 'focus' && h.what === t.what
  // Without a name it waits for nothing, or it would go off at every switch.
  if (t.type === 'app') return h.type === 'app' && h.what === t.what && !!t.app && appName(h.app) === appName(t.app)
  return (t.type === 'task' || t.type === 'open') && t.type === h.type
}

/** A rule by the clock runs up to this long after its time, for when the computer was asleep right then. */
const LATE = 10 * 60e3
/** Whether the moment this rule should run is now, or was a few minutes ago without it having run. */
export function onTime(t: Extract<Trigger, { type: 'time' }>, now: number, ran = 0): boolean {
  // Just after midnight, yesterday's can still be the one that was missed.
  return [0, 1].some((back) => {
    const d = new Date(now)
    d.setDate(d.getDate() - back)
    if (t.days.length && !t.days.includes(d.getDay())) return false
    const at = d.setHours(0, t.at, 0, 0)
    return now >= at && now - at < LATE && ran < at
  })
}

/** Things due within the hours the rule asks for. The key says which of them were dealt with before. */
export function closeTo(r: Rule & { when: Extract<Trigger, { type: 'deadline' }> }, d: { tasks: Task[]; deadlines: Deadline[] }, now: number): { key: string; title: string; at: number }[] {
  const soon = (at: number) => at > now && at - now <= r.when.hours * 3600e3
  return [
    ...d.deadlines.filter((x) => !x.doneAt && soon(x.at)).map((x) => ({ key: `${r.id}:${x.id}:${x.at}`, title: x.title, at: x.at })),
    ...d.tasks.filter((x) => !x.done && x.due && soon(x.due)).map((x) => ({ key: `${r.id}:${x.id}:${x.due}`, title: x.title, at: x.due! })),
  ].filter((x) => has(x.title, r.when.words))
}

/** "{title}" and the like in a rule's own words become what set it off. Only ever text. */
export const fill = (text: string, v: Record<string, string>) => text.replace(/\{(title|source|artist|left)\}/g, (_, k: string) => v[k] ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dayWords = (d: number[]) => (!d.length || d.length === 7 ? 'every day' : d.length === 5 && !d.includes(0) && !d.includes(6) ? 'on weekdays' : d.length === 2 && d.includes(0) && d.includes(6) ? 'on weekends' : `on ${[...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((x) => DAYS[x]).join(', ')}`)

export function whenText(t: Trigger, h24 = false): string {
  switch (t.type) {
    case 'time': return `At ${clockText(new Date(2026, 0, 1, 0, t.at).getTime(), h24)} ${dayWords(t.days)}`
    case 'deadline': return `When ${t.words ? `something with "${t.words}"` : 'anything'} is due within ${t.hours} hour${t.hours === 1 ? '' : 's'}`
    case 'signal': return `When a signal arrives${t.source ? ` from ${t.source}` : ''}${t.words ? ` that says "${t.words}"` : ''}`
    case 'song': return t.words ? `When a song by or called "${t.words}" starts` : 'When the song changes'
    case 'focus': return t.what === 'start' ? 'When a focus block starts' : 'When a focus block ends'
    case 'task': return 'When you finish a task'
    case 'open': return 'When Pharos opens'
    case 'app': return t.what === 'front' ? `When ${t.app || 'an app'} comes to the front` : `When ${t.app || 'an app'} is closed`
  }
}
export const forFrontApp = (e: Effect) => e.type === 'buddy' || e.type === 'widget' || e.type === 'hideCrew'

/** A game can make room temporarily without touching the manual hide switch. */
export function hideForApp(rules: Rule[], app: string | null) {
  return !!app && rules.some(r => r.on && r.when.type === 'app' && fits(r.when, { type: 'app', what: 'front', app }) && r.then.some(e => e.type === 'hideCrew'))
}

export function thenText(e: Effect, names: { widget?: (id: string) => string | undefined; profile: (id: string) => string | undefined; theme: (id: string) => string | undefined; button: (id: string) => string | undefined }): string {
  switch (e.type) {
    case 'notify': return `send "${e.title}"${e.button ? ` with the button ${names.button(e.button) ?? '(gone)'}` : ''}`
    case 'buddy': return `make ${BUDDIES.find(b => b.id === e.id)?.name ?? '(gone)'} the main buddy`
    case 'widget': return `pop out ${names.widget?.(e.id) ?? '(missing widget)'}`
    case 'hideCrew': return 'hide the crew while this app is in front'
    case 'profile': return `switch to the ${names.profile(e.profile) ?? '(gone)'} layout`
    case 'theme': return `change the look to ${names.theme(e.theme) ?? '(gone)'}`
    case 'mode': return `switch to ${e.mode}`
    case 'dnd': return `turn do not disturb ${e.value}`
    case 'button': return `press ${names.button(e.id) ?? '(a button that is gone)'}`
    case 'say': return `the buddy says "${e.text}"`
  }
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const PRIORITY: Priority[] = ['low', 'normal', 'high', 'urgent']
const MODES: Mode[] = ['dashboard', 'minimal', 'island', 'dock', 'deck', 'tray']
const KINDS = ['info', 'deadline', 'event', 'mail', 'code', 'money', 'focus', 'success', 'warning', 'weather', 'system']

/** A rule from a file, or null. It comes in switched off, so it does nothing before it has been read here. */
export function cleanRule(o: any): Omit<Rule, 'id'> | null {
  const w = o?.when
  if (!w || !Array.isArray(o.then)) return null
  const words = text(w.words, 80)
  const when: Trigger | null =
    w.type === 'time' && Number.isInteger(w.at) && w.at >= 0 && w.at < 1440 ? { type: 'time', at: w.at, days: Array.isArray(w.days) ? [...new Set<number>(w.days.filter((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))] : [] }
    : w.type === 'deadline' && w.hours > 0 && w.hours <= 720 ? { type: 'deadline', hours: Number(w.hours), ...(words && { words }) }
    : w.type === 'signal' ? { type: 'signal', ...(text(w.source, 40) && { source: text(w.source, 40) }), ...(KINDS.includes(w.kind) && { kind: w.kind }), ...(words && { words }) }
    : w.type === 'song' ? { type: 'song', ...(words && { words }) }
    : w.type === 'focus' && (w.what === 'start' || w.what === 'end') ? { type: 'focus', what: w.what }
    : w.type === 'app' && (w.what === 'front' || w.what === 'end') && text(w.app, 80) ? { type: 'app', what: w.what, app: text(w.app, 80) }
    : w.type === 'task' || w.type === 'open' ? { type: w.type } : null
  const then = (o.then as any[]).slice(0, 8).flatMap((e): Effect[] => {
    if (e && forFrontApp(e) && !(when?.type === 'app' && when.what === 'front')) return []
    switch (e?.type) {
      case 'buddy': return BUDDIES.some(b => b.id === e.id) ? [{ type: 'buddy', id: e.id }] : []
      case 'widget': return typeof e.id === 'string' && /^[^@]+@[^@]+$/.test(e.id) && validPanel.test('w:' + e.id) ? [{ type: 'widget', id: e.id }] : []
      case 'hideCrew': return [{ type: 'hideCrew' }]
      case 'notify': return text(e.title, 140) ? [{ type: 'notify', title: text(e.title, 140), ...(text(e.body, 300) && { body: text(e.body, 300) }), priority: PRIORITY.includes(e.priority) ? e.priority : 'normal', ...(text(e.button, 80) && { button: text(e.button, 80) }) }] : []
      case 'profile': return text(e.profile, 80) ? [{ type: 'profile', profile: text(e.profile, 80) }] : []
      case 'theme': return text(e.theme, 80) ? [{ type: 'theme', theme: text(e.theme, 80) }] : []
      case 'mode': return MODES.includes(e.mode) ? [{ type: 'mode', mode: e.mode }] : []
      case 'dnd': return e.value === 'on' || e.value === 'off' ? [{ type: 'dnd', value: e.value }] : []
      case 'button': return text(e.id, 80) ? [{ type: 'button', id: text(e.id, 80) }] : []
      case 'say': return text(e.text, 200) ? [{ type: 'say', text: text(e.text, 200) }] : []
      default: return []
    }
  })
  return when && then.length ? { name: text(o.name, 60) || 'Rule', on: false, when, then } : null
}
