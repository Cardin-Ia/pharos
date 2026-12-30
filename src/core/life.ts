import { dayKey, plusDays } from './numbers'
import type { CalEvent, Deadline, Task } from './types'

/** What the workspace, money and leisure widgets keep. Lists are rows with an id, books go by an id or a day. */
export interface Column { id: string; title: string; tint: number; /** What lands here is finished. */ done?: boolean }
export interface PStep { id: string; title: string; done: boolean; /** Ids of steps that come first. */ needs?: string[] }
export interface Project { id: string; title: string; tint: number; due?: string; note?: string; steps: PStep[]; createdAt: number }
export interface Track { id: string; title: string; from: number; to?: number; tint: number }
export interface Entry { id: string; title: string }
export interface Snippet { id: string; title: string; text: string; tint: number }
export interface Fish { id: string; title: string; kind: number; tint: number }
export interface Meal { id: string; title: string; day: string; at: MealTime }
export interface Sub { id: string; title: string; price: number; every: Every; next: string; tint: number }
export interface Money { id: string; title: string; day: string; amount: number; kind: string }
export interface Book { id: string; title: string; by?: string; state: Shelf; page?: number; pages?: number; stars?: number; tint: number }
export interface Media { id: string; title: string; kind: 'movie' | 'show' | 'game'; state: Shelf; stars?: number; tint: number }
export interface Parcel { id: string; title: string; carrier: CarrierId; number: string; state: ParcelState; eta?: string }
export interface Milestone { id: string; title: string; day: string; tint: number; note?: string }
export interface Meeting { prep?: string; notes?: string; title?: string; at?: number }
export interface Mood { n: number; note?: string }
/** Minutes after midnight. */
export interface Sleep { from: number; to: number; how?: number }

export const MEALS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' } as const
export type MealTime = keyof typeof MEALS
export const EVERY = { week: 'Week', month: 'Month', quarter: 'Quarter', year: 'Year' } as const
export type Every = keyof typeof EVERY
export const SHELF = { want: 'Up next', now: 'Now', done: 'Finished' } as const
export type Shelf = keyof typeof SHELF
export const PARCEL = { ordered: 'Ordered', moving: 'On its way', out: 'Out today', here: 'Arrived' } as const
export type ParcelState = keyof typeof PARCEL
const link = (a: string) => (n: string) => a + encodeURIComponent(n)
export const CARRIERS = {
  ups: { name: 'UPS', url: link('https://www.ups.com/track?tracknum=') },
  usps: { name: 'USPS', url: link('https://tools.usps.com/go/TrackConfirmAction?tLabels=') },
  fedex: { name: 'FedEx', url: link('https://www.fedex.com/fedextrack/?trknbr=') },
  dhl: { name: 'DHL', url: link('https://www.dhl.com/us-en/home/tracking.html?tracking-id=') },
  dpd: { name: 'DPD', url: link('https://track.dpd.co.uk/parcels/') },
  royal: { name: 'Royal Mail', url: link('https://www.royalmail.com/track-your-item#/tracking-results/') },
  other: { name: 'Another carrier', url: link('https://parcelsapp.com/en/tracking/') },
} as const
export type CarrierId = keyof typeof CARRIERS
/** Best guess from the shape of the number. */
export const carrierOf = (n: string): CarrierId => { const x = n.replace(/\s/g, '').toUpperCase(); return /^1Z[0-9A-Z]{16}$/.test(x) ? 'ups' : /^[A-Z]{2}\d{9}GB$/.test(x) ? 'royal' : /^9[2-5]\d{18,20}$/.test(x) || /^[A-Z]{2}\d{9}US$/.test(x) ? 'usps' : /^(\d{12}|\d{15})$/.test(x) ? 'fedex' : /^\d{10}$/.test(x) ? 'dhl' : /^\d{14}$/.test(x) ? 'dpd' : 'other' }

export interface LifeData {
  columns: Column[]; projects: Project[]; tracks: Track[]; wheel: Entry[]; snippets: Snippet[]; fish: Fish[]; meals: Meal[]; subs: Sub[]
  money: Money[]; books: Book[]; backlog: Media[]; parcels: Parcel[]; milestones: Milestone[]
  /** By the id of a task: its column, its corner of the matrix, and how many minutes it should take. */
  cards: Record<string, string>; quads: Record<string, number>; sizes: Record<string, number>
  meetings: Record<string, Meeting>; moods: Record<string, Mood>; sleeps: Record<string, Sleep>; journal: Record<string, string>
  /** Loudness of each sound in the mixer, 0 to 1. */
  mix: Record<string, number>
  bed: { from: number; to: number }
  fedAt: number
}
export const COLUMNS: Column[] = [{ id: 'todo', title: 'To do', tint: 0 }, { id: 'doing', title: 'Doing', tint: 3 }, { id: 'done', title: 'Done', tint: 2, done: true }]
export const EMPTY_LIFE: LifeData = {
  columns: COLUMNS, projects: [], tracks: [], wheel: [], snippets: [], fish: [{ id: 'f1', title: 'Sol', kind: 0, tint: 1 }, { id: 'f2', title: 'Luna', kind: 1, tint: 0 }, { id: 'f3', title: 'Dot', kind: 2, tint: 3 }], meals: [], subs: [],
  money: [], books: [], backlog: [], parcels: [], milestones: [], cards: {}, quads: {}, sizes: {}, meetings: {}, moods: {}, sleeps: {}, journal: {}, mix: {}, bed: { from: 1380, to: 420 }, fedAt: 0,
}

/* What a file may hold. */
type Test = (v: any) => boolean
const str = (max: number): Test => (v) => typeof v === 'string' && v.length <= max
const name: Test = (v) => typeof v === 'string' && !!v.trim() && v.length <= 300
const num = (lo: number, hi: number): Test => (v) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
const whole = (lo: number, hi: number): Test => (v) => Number.isInteger(v) && v >= lo && v <= hi
const of = (o: object): Test => (v) => typeof v === 'string' && Object.hasOwn(o, v)
const day: Test = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00`))
const time = num(0, 8.64e15)
const flag: Test = (v) => typeof v === 'boolean'
const tint = whole(0, 5)
/** Fields with a question mark may be missing. */
type Shape = Record<string, Test>
type ListName = { [K in keyof LifeData]: LifeData[K] extends { id: string }[] ? K : never }[keyof LifeData]
export const LIFE_LISTS: Record<ListName, { one: string; many?: string; shape: Shape }> = {
  columns: { one: 'board column', shape: { title: name, tint, 'done?': flag } },
  projects: { one: 'project', shape: { title: name, tint, 'due?': day, 'note?': str(20_000), createdAt: time } },
  tracks: { one: 'tracked time', many: 'tracked times', shape: { title: str(300), from: time, 'to?': time, tint } },
  wheel: { one: 'wheel entry', many: 'wheel entries', shape: { title: name } },
  snippets: { one: 'snippet', shape: { title: name, text: str(100_000), tint } },
  fish: { one: 'fish', many: 'fish', shape: { title: name, kind: whole(0, 3), tint } },
  meals: { one: 'meal', shape: { title: name, day, at: of(MEALS) } },
  subs: { one: 'subscription', shape: { title: name, price: num(0, 1e7), every: of(EVERY), next: day, tint } },
  money: { one: 'money entry', many: 'money entries', shape: { title: name, day, amount: num(-1e9, 1e9), kind: str(40) } },
  books: { one: 'book', shape: { title: name, 'by?': str(200), state: of(SHELF), 'page?': whole(0, 1e5), 'pages?': whole(1, 1e5), 'stars?': whole(1, 5), tint } },
  backlog: { one: 'movie or game', many: 'movies, shows and games', shape: { title: name, kind: (v) => v === 'movie' || v === 'show' || v === 'game', state: of(SHELF), 'stars?': whole(1, 5), tint } },
  parcels: { one: 'package', shape: { title: name, carrier: of(CARRIERS), number: str(60), state: of(PARCEL), 'eta?': day } },
  milestones: { one: 'milestone', shape: { title: name, day, tint, 'note?': str(2000) } },
}
const minute = whole(0, 1439)
const LIFE_BOOKS: { [K in keyof LifeData]?: { one: string; many?: string; key: Test; value: Test | Shape } } = {
  cards: { one: 'card on the board', many: 'cards on the board', key: str(80), value: str(80) },
  quads: { one: 'sorted task', key: str(80), value: whole(1, 4) },
  sizes: { one: 'estimate', key: str(80), value: whole(5, 6000) },
  meetings: { one: 'meeting page', key: str(500), value: { 'prep?': str(50_000), 'notes?': str(200_000), 'title?': str(500), 'at?': time } },
  moods: { one: 'mood', key: day, value: { n: whole(1, 5), 'note?': str(2000) } },
  sleeps: { one: 'night', key: day, value: { from: minute, to: minute, 'how?': whole(1, 5) } },
  journal: { one: 'journal page', key: day, value: str(200_000) },
  mix: { one: 'sound level', key: str(20), value: num(0, 1) },
}
const MOST = 20_000
const plain = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
function shaped(o: unknown, shape: Shape): Record<string, unknown> | null {
  if (!plain(o)) return null
  const out: Record<string, unknown> = {}
  for (const [k, ok] of Object.entries(shape)) {
    const f = k.replace('?', '')
    if (Object.hasOwn(o, f) && ok(o[f])) out[f] = o[f]
    else if (f === k) return null
  }
  return out
}
/** Rebuilds what a file holds, one known field at a time. `has` says in words what there is. */
export function cleanLife(x: unknown, uid: () => string): { life: Partial<LifeData>; lost: number; has: { n: number; one: string; many?: string }[] } {
  const life: Record<string, unknown> = {}
  const has: { n: number; one: string; many?: string }[] = []
  let lost = 0
  if (!plain(x)) return { life, lost, has }
  const okId = (v: unknown): v is string => typeof v === 'string' && /^[\w-]{1,80}$/.test(v)
  for (const [k, { shape, one, many }] of Object.entries(LIFE_LISTS)) {
    if (!Object.hasOwn(x, k) || !Array.isArray(x[k])) continue
    const seen = new Set<string>()
    const rows = (x[k] as unknown[]).slice(0, MOST).flatMap((o) => {
      const r = shaped(o, shape)
      if (!r) { lost++; return [] }
      const given = (o as { id?: unknown }).id
      const id = okId(given) && !seen.has(given) ? given : uid()
      seen.add(id)
      if (k === 'projects') r.steps = cleanSteps((o as { steps?: unknown }).steps, uid)
      return [{ id, ...r }]
    })
    if (rows.length) { life[k] = rows; if (k !== 'columns' && k !== 'fish') has.push({ n: rows.length, one, many }) }
  }
  for (const [k, { key, value, one, many }] of Object.entries(LIFE_BOOKS)) {
    if (!Object.hasOwn(x, k) || !plain(x[k])) continue
    const rows = Object.entries(x[k]).slice(0, MOST).flatMap(([id, v]): [string, unknown][] => {
      const r = id !== '__proto__' && key(id) ? (typeof value === 'function' ? (value(v) ? v : null) : shaped(v, value)) : null
      if (r === null) { lost++; return [] }
      return [[id, r]]
    })
    if (rows.length) { life[k] = Object.fromEntries(rows); has.push({ n: rows.length, one, many }) }
  }
  const bed = shaped(x.bed, { from: minute, to: minute })
  if (bed) life.bed = bed
  return { life, lost, has }
}
function cleanSteps(x: unknown, uid: () => string): PStep[] {
  const seen = new Set<string>()
  const steps = (Array.isArray(x) ? x : []).slice(0, 500).flatMap((o): PStep[] => {
    const r = shaped(o, { title: name, done: flag })
    if (!r) return []
    const id = typeof o.id === 'string' && /^[\w-]{1,80}$/.test(o.id) && !seen.has(o.id) ? o.id : uid()
    seen.add(id)
    return [{ id, title: r.title as string, done: r.done as boolean, ...(Array.isArray(o.needs) && { needs: o.needs.filter((n: unknown) => typeof n === 'string') }) }]
  })
  // A step can only wait for one that is there, and never for itself round a corner.
  return steps.map((s) => { const needs = s.needs?.filter((n) => mayNeed(steps, s.id, n)); const { needs: _, ...rest } = s; return needs?.length ? { ...rest, needs } : rest })
}

/* Projects */
/** Whether `id` can wait for `on` without the two waiting for each other. */
export function mayNeed(steps: PStep[], id: string, on: string): boolean {
  if (id === on || !steps.some((s) => s.id === on)) return false
  const seen = new Set<string>()
  const walk = (x: string): boolean => { if (x === id) return false; if (seen.has(x)) return true; seen.add(x); return (steps.find((s) => s.id === x)?.needs ?? []).every(walk) }
  return walk(on)
}
export const waitsFor = (p: Project, s: PStep) => (s.done ? [] : (s.needs ?? []).flatMap((n) => p.steps.find((x) => x.id === n && !x.done) ?? []))
export const partDone = (p: Project) => (p.steps.length ? p.steps.filter((s) => s.done).length / p.steps.length : 0)

/* Tasks */
/** The column a task is in. Finished ones belong in the column for that. */
export function columnOf(t: Task, cards: LifeData['cards'], columns: Column[]): string {
  const own = columns.find((c) => c.id === cards[t.id])
  const end = columns.find((c) => c.done)
  if (t.done && end) return own?.done ? own.id : end.id
  return own && !own.done ? own.id : (columns.find((c) => !c.done) ?? columns[0])!.id
}
/** 1 do now, 2 plan, 3 quick or hand over, 4 later. Until somebody sorts it, the date decides. */
export const quadOf = (t: Task, quads: LifeData['quads'], now: number) => quads[t.id] ?? (t.due && t.due < plusDays(now, 3) ? 1 : t.due ? 2 : 4)
/** The same task on another day. A time that was set stays, one without a time stays without. */
export function onDay(t: Pick<Task, 'due' | 'dueDay'>, day: string): { due: number; dueDay?: boolean } {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const was = t.due && !t.dueDay ? new Date(t.due) : null
  return { due: new Date(y, m - 1, d, was?.getHours() ?? 9, was?.getMinutes() ?? 0).getTime(), dueDay: !was || undefined }
}

export interface Load { day: string; t: number; tasks: number; deadlines: number; events: number; minutes: number }
/** Minutes that each coming day already holds. A deadline spreads its work over the days before it. */
export function workload(o: { tasks: Task[]; deadlines: Deadline[]; events: CalEvent[]; sizes: Record<string, number>; now: number; days: number; each: number }): Load[] {
  const from = plusDays(o.now, 0)
  const out = Array.from({ length: o.days }, (_, i): Load => { const t = plusDays(from, i); return { day: dayKey(t), t, tasks: 0, deadlines: 0, events: 0, minutes: 0 } })
  const at = (t: number) => out.find((d) => d.t <= t && t < plusDays(d.t, 1))
  for (const t of o.tasks) if (!t.done && t.due) { const d = t.due < from ? out[0] : at(t.due); if (d) { d.tasks++; d.minutes += o.sizes[t.id] ?? o.each } }
  for (const d of o.deadlines) if (!d.doneAt && d.at >= o.now) {
    const row = at(d.at); if (row) row.deadlines++
    const days = Math.max(1, Math.min(5, Math.round((plusDays(d.at, 0) - from) / 86400e3) + 1))
    for (let i = 0; i < days; i++) { const r = at(plusDays(d.at, -i)); if (r) r.minutes += (o.sizes[d.id] ?? o.each * 4) / days }
  }
  for (const e of o.events) if (!e.allDay) for (const d of out) { const m = Math.min(e.end, plusDays(d.t, 1)) - Math.max(e.start, d.t, o.now); if (m > 0) { d.events++; d.minutes += m / 60e3 } }
  for (const d of out) d.minutes = Math.round(d.minutes)
  return out
}

/* Money */
export const perMonth = (s: Pick<Sub, 'price' | 'every'>) => s.price * { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 }[s.every]
/** The next time it renews. A date that has passed moves on by itself, and the 31st stays the end of the month. */
export function nextRenewal(s: Pick<Sub, 'next' | 'every'>, now: number): string {
  const today = dayKey(now)
  const [y, m, d] = s.next.split('-').map(Number) as [number, number, number]
  let day = s.next
  for (let i = 1; day < today && i < 6000; i++) {
    if (s.every === 'week') { day = dayKey(new Date(y, m - 1, d + 7 * i)); continue }
    const add = i * { month: 1, quarter: 3, year: 12 }[s.every]
    day = dayKey(new Date(y, m - 1 + add, Math.min(d, new Date(y, m + add, 0).getDate())))
  }
  return day
}
export function moneyIn(list: Money[], month: string) {
  const here = list.filter((m) => m.day.startsWith(month))
  const kinds = new Map<string, number>()
  for (const m of here) if (m.amount < 0) kinds.set(m.kind || 'Other', (kinds.get(m.kind || 'Other') ?? 0) - m.amount)
  return { list: here, came: here.reduce((a, m) => a + Math.max(0, m.amount), 0), went: here.reduce((a, m) => a - Math.min(0, m.amount), 0), kinds: [...kinds].sort((a, b) => b[1] - a[1]) }
}
/** What this period comes to if it goes on as it has. The last week counts double, as habits change. */
export function forecast(days: number[], left: number) {
  const spent = days.reduce((a, b) => a + b, 0)
  if (!days.length) return { spent: 0, rate: 0, end: 0 }
  const weigh = days.map((_, i) => (i >= days.length - 7 ? 2 : 1))
  const rate = days.reduce((a, d, i) => a + d * weigh[i]!, 0) / weigh.reduce((a, b) => a + b, 0)
  return { spent, rate, end: spent + rate * left }
}

/* Nights */
export const nightLong = (s: Pick<Sleep, 'from' | 'to'>) => (s.to - s.from + 1440) % 1440

/* Garden */
/** The same session always grows the same kind. */
export const plantOf = (at: number) => (Math.imul(Math.floor(at / 1000) ^ 0x5bd1, 2654435761) >>> 16) % 5
export interface Plant { kind: number; grown: number; at: number; minutes: number; label?: string }
/** One plant for each focus session, the newest first. Longer sessions grow bigger ones. */
export const garden = (log: { at: number; minutes: number; label?: string }[], from: number): Plant[] =>
  log.filter((f) => f.at >= from && f.minutes >= 5).sort((a, b) => b.at - a.at).map((f) => ({ kind: plantOf(f.at), grown: Math.min(1, 0.35 + f.minutes / 75), at: f.at, minutes: f.minutes, label: f.label }))
