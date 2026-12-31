import { inQuietHours } from '../core/notify'
import { dayKey, doneDeadlines, doneTasks, focusDays, hoursText, plusDays, streaks } from '../core/numbers'
import type { About, CalEvent, Deadline, DoneEntry, Notif, Priority, Reminder, Task } from '../core/types'
import type { Weather } from '../core/weather'
import { clockText, dueText } from '../core/when'
import type { FocusEntry, Timer } from '../store/data'
import type { WidgetType } from '../store/layout'
import type { Act } from './brain'
import { hushed, type Chat, type Memory, type TalkSetting } from './habits'
import type { Situation, Values } from './lines'

/** Works out what is worth saying. Only from what it is given: nothing in here reads a clock, a store or a page, and nothing is made up. */

/** Same shape as a feed in store/live. No data and an empty error means it was never connected. */
export interface Source<T> { data: T | null; error: string | null; okAt?: number }
export interface Facts {
  now: number
  name?: string
  h24?: boolean
  celsius?: boolean
  tasks: Task[]
  deadlines: Deadline[]
  reminders: Reminder[]
  focusLog: FocusEntry[]
  doneLog?: DoneEntry[]
  timer: Timer | null
  /** Everything on the list of signals, in any order. */
  signals: Notif[]
  /** Leave one out when this device cannot have it at all, like mail in a browser. */
  calendar?: Source<{ events: CalEvent[]; from: number; to: number }>
  /** Classes, and what connections and applications add. */
  also?: { events: CalEvent[]; due: { title: string; at: number; day: boolean; widget: WidgetType }[] }
  weather?: Source<Weather>
  mail?: Source<{ unread: boolean }[]>
  github?: Source<{ login: string; unread: number | null; unreadMore?: boolean }>
  media?: Source<{ title: string; artist: string; playing: boolean } | null>
  /** When somebody sat down here, and when they were here before that. Null for the very first time. */
  visit?: { from: number; before: number | null }
  /** When the buddy was last poked, moved or answered. */
  touchedAt?: number
  /** Do not disturb or quiet hours, as quietNow in core/notify sees it. */
  quiet: boolean
}

export { TALK, hushed, newMemory, type Chat, type Memory, type TalkSetting } from './habits'

export interface Line { text: string; widget?: WidgetType }
export interface Thought {
  situation: Situation
  values: Values
  /** The same key is only ever said once. */
  key: string
  urgency: Priority
  /** The person put this here themselves: a deadline, a reminder, an event. */
  own?: boolean
  /** The widget worth walking to, if it is on the page. */
  widget?: WidgetType
  about?: About
  /** The signal that says the same thing. When its card is on screen, this belongs with it. */
  signal?: string
  /** For the briefing and the wrap-up: what to say after the first words. */
  more?: Line[]
}

/** What the body does along with the words. `cheer` is one of CHEERS in the brain, null means it just talks. */
export const PLAY: Record<Situation, Act | 'cheer' | null> = {
  helloMorning: 'wakeup', helloAfternoon: 'wave', helloEvening: 'wave', helloNight: 'sleepy', back: 'wave', poked: null, pokedLots: null, ignored: 'sulk', dragged: null, dropped: null,
  taskDone: 'cheer', allDone: 'cheer', deadlineNear: 'worry', deadlineDone: 'proud', overdue: 'worry', eventSoon: 'point', reminderRang: 'point', focusStarted: 'read', focusEnded: 'cheer', longFocus: 'stretch', breakOver: 'point',
  rainSoon: 'umbrella', snowSoon: 'shiver', snow: 'shiver', veryHot: 'worry', veryCold: 'shiver', buildFailed: 'worry', buildFixed: 'cheer', newMail: 'point', newSong: 'listen',
  lateNight: 'sleepy', weekend: 'gaming', streakKept: 'proud', streakAtRisk: 'worry', nothingDue: 'stretch', briefing: 'read', wrapUp: 'read',
}

const MIN = 60e3
const HOUR = 3600e3
/** Marks what a level never says. */
const NEVER = -1
/** Minutes before the same sort of thing may be said again. */
type Rest = [quiet: number, normal: number, chatty: number]
const EVERY: Partial<Record<Situation, Rest>> = {
  helloMorning: [NEVER, 60, 60], helloAfternoon: [NEVER, 60, 60], helloEvening: [NEVER, 60, 60], helloNight: [NEVER, 60, 60], back: [NEVER, 90, 30], ignored: [NEVER, 180, 60],
  taskDone: [NEVER, 4, 0], allDone: [30, 10, 0], deadlineDone: [0, 0, 0], focusStarted: [NEVER, 0, 0], focusEnded: [0, 0, 0], longFocus: [NEVER, 50, 50], overdue: [240, 120, 60],
  rainSoon: [240, 240, 180], snowSoon: [240, 240, 180], snow: [NEVER, 720, 360], veryHot: [NEVER, 720, 360], veryCold: [NEVER, 720, 360], buildFailed: [0, 0, 0], buildFixed: [0, 0, 0],
  newMail: [NEVER, 15, 3], newSong: [NEVER, 45, 6], lateNight: [NEVER, 60, 40], weekend: [NEVER, NEVER, 720], streakKept: [NEVER, 0, 0], streakAtRisk: [NEVER, 720, 720], nothingDue: [NEVER, 720, 720],
}
/** Minutes of silence after anything was said, for things that can wait. */
const GAP: Record<Chat, number> = { quiet: 30, normal: 7, chatty: 2 }
const LEVEL: Record<Chat, 0 | 1 | 2> = { quiet: 0, normal: 1, chatty: 2 }
/** Answers to something the person just did. Late they make no sense, so they do not wait for the gap. */
const AT_ONCE = new Set<Situation>(['taskDone', 'allDone', 'deadlineDone', 'focusStarted', 'focusEnded', 'breakOver', 'buildFixed', 'streakKept', 'briefing', 'wrapUp'])
/** Belongs to the focus block itself, so a running block does not hold it. */
const IN_FOCUS = new Set<Situation>(['focusStarted', 'longFocus'])

const s1 = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
/** "3 hours", "50 minutes", "2 days". Rounded the way a person would say it. */
export function span(ms: number): string {
  const min = Math.max(1, Math.round(ms / MIN))
  if (min !== 60 && min < 90) return s1(min, 'minute')
  const h = Math.round(min / 60)
  return h < 36 ? s1(h, 'hour') : s1(Math.round(h / 24), 'day')
}

const RAIN = (c: number) => (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95
const SNOW = (c: number) => (c >= 71 && c <= 77) || c === 85 || c === 86
const LIKELY = 55
const degrees = (c: number, celsius?: boolean) => Math.round(celsius ? c : c * 1.8 + 32)
/** Weather older than this says nothing about now. */
const OLD = 2 * HOUR
const freshWeather = (f: Facts) => (f.weather?.data && f.now - (f.weather.okAt ?? f.now) < OLD ? f.weather.data : null)
/** The first hour ahead that will probably be wet or white, when it is dry now. */
function weatherAhead(w: Weather, now: number, within: number): { at: number; snow: boolean } | null {
  const wet = (h: { code: number; rain: number }) => h.rain >= LIKELY || RAIN(h.code) || SNOW(h.code)
  if (RAIN(w.now.code) || SNOW(w.now.code)) return null
  const cur = w.hours.filter((h) => h.at <= now).at(-1)
  if (cur && wet(cur)) return null
  const h = w.hours.find((x) => x.at > now && x.at - now <= within && wet(x))
  return h ? { at: h.at, snow: SNOW(h.code) } : null
}

/** What a build signal says. GitHub puts pull requests and builds in one list, so there only the ones about a run count. */
export function buildOf(n: Pick<Notif, 'title' | 'body' | 'kind' | 'source'>): { place: string; ok: boolean } | null {
  if (n.kind !== 'code') return null
  const [repo = '', why = ''] = (n.body ?? '').split(' · ')
  const github = n.source === 'GitHub'
  if (github && !/^ci\b/i.test(why)) return null
  const t = n.title.toLowerCase()
  if (!/\b(build|ci|workflow|pipeline|checks?|tests?|deploy(ment)?)\b/.test(t)) return null
  const bad = /\b(fail(ed|s|ing|ure)?|broken?|errored)\b/.test(t), ok = /\b(pass(ed|es|ing)?|succeeded|success(ful)?|fixed|green)\b/.test(t)
  return bad === ok ? null : { place: github && repo ? repo.split('/').at(-1)! : n.source, ok }
}

/** Minutes of focus without a real pause, counting a block that is still running. */
export function focusRun(log: FocusEntry[], timer: Timer | null, now: number): number {
  const working = timer?.kind === 'work' && !!timer.endsAt && timer.endsAt > now
  let sum = working ? (timer!.total - (timer!.endsAt! - now)) / MIN : 0
  let start = now - sum * MIN
  for (const e of [...log].sort((a, b) => b.at - a.at)) {
    if (e.at > now) continue
    if (start - e.at > 10 * MIN) break
    sum += e.minutes
    start = Math.min(start, e.at - e.minutes * MIN)
  }
  return Math.floor(sum)
}

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night'
export const dayPart = (now: number): DayPart => { const h = new Date(now).getHours(); return h < 5 || h >= 23 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening' }
/** The day a late hour still belongs to: one in the morning is part of the evening before. */
const nightKey = (now: number) => dayKey(new Date(now).getHours() < 5 ? plusDays(now, -1) : now)

const STEPS = [3 * HOUR, HOUR, 15 * MIN]
const near = (left: number) => STEPS.findLastIndex((s) => left <= s)
const ownFirst: Priority[] = ['high', 'urgent', 'urgent']
/** A signal counts as news for this long. */
const NEWS = 2 * MIN

/** Everything that could be said right now, the most pressing first. */
function* thoughts(f: Facts, brief: boolean): Generator<Thought> {
  const { now } = f
  const d = new Date(now)
  const today = dayKey(now)
  const time = (t: number) => clockText(t, f.h24)
  const name = f.name?.trim() || undefined
  const news = f.signals.filter((n) => !n.read && !n.dismissedAt && !n.snoozedUntil && now - n.ts >= 0 && now - n.ts < NEWS && !n.held).sort((a, b) => b.ts - a.ts)

  for (const n of news) if (n.source === 'Reminders' && n.own && n.about) yield { situation: 'reminderRang', values: { title: n.title }, key: `reminder:${n.id}`, urgency: 'urgent', own: true, widget: n.about.kind === 'task' ? 'tasks' : n.about.kind === 'deadline' ? 'deadlines' : 'reminders', about: n.about, signal: n.id }

  const due = [
    ...f.deadlines.filter((x) => !x.doneAt).map((x) => ({ kind: 'deadline' as const, id: x.id, title: x.title, at: x.at })),
    // A task with only a date is due some time that day. There is no hour to count down to.
    ...f.tasks.filter((t) => !t.done && t.due && !t.dueDay).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, at: t.due! })),
  ].sort((a, b) => a.at - b.at)
  for (const x of due) {
    const left = x.at - now
    const step = near(left)
    if (left > 0 && step >= 0) yield { situation: 'deadlineNear', values: { title: x.title, left: span(left), time: time(x.at) }, key: `due:${x.id}:${x.at}:${step}`, urgency: ownFirst[step]!, own: true, widget: x.kind === 'task' ? 'tasks' : 'deadlines', about: { kind: x.kind, id: x.id }, signal: news.find((n) => n.about?.id === x.id)?.id }
  }
  for (const e of f.calendar?.data?.events ?? []) {
    const left = e.start - now
    if (!e.allDay && left > 0 && left <= 15 * MIN) yield { situation: 'eventSoon', values: { title: e.title, left: span(left), time: time(e.start) }, key: `event:${e.uid}:${e.start}:${left <= 5 * MIN ? 1 : 0}`, urgency: left <= 5 * MIN ? 'urgent' : 'high', own: true, widget: 'calendar', signal: news.find((n) => n.source === 'Calendar' && n.title === e.title)?.id }
  }
  for (const x of due) {
    const late = now - x.at
    // Half an hour of grace. Older than two days it has been said often enough elsewhere.
    if (late > 30 * MIN && late < 48 * HOUR) yield { situation: 'overdue', values: { title: x.title, left: span(late) }, key: `late:${x.id}:${x.at}`, urgency: 'high', own: true, widget: x.kind === 'task' ? 'tasks' : 'deadlines', about: { kind: x.kind, id: x.id } }
  }

  const builds = f.signals.map((n) => ({ n, b: buildOf(n) })).filter((x) => x.b).sort((a, b) => b.n.ts - a.n.ts)
  for (const { n, b } of builds) {
    if (now - n.ts >= NEWS || now < n.ts || n.held || n.dismissedAt) continue
    // It is only fixed when it was seen to fail before.
    const before = builds.find((x) => x.b!.place === b!.place && x.n.ts < n.ts)
    if (!b!.ok || (before && !before.b!.ok)) yield { situation: b!.ok ? 'buildFixed' : 'buildFailed', values: { title: b!.place }, key: `build:${n.id}`, urgency: b!.ok ? 'normal' : 'high', widget: n.source === 'GitHub' ? 'github' : 'signals', signal: n.id }
  }

  const { timer } = f
  const ran = timer?.endsAt ? timer.total - (timer.endsAt - now) : -1
  if (timer?.kind === 'work' && ran >= 0 && ran < 20e3) yield { situation: 'focusStarted', values: { n: Math.round(timer.total / MIN) }, key: `focus:${timer.id ?? timer.endsAt}`, urgency: 'low', widget: 'focus' }
  const block = f.focusLog.reduce<FocusEntry | null>((a, b) => (b.at <= now && (!a || b.at > a.at) ? b : a), null)
  if (block && now - block.at < MIN && !timer?.endsAt) yield { situation: 'focusEnded', values: { n: block.minutes }, key: `focused:${block.at}`, urgency: 'normal', own: true, widget: 'focus', signal: news.find((n) => n.source === 'Focus')?.id }
  const over = news.find((n) => n.source === 'Focus' && n.title === 'Break is over')
  if (over && !timer?.endsAt) yield { situation: 'breakOver', values: {}, key: `break:${over.id}`, urgency: 'normal', own: true, widget: 'focus', signal: over.id }
  const run = focusRun(f.focusLog, timer, now)
  // Once for each 50 minutes. While resting there is nothing to stop.
  if (run >= 50 && timer?.kind === 'work' && timer.endsAt && timer.endsAt - now > 2 * MIN) yield { situation: 'longFocus', values: { n: run }, key: `long:${timer.id ?? timer.total}:${Math.floor(run / 50)}`, urgency: 'low', own: true, widget: 'focus' }

  const handed = f.deadlines.filter((x) => x.doneAt && now - x.doneAt >= 0 && now - x.doneAt < MIN).sort((a, b) => b.doneAt! - a.doneAt!)[0]
  if (handed) yield { situation: 'deadlineDone', values: { title: handed.title }, key: `handed:${handed.id}`, urgency: 'normal', widget: 'deadlines', about: { kind: 'deadline', id: handed.id } }
  const ticked = f.tasks.filter((t) => t.done && t.doneAt && now - t.doneAt >= 0 && now - t.doneAt < 30e3).sort((a, b) => b.doneAt! - a.doneAt!)[0]
  if (ticked) {
    // "Everything is done" says more when there was more than one thing to do.
    if (f.tasks.length > 1 && f.tasks.every((t) => t.done)) yield { situation: 'allDone', values: {}, key: `all:${ticked.doneAt}`, urgency: 'normal', widget: 'tasks' }
    else yield { situation: 'taskDone', values: { title: ticked.title }, key: `done:${ticked.id}:${ticked.doneAt}`, urgency: 'low', widget: 'tasks' }
  }

  const streak = streaks(focusDays({ tasks: f.tasks, deadlines: f.deadlines, focusLog: f.focusLog }), now).now
  const focusedToday = f.focusLog.some((e) => e.at <= now && dayKey(e.at) === today && e.minutes > 0)
  if (streak >= 2 && block && now - block.at < 10 * MIN && f.focusLog.filter((e) => dayKey(e.at) === today && e.minutes > 0).length === 1) yield { situation: 'streakKept', values: { n: streak }, key: `kept:${today}`, urgency: 'low', widget: 'streak' }

  if (brief) {
    if (d.getHours() >= 5 && d.getHours() < 12) yield { situation: 'briefing', values: { name }, key: `briefing:${today}`, urgency: 'low', more: briefing(f) }
    if (d.getHours() >= 20 && d.getHours() < 23) yield { situation: 'wrapUp', values: { name }, key: `wrap:${today}`, urgency: 'low', more: wrapUp(f) }
  }
  const part = dayPart(now)
  // Weather is only news when it changes something: a coat, or a way home.
  const w = freshWeather(f)
  const wet = w && weatherAhead(w, now, 3 * HOUR)
  if (wet) yield { situation: wet.snow ? 'snowSoon' : 'rainSoon', values: { time: time(wet.at) }, key: `wet:${wet.at}`, urgency: 'normal', widget: 'weather' }

  // A hello belongs to the first minutes. Later it would only be odd.
  if (f.visit && now - f.visit.from < 10 * MIN) {
    const { from, before } = f.visit
    if (before === null || nightKey(before) !== nightKey(now)) yield { situation: `hello${part[0]!.toUpperCase()}${part.slice(1)}` as Situation, values: { name }, key: `hello:${nightKey(now)}`, urgency: 'low' }
    else if (from - before > HOUR) yield { situation: 'back', values: { left: span(from - before), name }, key: `back:${from}`, urgency: 'low' }
  }

  for (const n of news) if (n.source === 'Inbox' && n.kind === 'mail') yield { situation: 'newMail', values: { title: n.title }, key: `mail:${n.id}`, urgency: 'normal', widget: 'inbox', signal: n.id }
  const song = f.media?.data
  if (song?.playing && song.title.trim()) yield { situation: 'newSong', values: { title: song.title }, key: `song:${song.title}|${song.artist}`, urgency: 'low', widget: 'media' }

  const clock = d.getHours() * 60 + d.getMinutes()
  if (inQuietHours({ enabled: true, from: 23 * 60 + 30, to: 4 * 60 }, d)) yield { situation: 'lateNight', values: { time: time(now) }, key: `late-night:${nightKey(now)}`, urgency: 'low' }
  if (streak >= 2 && !focusedToday && clock >= 18 * 60 && clock < 23 * 60) yield { situation: 'streakAtRisk', values: { n: streak }, key: `risk:${today}`, urgency: 'normal', widget: 'streak' }
  if (w) {
    if (SNOW(w.now.code)) yield { situation: 'snow', values: {}, key: `snow:${today}`, urgency: 'low', widget: 'weather' }
    if (w.now.feels >= 32) yield { situation: 'veryHot', values: { n: degrees(w.now.temp, f.celsius) }, key: `hot:${today}`, urgency: 'low', widget: 'weather' }
    if (w.now.feels <= -5) yield { situation: 'veryCold', values: { n: degrees(w.now.temp, f.celsius) }, key: `cold:${today}`, urgency: 'low', widget: 'weather' }
  }
  if ((d.getDay() === 0 || d.getDay() === 6) && part !== 'night') yield { situation: 'weekend', values: {}, key: `weekend:${dayKey(plusDays(now, d.getDay() === 0 ? -1 : 0))}`, urgency: 'low' }
  const week = plusDays(now, 7)
  // Something has to be on the lists, or "nothing due" would only mean that nothing was ever written down.
  if (part !== 'night' && f.tasks.length + f.deadlines.length > 0 && !f.deadlines.some((x) => !x.doneAt && x.at < week) && !f.tasks.some((t) => !t.done && t.due && t.due < week) && !f.also?.due.some((x) => x.at < week)) yield { situation: 'nothingDue', values: {}, key: `clear:${today}`, urgency: 'low', widget: 'deadlines' }
  if (f.touchedAt !== undefined && now - f.touchedAt > 45 * MIN) yield { situation: 'ignored', values: {}, key: `ignored:${f.touchedAt}:${Math.floor((now - f.touchedAt) / (2 * HOUR))}`, urgency: 'low' }
}

/** Whether this may be said now, going by the level, what was said lately, and what the person is in the middle of. */
export function allowed(t: Thought, f: Facts, m: Memory, talk: TalkSetting): boolean {
  if (hushed(talk, f.now) || Object.hasOwn(m.at, t.key)) return false
  const pressing = t.urgency === 'urgent' && !!t.own
  const focusing = f.timer?.kind === 'work' && !!f.timer.endsAt && f.timer.endsAt > f.now
  if ((f.quiet || (focusing && !IN_FOCUS.has(t.situation))) && !pressing) return false
  if (pressing) return true
  const rest = EVERY[t.situation]?.[LEVEL[talk.chat]] ?? 0
  const before = m.at[`~${t.situation}`]
  if (rest === NEVER || (before !== undefined && f.now >= before && f.now - before < rest * MIN)) return false
  // A clock that was set back would otherwise keep it silent until the old time comes round again.
  const gap = AT_ONCE.has(t.situation) ? 0 : t.urgency === 'high' ? 1 : GAP[talk.chat]
  return f.now < m.last || f.now - m.last >= gap * MIN
}

/** At most one thing to say. Tell `told` once it was really said, so that it is not said again. */
export function think(f: Facts, m: Memory, talk: TalkSetting): Thought | null {
  if (hushed(talk, f.now)) return null
  for (const t of thoughts(f, talk.brief)) if (allowed(t, f, m, talk)) return t
  return null
}

/** For when somebody asks: the most pressing thing that was not said yet, or else the most pressing thing there is. The day has a briefing of its own. */
export function anything(f: Facts, m: Memory): Thought | null {
  const all = [...thoughts(f, false)].filter((t) => !/^hello|^back$|^ignored$/.test(t.situation))
  return all.find((t) => !Object.hasOwn(m.at, t.key)) ?? all[0] ?? null
}

/** What the sky does to a buddy. Null when nothing is known, or nothing to speak of is going on. */
export function airOf(f: Pick<Facts, 'now' | 'weather'>): 'rain' | 'snow' | 'cold' | null {
  const w = f.weather?.data && f.now - (f.weather.okAt ?? f.now) < OLD ? f.weather.data.now : null
  return !w ? null : SNOW(w.code) ? 'snow' : RAIN(w.code) ? 'rain' : w.feels <= 2 ? 'cold' : null
}

const KEEP = 4 * 86400e3
export function told(m: Memory, t: Pick<Thought, 'key' | 'situation'>, now: number): Memory {
  const at = Object.fromEntries(Object.entries(m.at).filter(([, when]) => now - when < KEEP))
  // Saying good morning and reading out the day are one and the same greeting.
  const greeted = t.situation === 'briefing' ? { [`hello:${nightKey(now)}`]: now } : {}
  return { at: { ...at, ...greeted, [t.key]: now, [`~${t.situation}`]: now }, last: now }
}

/* ---------- The morning briefing and the evening wrap-up ---------- */

type State = 'ok' | 'off' | 'broken' | 'loading' | 'none'
const stateOf = (s: Source<unknown> | undefined): State => (!s ? 'none' : s.data !== null ? 'ok' : s.error === '' ? 'off' : s.error ? 'broken' : 'loading')
const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`)
const upper = (s: string) => s && s[0]!.toUpperCase() + s.slice(1)

/** Which of these are missing, in one plain sentence each way. */
function missing(f: Facts, which: ('calendar' | 'weather' | 'mail' | 'github')[]): Line[] {
  const label = { calendar: 'calendar', weather: 'weather', mail: 'mail', github: 'GitHub' }
  const of = (s: State) => which.filter((k) => stateOf(f[k]) === s).map((k) => label[k])
  const off = of('off'), broken = of('broken'), loading = of('loading')
  return [
    ...(off.length ? [{ text: `Not connected: ${list(off)}.` }] : []),
    ...(broken.length ? [{ text: `Could not be loaded: ${list(broken)}.` }] : []),
    ...(loading.length ? [{ text: `Still loading: ${list(loading)}.` }] : []),
  ]
}
const name1 = (s: string) => { const t = s.replace(/\s+/g, ' ').trim(); const all = [...t]; return all.length > 48 ? `${all.slice(0, 47).join('').trimEnd()}…` : t }
const dueOn = (f: Facts, from: number, to: number) => [
  ...f.deadlines.filter((x) => !x.doneAt && x.at >= from && x.at < to).map((x) => ({ title: x.title, at: x.at, day: false, widget: 'deadlines' as WidgetType })),
  ...f.tasks.filter((t) => !t.done && t.due && t.due >= from && t.due < to).map((t) => ({ title: t.title, at: t.due!, day: !!t.dueDay, widget: 'tasks' as WidgetType })),
  ...(f.also?.due ?? []).filter((x) => x.at >= from && x.at < to),
].sort((a, b) => a.at - b.at)
/** Events of one day, also the ones that began the evening before. Null when the calendar has not been asked about all of it and nothing else is on. */
const eventsOn = (f: Facts, from: number, to: number) => { const c = f.calendar?.data; const known = !!c && c.from <= from && c.to >= to; const all = [...(known ? c.events : []), ...(f.also?.events ?? [])].filter((e) => e.start < to && e.end > from).sort((a, b) => a.start - b.start); return known || all.length ? all : null }

/** The day ahead in a few short lines. Only from what is saved or loaded. What is not connected is named and never guessed at. */
export function briefing(f: Facts): Line[] {
  const { now } = f
  const day = plusDays(now, 0), next = plusDays(now, 1)
  const at = (t: number) => clockText(t, f.h24)
  const out: Line[] = []
  const events = eventsOn(f, day, next)
  if (events) {
    const timed = events.filter((e) => !e.allDay && e.start >= now), whole = events.filter((e) => e.allDay)
    const running = events.find((e) => !e.allDay && e.start < now && e.end > now)
    if (running) out.push({ text: `On now: ${name1(running.title)}, until ${at(running.end)}.`, widget: 'calendar' })
    if (timed.length) out.push({ text: `${s1(timed.length, 'event')} ${timed.length === events.length ? 'today' : 'still to come today'}. ${timed.length > 1 ? 'First: ' : ''}${name1(timed[0]!.title)} at ${at(timed[0]!.start)}.`, widget: 'calendar' })
    if (whole.length) out.push({ text: `All day: ${list([...whole.slice(0, 2).map((e) => name1(e.title)), ...(whole.length > 2 ? [`${whole.length - 2} more`] : [])])}.`, widget: 'calendar' })
    if (!timed.length && !whole.length) out.push({ text: events.length ? 'Nothing more on your calendar today.' : 'Nothing on your calendar today.', widget: 'calendar' })
  }
  const isLate = (x: { at: number; day: boolean }) => x.at < (x.day ? day : now)
  const late = dueOn(f, 0, next).filter(isLate)
  if (late.length) out.push({ text: late.length === 1 ? `Overdue: ${name1(late[0]!.title)}.` : `${late.length} things are overdue. The latest is ${name1(late.at(-1)!.title)}.`, widget: late.at(-1)!.widget })
  const due = dueOn(f, day, next).filter((x) => !isLate(x))
  if (due.length) out.push({ text: `Due today: ${name1(due[0]!.title)}${due[0]!.day ? '' : ` at ${at(due[0]!.at)}`}${due.length > 1 ? ` and ${due.length - 1} more` : ''}.`, widget: due[0]!.widget })
  else {
    const soon = dueOn(f, next, plusDays(now, 15))[0]
    if (soon) out.push({ text: `Next due: ${name1(soon.title)}, ${dueText(soon.at, now, { h24: f.h24, allDay: soon.day }).replace(/^Tomorrow/, 'tomorrow')}.`, widget: soon.widget })
    else if (!late.length) out.push({ text: 'Nothing due on your lists for two weeks.', widget: 'deadlines' })
  }
  const ring = f.reminders.filter((r) => !r.firedAt && r.at >= now && r.at < next).sort((a, b) => a.at - b.at)
  if (ring.length) out.push({ text: ring.length === 1 ? `One reminder: ${name1(ring[0]!.title)} at ${at(ring[0]!.at)}.` : `${ring.length} reminders, the first at ${at(ring[0]!.at)}.`, widget: 'reminders' })
  const w = freshWeather(f)
  if (w) {
    const wet = weatherAhead(w, now, next - now)
    out.push({ text: `${degrees(w.now.temp, f.celsius)}° now, up to ${degrees(w.today.hi, f.celsius)}° today.${wet && wet.at < next ? ` ${wet.snow ? 'Snow' : 'Rain'} is likely around ${at(wet.at)}.` : SNOW(w.now.code) ? ' It is snowing.' : RAIN(w.now.code) ? ' It is raining.' : ''}`, widget: 'weather' })
  }
  const mail = f.mail?.data?.filter((m) => m.unread).length ?? 0
  const git = f.github?.data?.unread ?? 0
  const unread = [...(mail ? [`${mail} in your mail`] : []), ...(git ? [`${git}${f.github!.data!.unreadMore ? ' or more' : ''} on GitHub`] : [])]
  if (unread.length) out.push({ text: `Unread: ${list(unread)}.`, widget: mail ? 'inbox' : 'github' })
  return [...out, ...missing(f, ['calendar', 'weather', 'mail', 'github'])]
}

/** Whether there is a day to read out without being asked. That there is nothing on lists nobody has written on yet is not worth a morning. */
export const worthReading = (f: Facts) => !!(f.tasks.length || f.deadlines.length || f.reminders.length || f.focusLog.length || f.doneLog?.length) || briefing(f).some((l) => !/^(Nothing due|Not connected|Could not|Still loading)/.test(l.text))

/** The day behind and the first thing tomorrow, by the same rules. */
export function wrapUp(f: Facts): Line[] {
  const { now } = f
  const day = plusDays(now, 0), next = plusDays(now, 1), after = plusDays(now, 2)
  const at = (t: number) => clockText(t, f.h24)
  const out: Line[] = []
  const today = <T extends { at: number }>(x: T[]) => x.filter((e) => e.at >= day && e.at <= now)
  const tasks = today(doneTasks(f)).length, handed = today(doneDeadlines(f)).length
  const focus = today(f.focusLog).reduce((n, e) => n + e.minutes, 0)
  const did = [...(tasks ? [`${s1(tasks, 'task')} done`] : []), ...(handed ? [`${s1(handed, 'deadline')} handed in`] : []), ...(focus ? [`${hoursText(focus)} of focus`] : [])]
  out.push({ text: did.length ? `${upper(list(did))} today.` : 'Nothing was ticked off or timed today. That happens.', widget: focus && !tasks && !handed ? 'focus' : 'tasks' })
  const streak = streaks(focusDays(f), now).now
  if (streak >= 2 && focus) out.push({ text: `That makes ${streak} days of focus in a row.`, widget: 'streak' })
  const open = dueOn(f, day, next)
  if (open.length) out.push({ text: `Still open for today: ${name1(open[0]!.title)}${open.length > 1 ? ` and ${open.length - 1} more` : ''}.`, widget: open[0]!.widget })
  const events = eventsOn(f, next, after)
  const first = events?.find((e) => !e.allDay && e.start >= next)
  const ring = f.reminders.filter((r) => !r.firedAt && r.at >= next && r.at < after).sort((a, b) => a.at - b.at)
  const due = dueOn(f, next, after)
  if (first) out.push({ text: `Tomorrow starts with ${name1(first.title)} at ${at(first.start)}.`, widget: 'calendar' })
  else if (events && !events.length && !due.length && !ring.length) out.push({ text: 'Tomorrow is empty so far.', widget: 'calendar' })
  if (due.length) out.push({ text: `Due tomorrow: ${name1(due[0]!.title)}${due[0]!.day ? '' : ` at ${at(due[0]!.at)}`}${due.length > 1 ? ` and ${due.length - 1} more` : ''}.`, widget: due[0]!.widget })
  if (ring.length) out.push({ text: `${ring.length === 1 ? 'A reminder' : `${ring.length} reminders`} tomorrow${ring.length > 1 ? ', the first' : ''}: ${name1(ring[0]!.title)} at ${at(ring[0]!.at)}.`, widget: 'reminders' })
  return [...out, ...missing(f, ['calendar'])]
}
