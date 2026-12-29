import type { Capture } from './capture'
import { parseWhen, unclear } from './capture'
import { doneTasks, focusDays, streaks, type Kept } from './numbers'
import type { CalEvent, Deadline, Task } from './types'
import { describeWeather, type Weather } from './weather'
import { clockText, daysTo, dueText } from './when'

/** A question the command bar can answer from what is on this device. */
export type Ask =
  | { kind: 'weather'; day: number }
  | { kind: 'due'; from: number; to: number; label: string; late?: true }
  | { kind: 'agenda'; from: number; to: number; label: string }
  | { kind: 'focus'; from: number; to: number; label: string }
  | { kind: 'done'; from: number; label: string }
  | { kind: 'streak' }

const FILLER = new Set('a an and any anything are at be can check coming do does for get give have having how i in is it left like list look me my next of on out outside s show tell the there things to today tomorrow tonight up upcoming week weekend what whats when whens will now this that all still else happening going day'.split(' '))
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const WEATHER = ['weather', 'forecast', 'temperature']
const WEATHERY = ['rain', 'raining', 'snow', 'snowing', 'umbrella', 'hot', 'cold', 'warm', 'windy', 'sunny', 'jacket', 'coat', 'need']
const DUE = ['due', 'deadline', 'deadlines', 'task', 'tasks', 'todo', 'todos', 'homework', 'assignments', 'overdue']
const AGENDA = ['calendar', 'agenda', 'schedule', 'event', 'events', 'meeting', 'meetings', 'class', 'classes', 'plans']
const FOCUS = ['focus', 'focused', 'long', 'much', 'time', 'minutes', 'did', 'spend', 'spent', 'focusing', 'studied', 'study']
/** Words that only make sense when asking about something that is over. */
const PAST = ['yesterday', 'last', 'month']

const DONE = ['finish', 'finished', 'complete', 'completed', 'done', 'task', 'tasks', 'many', 'did', 'done', 'get']

const words = (s: string) => s.toLowerCase().replace(/\bto[- ]do(s?)\b/g, 'todo$1').replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean)
const QUESTION = /^(what|whats|when|whens|how|hows|who|where|why|is|are|am|does|did)\b/
// "do i", "will it" and "show me" ask something. "do laundry", "will call Sam" and "show slides" are things to get done.
const ASKS = /^(?:do (?:i|we|you|they)|(?:can|could|will|would|should) (?:i|we|you|it|he|she|they|there|the|my)|(?:show|tell) (?:me|us))\b/
/** Starts like a question or ends like one, so it is not something to write down. */
export const isQuestion = (s: string) => /\?\s*$/.test(s) || QUESTION.test(words(s)[0] ?? '') || ASKS.test(words(s).join(' '))

const day0 = (now: Date, plus = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + plus).getTime()
/** The stretch of time that was asked about, or null when none was named. */
function span(w: string[], now: Date): { from: number; to: number; label: string } | null {
  const wd = DAYS.findIndex((d) => w.some((x) => x.length >= 3 && d.startsWith(x)))
  if (w.includes('today') || w.includes('tonight')) return { from: day0(now), to: day0(now, 1), label: 'today' }
  if (w.includes('tomorrow')) return { from: day0(now, 1), to: day0(now, 2), label: 'tomorrow' }
  if (wd >= 0) { const n = (wd - now.getDay() + 7) % 7 || 7; return { from: day0(now, n), to: day0(now, n + 1), label: `on ${DAYS[wd]![0]!.toUpperCase()}${DAYS[wd]!.slice(1)}` } }
  if (w.includes('weekend')) { const n = (6 - now.getDay() + 7) % 7; const back = now.getDay() === 0 ? -1 : n; return { from: day0(now, back), to: day0(now, back + 2), label: 'this weekend' } }
  if (w.includes('week')) return w.includes('next')
    ? { from: day0(now, 8 - (now.getDay() || 7)), to: day0(now, 15 - (now.getDay() || 7)), label: 'next week' }
    : { from: day0(now), to: day0(now, 7), label: 'in the next 7 days' }
  return null
}

/** The stretch of the past that a question about focus means. Null when it names none that is known, or more than one. */
function past(w: string[], now: Date): { from: number; to: number; label: string } | null {
  const days = DAYS.flatMap((d, i) => (w.some((x) => x.length >= 3 && d.startsWith(x)) ? [i] : []))
  const named = w.filter((x) => /^(today|tonight|yesterday|tomorrow|weekend|week|month)$/.test(x))
  if (days.length + new Set(named).size > 1 || w.includes('next')) return null
  const last = w.includes('last')
  const monday = 1 - (now.getDay() || 7)
  if (days.length) {
    // The one that is over: asked on a Monday, "monday" is a week ago. The date in the answer tells which.
    const from = day0(now, -((now.getDay() - days[0]! + 7) % 7 || 7))
    return { from, to: day0(new Date(from), 1), label: `on ${new Date(from).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}` }
  }
  switch (named[0]) {
    case undefined: return last ? null : { from: day0(now), to: day0(now, 1), label: 'today' }
    case 'today': case 'tonight': return { from: day0(now), to: day0(now, 1), label: 'today' }
    case 'yesterday': return { from: day0(now, -1), to: day0(now), label: 'yesterday' }
    case 'week': return last ? { from: day0(now, monday - 7), to: day0(now, monday), label: 'last week' } : { from: day0(now, -6), to: day0(now, 1), label: 'in the last 7 days' }
    case 'month': return { from: new Date(now.getFullYear(), now.getMonth() - (last ? 1 : 0), 1).getTime(), to: last ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() : day0(now, 1), label: last ? 'last month' : 'this month' }
    default: return null
  }
}

/**
 * Tells a question from a thing to write down. One key word is enough when every other word is small talk,
 * as in "what is due". Any word it does not know, like "essay", means it was not this question.
 */
export function parseAsk(input: string, now = new Date()): Ask | null {
  const w = words(input)
  if (!w.length || w.length > 14 || (w[0] === 'do' && !isQuestion(input))) return null
  const only = (...keys: string[][]) => w.every((x) => FILLER.has(x) || keys.some((k) => k.includes(x)) || DAYS.some((d) => x.length >= 3 && d.startsWith(x)))
  const has = (keys: string[]) => w.some((x) => keys.includes(x))
  const when = span(w, now)
  const all = { from: day0(now), to: Infinity, label: '' }
  if (has(WEATHER) ? only(WEATHER, WEATHERY) || isQuestion(input) : has(WEATHERY.slice(0, -1)) && only(WEATHERY) && isQuestion(input)) {
    return { kind: 'weather', day: when ? Math.max(0, daysTo(when.from, now.getTime())) : 0 }
  }
  // Without a question, "focus friday" is a plan.
  if (has(['focus', 'focused', 'focusing', 'studied']) && only(FOCUS, PAST) && (isQuestion(input) || has(['today', 'tonight', 'week', 'month', 'yesterday']))) {
    const p = past(w, now)
    return p && { kind: 'focus', ...p }
  }
  if (has(['streak']) && only(['streak', 'focus', 'long', 'current'])) return { kind: 'streak' }
  if (has(['finish', 'finished', 'completed', 'complete']) && only(DONE) || (w.includes('many') && has(['done']) && only(DONE))) return w.includes('week') ? { kind: 'done', from: day0(now, -6), label: 'in the last 7 days' } : when && !w.includes('today') ? null : { kind: 'done', from: day0(now), label: 'today' }
  if (has(DUE) && only(DUE)) return { kind: 'due', ...(when ?? all), ...(w.includes('overdue') && { late: true as const }) }
  if (has(AGENDA) && only(AGENDA)) return { kind: 'agenda', ...(when ?? { from: day0(now), to: day0(now, 1), label: 'today' }) }
  // "what do i have today", "what is next", "what's on tomorrow"
  if (isQuestion(input) && only() && (when || has(['next', 'coming', 'upcoming', 'happening'])) && w[0]!.startsWith('what')) return { kind: 'agenda', ...(when ?? { from: day0(now), to: day0(now, 7), label: 'in the next 7 days' }) }
  return null
}

export interface Reply { title: string; lines: string[]; /** The widget that shows more of it. */ widget: string }

export interface Facts { tasks: Task[]; deadlines: Deadline[]; events: CalEvent[] | null; focusLog: { at: number; minutes: number }[]; h24: boolean }

const MOST = 6
const some = (all: string[]) => (all.length > MOST ? [...all.slice(0, MOST), `and ${all.length - MOST} more`] : all)

export function answerDue(a: Extract<Ask, { kind: 'due' }>, f: Facts, now: number): Reply {
  const items = [
    ...f.tasks.filter((t) => !t.done && t.due).map((t) => ({ title: t.title, at: t.due!, allDay: t.dueDay })),
    ...f.deadlines.filter((d) => !d.doneAt).map((d) => ({ title: d.title, at: d.at, allDay: false })),
  ].sort((x, y) => x.at - y.at)
  const late = a.from <= now ? items.filter((x) => (x.allDay ? daysTo(x.at, now) < 0 : x.at < now) && now - x.at < 30 * 86400e3 && f.tasks.some((t) => t.title === x.title && t.due === x.at)) : []
  const list = a.late ? [] : items.filter((x) => !late.includes(x) && x.at >= (a.from <= now ? (x.allDay ? a.from : now) : a.from) && x.at < a.to)
  const loose = f.tasks.filter((t) => !t.done && !t.due).length
  const say = (x: (typeof items)[number]) => `${x.title}: ${dueText(x.at, now, { h24: f.h24, allDay: x.allDay })}`
  const n = list.length
  return {
    widget: 'deadlines',
    title: n || late.length ? [n && `${n} thing${n === 1 ? '' : 's'} due${a.label && ` ${a.label}`}`, late.length && `${late.length} late`].filter(Boolean).join(', ') : a.late ? 'Nothing is late' : `Nothing due${a.label ? ` ${a.label}` : ''}`,
    lines: [...some([...late.map((x) => `Late. ${say(x)}`), ...list.map(say)]), ...(loose && !a.late ? [`${loose} open task${loose === 1 ? ' has' : 's have'} no date.`] : [])],
  }
}

export function answerAgenda(a: Extract<Ask, { kind: 'agenda' }>, f: Facts, now: number, feed: { busy?: boolean; error?: string | null } = {}): Reply {
  const due = answerDue({ ...a, kind: 'due' }, { ...f, tasks: f.tasks.filter((t) => t.due) }, now)
  const events = (f.events ?? []).filter((e) => e.end > Math.max(now, a.from) && e.start < a.to).sort((x, y) => x.start - y.start)
  const lines = events.map((e) => `${e.title}: ${e.start <= now && !e.allDay ? 'on now' : dueText(Math.max(e.start, e.allDay ? a.from : 0), now, { h24: f.h24, allDay: e.allDay })}${e.location ? `, ${e.location}` : ''}`)
  const title = events.length ? `${events.length} event${events.length === 1 ? '' : 's'} ${a.label}` : f.events ? `No events ${a.label}` : feed.error || (feed.busy ? 'Looking at your calendar' : 'No calendar is connected')
  return { widget: 'calendar', title, lines: [...some(lines), ...(/^Nothing/.test(due.title) ? [] : [`${due.title}.`])] }
}

export function answerFocus(a: Extract<Ask, { kind: 'focus' }>, f: Facts): Reply {
  const list = f.focusLog.filter((x) => x.at >= a.from && x.at < a.to)
  const min = list.reduce((n, x) => n + x.minutes, 0)
  const h = Math.floor(min / 60)
  const today = a.label === 'today'
  const first = f.focusLog.reduce((n, x) => Math.min(n, x.at), Infinity)
  // Before the first block nothing was counted, which is not the same as none.
  const since = !today && first < Infinity && day0(new Date(first)) > a.from ? [`The first block here is from ${new Date(first).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}.`] : []
  if (since.length && first >= a.to) return { widget: 'focus', title: `Focus ${a.label} was not counted`, lines: since }
  return {
    widget: 'focus',
    title: min ? `${h ? `${h} h ` : ''}${min % 60 || !h ? `${min % 60} min ` : ''}of focus ${a.label}` : today ? 'No focus today yet' : first < Infinity ? `No focus ${a.label}` : 'No focus was counted yet',
    lines: [...(list.length ? [`${list.length} session${list.length === 1 ? '' : 's'} finished.`] : today || first === Infinity ? ['Type "focus 25" to start one.'] : []), ...since],
  }
}

export function answerDone(a: Extract<Ask, { kind: 'done' }>, k: Kept): Reply {
  const list = doneTasks(k).filter((t) => t.at >= a.from).sort((x, y) => y.at - x.at)
  return { widget: 'tasks', title: list.length ? `${list.length} task${list.length === 1 ? '' : 's'} finished ${a.label}` : `No tasks finished ${a.label}${a.label === 'today' ? ' yet' : ''}`, lines: some(list.map((t) => t.title)) }
}
export function answerStreak(k: Kept, now: number): Reply {
  const s = streaks(focusDays(k), now)
  return { widget: 'streak', title: s.now ? `${s.now} day${s.now === 1 ? '' : 's'} in a row with focus` : 'No focus streak right now', lines: [s.best ? `Your best is ${s.best} day${s.best === 1 ? '' : 's'}.` : 'One finished focus block starts it.'] }
}

/** What to offer for words that are neither a command nor a question. Nothing is made until one is picked. */
export function maybes(input: string, now = new Date()): Capture[] {
  const s = input.trim()
  if (s.length < 3) return []
  // A reminder that could not be read as it was said must not come back here with half of it left out.
  if (unclear(s, now)) return [{ kind: 'task', title: s.replace(/^.*?\b(?:remind(?:\s+me)?(?:\s+to)?|reminder)[:\s]\s*/i, '') }, { kind: 'note', text: s }]
  const w = parseWhen(s, now)
  if (isQuestion(s)) return [{ kind: 'note', text: s }]
  return [
    ...(w?.rest ? [{ kind: 'reminder', title: w.rest, at: w.at, priority: 'high' } as const] : []),
    { kind: 'task', title: w?.rest || s, ...(w?.rest && { due: w.at, ...(!w.timed && { dueDay: true }) }) },
    ...(w?.rest ? [{ kind: 'deadline', title: w.rest, at: w.at } as const] : []),
    { kind: 'note', text: s },
  ]
}

export function answerWeather(a: Extract<Ask, { kind: 'weather' }>, w: Weather, o: { place: string; celsius: boolean; h24?: boolean }): Reply {
  const t = (c: number) => `${Math.round(o.celsius ? c : c * 1.8 + 32)}°`
  const where = o.place && o.place !== 'Here' ? ` in ${o.place}` : ''
  if (!a.day) {
    const wet = w.hours.slice(0, 18).find((h) => h.rain >= 40)
    return {
      widget: 'weather', title: `${t(w.now.temp)} and ${describeWeather(w.now.code).text.toLowerCase()}${where}`,
      lines: [`${t(w.today.lo)} to ${t(w.today.hi)} today.`, wet ? `${wet.rain}% chance of rain around ${clockText(wet.at, o.h24)}.` : 'No rain likely in the next 18 hours.'],
    }
  }
  const d = w.days[a.day]
  if (!d) return { widget: 'weather', title: 'That is further ahead than the forecast goes', lines: [`It covers ${w.days.length} days.`] }
  const name = a.day === 1 ? 'Tomorrow' : new Date(`${d.day}T12:00`).toLocaleDateString(undefined, { weekday: 'long' })
  return { widget: 'weather', title: `${name}: ${describeWeather(d.code).text.toLowerCase()}, ${t(d.lo)} to ${t(d.hi)}${where}`, lines: [`${d.rain}% chance of rain.`] }
}
