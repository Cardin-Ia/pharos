import { cleanIcon } from '../core/actions'

/**
 * What a hub tells a paired device, and what a device may ask for. Both sides rebuild what they get from these lists, so
 * nothing else can travel: no command, no path, no address of a button, no key.
 */
export interface Key { id: string; kind: 'button' | 'switch' | 'slider' | 'folder'; label: string; icon: string; color: string; /** The board a folder opens. */ to?: string }
export interface Board { id: string; name: string; parent?: string; keys: Key[] }
export type Doing = 'busy' | 'asks' | 'ok' | 'no'
/** How a key is right now. `soft` means nobody can know and it only says what was pressed last. */
export interface KeyNow { on?: boolean; soft?: true; value?: number; /** This slider counts minutes. */ mins?: true; text?: string; /** Until when, for a timer. */ until?: number; off?: true; doing?: Doing }
export type CardType = 'next' | 'timer' | 'tasks' | 'dates' | 'reminders' | 'notes' | 'playing' | 'signals' | 'weather' | 'deck'
export const CARDS: Record<CardType, { name: string; icon: string }> = {
  next: { name: 'Up next', icon: 'clock' }, timer: { name: 'Timer', icon: 'timer' }, tasks: { name: 'Tasks', icon: 'list-checks' }, dates: { name: 'Dates', icon: 'calendar' },
  reminders: { name: 'Reminders', icon: 'alarm-clock' }, notes: { name: 'Notes', icon: 'sticky-note' }, playing: { name: 'Now playing', icon: 'music' },
  signals: { name: 'Signals', icon: 'bell' }, weather: { name: 'Weather', icon: 'cloud-sun' }, deck: { name: 'Deck', icon: 'layout-grid' },
}
export interface PhonePage { id: string; name: string; cards: CardType[] }
export interface Hub {
  look: { bg: string; surface: string; ink: string; accent: string; dark: boolean; time24: boolean }
  deck: { pages: string[]; boards: Board[] }
  /** The page that goes with the app in front, when the person set one. */
  front: string | null
  keys: Record<string, KeyNow>
  tasks: { id: string; title: string; done: boolean; due?: number; dueDay?: boolean; /** The day itself, for one without a time. */ day?: string }[]
  /** A date without a time has its day, like 2026-12-29, which is the same in every time zone. `at` stays with it for older pages. `from` says where a date comes from that cannot be ticked here. */
  dates: { id: string; title: string; at: number; day?: string; /** The last day it takes, for a phone to know by its own day whether it is over. */ last?: string; from?: string; end?: number; allDay?: boolean; kind: 'deadline' | 'event'; done?: boolean; where?: string }[]
  reminders: { id: string; title: string; at: number }[]
  notes: { id: string; text: string }[]
  timer: { label: string; total: number; endsAt?: number; left?: number } | null
  signals: { id: string; title: string; body?: string; source: string; ts: number; read: boolean; urgent?: boolean }[]
  playing: { title: string; artist: string; app: string; playing: boolean } | null
  weather: { place: string; temp: string; text: string; icon: string; /** When it was read. */ at?: number } | null
  /** The pages of the phone. Kept on the computer, so every phone and a phone that is paired anew has them. */
  pages: PhonePage[]
}
export type Part = keyof Hub
/** All that a paired device gets to see and do, in the words of the question on the computer and of Settings. Keep it in step with Hub and Verb. */
export const MAY = {
  sees: 'It sees the buttons you share, which page of them goes with the app in front, your tasks, dates, reminders, notes and signals with their text, the timer, what is playing and the weather.',
  does: 'It can press those buttons, tick tasks and dates, add tasks, notes and reminders, run the timer, put off and clear signals, control the music, and arrange the pages that phones show. If you turn on jobs from phones, it can request crew reviews on your computer.',
}

export const PAGES: PhonePage[] = [
  { id: 'today', name: 'Today', cards: ['next', 'timer', 'tasks', 'dates'] },
  { id: 'deck', name: 'Deck', cards: ['deck'] },
  { id: 'more', name: 'More', cards: ['signals', 'playing', 'notes', 'reminders', 'weather'] },
]

type Rec = Record<string, unknown>
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? v as Rec : {})
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')
const id = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 120 ? v : null)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const when = (v: unknown): v is number => num(v) && v >= 0 && v < 1e14
const day = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(v)
const share = (v: unknown): v is number => num(v) && v >= 0 && v <= 1
const color = (v: unknown, d: string) => (typeof v === 'string' && /^#[a-f\d]{6}$/i.test(v) ? v : d)
const rows = <T,>(v: unknown, max: number, f: (r: Rec) => T | null): T[] => (Array.isArray(v) ? v.slice(0, max).flatMap((x) => f(rec(x)) ?? []) : [])
const named = <T extends { id: string; title: string }>(r: Rec, more: Omit<T, 'id' | 'title'>) => { const i = id(r.id); return i && typeof r.title === 'string' ? { id: i, title: r.title.slice(0, 200), ...more } as T : null }
const KINDS = ['button', 'switch', 'slider', 'folder']
const DOING = ['busy', 'asks', 'ok', 'no']

/** An id that is there twice cannot safely say which button is meant, so neither is taken. */
export function cleanBoards(v: unknown): Hub['deck'] {
  const d = rec(v)
  const count = new Map<unknown, number>()
  for (const b of Array.isArray(d.boards) ? d.boards : []) for (const k of Array.isArray(rec(b).keys) ? rec(b).keys as unknown[] : []) { const i = rec(k).id; count.set(i, (count.get(i) ?? 0) + 1) }
  const boards = new Map<string, Board>()
  for (const b of rows(d.boards, 100, (r): Board | null => {
    const i = id(r.id)
    return i ? { id: i, name: str(r.name, 40), ...(id(r.parent) && { parent: id(r.parent)! }), keys: rows(r.keys, 60, (k): Key | null => {
      const kid = id(k.id)
      if (!kid || count.get(kid) !== 1 || !KINDS.includes(k.kind as string) || (k.kind === 'folder' && !id(k.to))) return null
      return { id: kid, kind: k.kind as Key['kind'], label: str(k.label, 40) || 'Untitled', icon: cleanIcon(k.icon, 'zap'), color: color(k.color, '#ffb454'), ...(k.kind === 'folder' && { to: id(k.to)! }) }
    }) } : null
  })) if (!boards.has(b.id)) boards.set(b.id, b)
  return { pages: (Array.isArray(d.pages) ? d.pages : []).slice(0, 30).filter((p): p is string => typeof p === 'string' && boards.has(p)), boards: [...boards.values()] }
}

export function cleanPages(v: unknown): PhonePage[] {
  const seen = new Set<string>()
  const pages = rows(v, 8, (r): PhonePage | null => {
    const i = id(r.id)
    if (!i || seen.has(i)) return null
    seen.add(i)
    return { id: i, name: str(r.name, 24) || 'Page', cards: [...new Set((Array.isArray(r.cards) ? r.cards : []).filter((c): c is CardType => typeof c === 'string' && Object.hasOwn(CARDS, c)))] }
  })
  return pages.length ? pages : PAGES
}

const CLEAN: { [K in Part]: (v: unknown) => Hub[K] } = {
  look: (v) => { const t = rec(v); return { bg: color(t.bg, '#04171c'), surface: color(t.surface, '#0d2b31'), ink: color(t.ink, '#eaf4f1'), accent: color(t.accent, '#ffc861'), dark: t.dark !== false, time24: t.time24 === true } },
  deck: cleanBoards,
  front: id,
  keys: (v) => Object.fromEntries(Object.entries(rec(v)).slice(0, 2000).flatMap(([k, x]): [string, KeyNow][] => {
    const r = rec(x)
    return id(k) && k !== '__proto__' ? [[k, { ...(typeof r.on === 'boolean' && { on: r.on }), ...(r.soft === true && { soft: true as const }), ...(share(r.value) && { value: r.value }), ...(r.mins === true && { mins: true as const }), ...(typeof r.text === 'string' && { text: r.text.slice(0, 80) }), ...(when(r.until) && { until: r.until }), ...(r.off === true && { off: true as const }), ...(DOING.includes(r.doing as string) && { doing: r.doing as Doing }) }]] : []
  })),
  tasks: (v) => rows(v, 200, (r) => named<Hub['tasks'][number]>(r, { done: r.done === true, ...(when(r.due) && { due: r.due }), ...(r.dueDay === true && { dueDay: true }), ...(day(r.day) && { day: r.day }) })),
  dates: (v) => rows(v, 100, (r) => (when(r.at) ? named<Hub['dates'][number]>(r, { at: r.at, kind: r.kind === 'event' ? 'event' : 'deadline', ...(when(r.end) && { end: r.end }), ...(r.allDay === true && { allDay: true }), ...(day(r.day) && { day: r.day }), ...(day(r.last) && { last: r.last }), ...(typeof r.from === 'string' && r.from && { from: r.from.slice(0, 40) }), ...(r.done === true && { done: true }), ...(typeof r.where === 'string' && r.where && { where: r.where.slice(0, 120) }) }) : null)),
  reminders: (v) => rows(v, 60, (r) => (when(r.at) ? named<Hub['reminders'][number]>(r, { at: r.at }) : null)),
  notes: (v) => rows(v, 40, (r) => (id(r.id) && typeof r.text === 'string' ? { id: r.id as string, text: r.text.slice(0, 4000) } : null)),
  timer: (v) => { const t = rec(v); return num(t.total) && t.total > 0 && (when(t.endsAt) || when(t.left)) ? { label: str(t.label, 80), total: t.total, ...(when(t.endsAt) ? { endsAt: t.endsAt } : { left: t.left as number }) } : null },
  signals: (v) => rows(v, 40, (r) => (when(r.ts) ? named<Hub['signals'][number]>(r, { source: str(r.source, 40), ts: r.ts, read: r.read === true, ...(typeof r.body === 'string' && r.body && { body: r.body.slice(0, 400) }), ...(r.urgent === true && { urgent: true }) }) : null)),
  playing: (v) => { const p = rec(v); return typeof p.title === 'string' && p.title ? { title: p.title.slice(0, 200), artist: str(p.artist, 200), app: str(p.app, 60), playing: p.playing === true } : null },
  weather: (v) => { const w = rec(v); return typeof w.temp === 'string' && w.temp ? { place: str(w.place, 60), temp: w.temp.slice(0, 12), text: str(w.text, 80), icon: cleanIcon(w.icon, 'cloud'), ...(when(w.at) && { at: w.at }) } : null },
  pages: cleanPages,
}
export const PARTS = Object.keys(CLEAN) as Part[]
export function cleanHub(v: unknown): Hub {
  const s = rec(v)
  const hub = Object.fromEntries(PARTS.map((p) => [p, CLEAN[p](s[p])])) as unknown as Hub
  // Only what is really there: a state for a key nobody was given would say that the key exists.
  const known = new Set(hub.deck.boards.flatMap((b) => b.keys.map((k) => k.id)))
  hub.keys = Object.fromEntries(Object.entries(hub.keys).filter(([k]) => known.has(k)))
  if (hub.front && !hub.deck.boards.some((b) => b.id === hub.front)) hub.front = null
  return hub
}
/** The parts that arrived, made safe. A part that did not arrive stays as it was. */
export const cleanParts = (v: unknown): Partial<Hub> => { const s = rec(v); return Object.fromEntries(PARTS.filter((p) => Object.hasOwn(s, p)).map((p) => [p, CLEAN[p](s[p])])) }

/** One change to the pages of the phone. Never the whole list, or two phones would undo what the other did. */
export type PageEdit = { id: string } & ({ to: 'add'; name: string } | { to: 'name'; name: string } | { to: 'earlier' } | { to: 'remove' } | { to: 'on' | 'off' | 'up' | 'down'; card: CardType })
export const MOST_PAGES = 4
export const move = <T,>(l: T[], i: number, by: number): T[] => { if (i < 0 || i + by < 0 || i + by >= l.length) return l; const n = [...l]; n.splice(i + by, 0, ...n.splice(i, 1)); return n }
function cleanEdit(v: unknown): PageEdit | null {
  const r = rec(v), i = id(r.id), to = r.to
  if (!i) return null
  if (to === 'earlier' || to === 'remove') return { id: i, to }
  if (to === 'add' || to === 'name') { const name = str(r.name, 24).replace(/\p{Bidi_Control}/gu, '').trim(); return name ? { id: i, to, name } : null }
  if (to === 'on' || to === 'off' || to === 'up' || to === 'down') return typeof r.card === 'string' && Object.hasOwn(CARDS, r.card) ? { id: i, to, card: r.card as CardType } : null
  return null
}
/** The pages as they are now with one change made to them. Null when it does not fit them any more. */
export function editPages(pages: PhonePage[], e: PageEdit): PhonePage[] | null {
  const at = pages.findIndex((p) => p.id === e.id)
  if (e.to === 'add') return at >= 0 ? pages : pages.length < MOST_PAGES ? [...pages, { id: e.id, name: e.name, cards: [] }] : null
  if (e.to === 'remove') return at < 0 ? pages : pages.length > 1 ? pages.filter((p) => p.id !== e.id) : null
  if (at < 0) return null
  if (e.to === 'earlier') return move(pages, at, -1)
  if (e.to === 'name') return pages.map((p) => (p.id === e.id ? { ...p, name: e.name } : p))
  const of = (c: CardType[]) => (e.to === 'on' ? (c.includes(e.card) ? c : [...c, e.card]) : e.to === 'off' ? c.filter((x) => x !== e.card) : move(c, c.indexOf(e.card), e.to === 'up' ? -1 : 1))
  return pages.map((p) => (p.id === e.id ? { ...p, cards: of(p.cards) } : p))
}

export const REVIEWS = { tasks: 'Review tasks', deadlines: 'Check deadlines', signals: 'Sum up signals' } as const
export type Verb =
  | { do: 'review'; job: keyof typeof REVIEWS }
  | { do: 'press'; id: string }
  | { do: 'slide'; id: string; value: number }
  | { do: 'task'; text: string }
  | { do: 'tick'; id: string; done: boolean }
  | { do: 'note'; text: string }
  | { do: 'remind'; text: string; at: number }
  | { do: 'timer'; minutes: number }
  | { do: 'stop' } | { do: 'pause' } | { do: 'resume' }
  | { do: 'done'; id: string } | { do: 'later'; id: string; minutes: number } | { do: 'read' }
  | { do: 'media'; cmd: 'toggle' | 'next' | 'previous' }
  | { do: 'page'; edit: PageEdit }

/** One thing a device may ask for, rebuilt. Anything else is nothing. */
export function cleanVerb(v: unknown): Verb | null {
  const r = rec(v)
  const i = id(r.id)
  const text = typeof r.text === 'string' ? r.text.replace(/\p{Bidi_Control}/gu, '').trim() : ''
  switch (r.do) {
    case 'press': case 'done': return i ? { do: r.do, id: i } : null
    case 'slide': return i && share(r.value) ? { do: 'slide', id: i, value: r.value } : null
    case 'review': return r.job === 'tasks' || r.job === 'deadlines' || r.job === 'signals' ? { do: 'review', job: r.job } : null
    case 'task': return text && text.length <= 200 ? { do: 'task', text } : null
    case 'tick': return i && typeof r.done === 'boolean' ? { do: 'tick', id: i, done: r.done } : null
    case 'note': return text && text.length <= 4000 ? { do: 'note', text } : null
    case 'remind': return text && text.length <= 200 && when(r.at) ? { do: 'remind', text, at: r.at } : null
    case 'timer': return num(r.minutes) && r.minutes > 0 && r.minutes <= 1440 ? { do: 'timer', minutes: r.minutes } : null
    case 'later': return i && num(r.minutes) && r.minutes >= 1 && r.minutes <= 10080 ? { do: 'later', id: i, minutes: r.minutes } : null
    case 'stop': case 'pause': case 'resume': case 'read': return { do: r.do }
    case 'media': return r.cmd === 'toggle' || r.cmd === 'next' || r.cmd === 'previous' ? { do: 'media', cmd: r.cmd } : null
    case 'page': { const edit = cleanEdit(r.edit); return edit && { do: 'page', edit } }
    default: return null
  }
}
/** A slider for a timer is two hours from end to end, in steps of five minutes. */
export const minutesAt = (v: number) => Math.round(v * 24) * 5
