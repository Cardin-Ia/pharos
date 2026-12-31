import { themeNow } from '../theme/useThemeId'
import { create } from 'zustand'
import { asksPhone, findAction } from '../core/actions'
import type { Slot } from '../core/types'
import { describeWeather } from '../core/weather'
import { dayKey } from '../core/numbers'
import { type Board, type Doing, editPages, type Hub, type Key, type Verb } from '../link/words'
import { caps, platform } from '../platform'
import { type DataState, useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { useKeys, useSystem } from '../store/keys'
import { broughtBy, useLinks, useBrought } from '../store/links'
import { useLive } from '../store/live'
import { useNotifs } from '../store/notifs'
import { transact, uid } from '../store/persist'
import { usePhone } from '../store/phone'
import { useRules } from '../store/rules'
import { settings, useSettings } from '../store/settings'
import { useThings } from '../store/things'
import { useLife } from '../store/life'
import { project } from '../mirror/project'
import { useCrew } from '../crew/state'
import { useLayout } from '../store/layout'
import { toast } from '../store/ui'
import { findTheme } from '../theme/themes'
import { alsoDated, alsoOn } from './everyday'
import { refresh } from './feeds'
import { frontPage, keyNow } from './keys'
import { command, listen, nowOn } from './player'
import { quietly } from './recorder'
import { endRuns, runAction, slideAction } from './run'

/** What became of a press from a paired device, for a moment. The device shows it on the key. */
const useDoing = create<Record<string, Doing>>(() => ({}))

/** The boards with only what was shared: the look of each button and its id. Never what it does. */
function sharedDeck(): Hub['deck'] {
  const deck = useDeck.getState()
  const boards = new Map<string, Board>()
  const keyOf = (s: Slot, seen: string[]): Key | null => {
    if (s.kind === 'folder') return take(s.board, seen) ? { id: s.id, kind: 'folder', label: s.label, icon: s.icon, color: s.color, to: s.board } : null
    const a = s.action
    if (!a.phone || !isTrusted(a)) return null
    return { id: a.id, kind: a.slide ? 'slider' : a.shows ? 'switch' : 'button', label: a.label, icon: a.icon, color: a.color }
  }
  const take = (id: string, seen: string[] = []): boolean => {
    const b = deck.boards[id]
    if (!b || seen.includes(id)) return false
    const keys = b.slots.flatMap((s) => keyOf(s, [...seen, id]) ?? [])
    if (keys.length) boards.set(id, { id, name: b.name, ...(b.parent && { parent: b.parent }), keys })
    return keys.length > 0
  }
  return { pages: deck.pages.filter((p) => take(p)), boards: [...boards.values()] }
}

/** The last day of an event that takes whole days. Its end is the midnight after it. */
const lastDay = (e: { start: number; end: number }) => dayKey(Math.max(e.start, e.end - 1))
/** Whether this day is still going on somewhere, up to twelve hours west of Greenwich. A phone need not be where the computer is. It hides what is over by its own day. */
const lasts = (day: string, now: number) => now < Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8) + 1, 12)

const allDates = (now: number): Hub['dates'] => {
  const mine = useLive.getState().calendar.data?.events ?? []
  const today = new Date(now).setHours(0, 0, 0, 0)
  return [
    ...[...mine, ...alsoOn(mine)].filter((e) => (e.allDay ? lasts(lastDay(e), now) : e.end > now)).map((e) => ({ id: `${e.uid}:${e.start}`, title: e.title, at: e.start, kind: 'event' as const, ...(e.allDay ? { allDay: true, day: dayKey(e.start), last: lastDay(e) } : { end: e.end }), ...(e.location && { where: e.location }) })),
    ...useData.getState().deadlines.filter((d) => !d.doneAt || d.doneAt > today).map((d) => ({ id: d.id, title: d.title, at: d.at, kind: 'deadline' as const, ...(d.doneAt && { done: true }) })),
    ...alsoDated().filter((d) => ('day' in d ? lasts(d.day, now) : d.at > today)).map((d) => ({ id: d.id, title: d.title, at: d.at, kind: 'deadline' as const, from: d.from, ...('day' in d && { day: d.day, last: d.day }) })),
  ].sort((a, b) => a.at - b.at).slice(0, 60)
}

export function hubNow(now = Date.now()): Hub {
  const s = settings()
  const d = useData.getState()
  const t = findTheme(themeNow(), s.customThemes)
  const c = t.colors
  const m = nowOn()
  const { data: w, okAt } = useLive.getState().weather
  const today = new Date(now).setHours(0, 0, 0, 0)
  const deck = sharedDeck()
  const doing = useDoing.getState()
  const keys = Object.fromEntries(deck.boards.flatMap((b) => b.keys).flatMap((k) => {
    const a = k.kind === 'folder' ? null : findAction(useDeck.getState(), k.id)
    const is = a && { ...keyNow(a), ...(doing[k.id] && { doing: doing[k.id]! }) }
    return is && Object.keys(is).length ? [[k.id, is]] : []
  }))
  return {
    look: { bg: c.bg, surface: c.surface, ink: c.ink, accent: c.accent, dark: t.dark, time24: s.clock24 },
    deck, front: frontPage(useDeck.getState(), useSystem.getState().front), keys,
    tasks: [...d.tasks.filter((x) => !x.done), ...d.tasks.filter((x) => x.done && (x.doneAt ?? 0) >= today)].slice(0, 100).map((x) => ({ id: x.id, title: x.title, done: x.done, ...(x.due && { due: x.due }), ...(x.due && x.dueDay && { dueDay: true, day: dayKey(x.due) }) })),
    dates: allDates(now),
    reminders: d.reminders.filter((r) => !r.firedAt).slice(0, 40).map((r) => ({ id: r.id, title: r.title, at: r.at })),
    notes: d.notes.slice(0, 20).map((n) => ({ id: n.id, text: n.text })),
    timer: d.timer && { label: d.timer.label ?? '', total: d.timer.total, ...(d.timer.endsAt ? { endsAt: d.timer.endsAt } : { left: d.timer.left ?? 0 }) },
    signals: useNotifs.getState().list.filter((n) => !n.dismissedAt && !n.snoozedUntil).slice(0, 40).map((n) => ({ id: n.id, title: n.title, source: n.source, ts: n.ts, read: n.read, ...(n.body && { body: n.body }), ...(n.priority === 'urgent' && { urgent: true }) })),
    playing: m ? { title: m.title, artist: m.artist, app: m.app, playing: m.playing } : null,
    weather: w && s.place ? { place: s.place.name, temp: `${Math.round(s.celsius ? w.now.temp : w.now.temp * 1.8 + 32)}°`, ...describeWeather(w.now.code), at: okAt } : null,
    pages: usePhone.getState().pages,
  }
}

/** Counts the presses of each button, so that what is left of an earlier one leaves a later one alone. */
const turns = new Map<string, number>()
async function press(id: string, how: { by?: string; press?: number }) {
  const a = findAction(useDeck.getState(), id)
  // One that is still running, or waiting for a yes, is not started a second time.
  if (!a || useDoing.getState()[id] === 'busy' || useDoing.getState()[id] === 'asks') return
  const say = (d?: Doing) => useDoing.setState((s) => ({ ...Object.fromEntries(Object.entries(s).filter(([k]) => k !== id)), ...(d && { [id]: d }) }), true)
  const mine = (turns.get(id) ?? 0) + 1
  turns.set(id, mine)
  say(asksPhone(a) ? 'asks' : 'busy')
  const ok = await runAction(id, 'phone', how).catch(() => false)
  say(ok ? 'ok' : 'no')
  setTimeout(() => { if (turns.get(id) === mine) say() }, 1500)
}

const LOST = 'It did not arrive on your computer. Try again.'
const UNSAVED = 'It could not be saved on your computer. Is the disk full there?'
/**
 * What a paired device may do. Each of these is something the person could do here with one tap. Resolves with what went
 * wrong, or null. What is added is on the disk by then, or it is not here at all.
 */
export async function obey(v: Verb, until = Infinity, how: { by?: string; press?: number } = {}): Promise<string | null> {
  if (Date.now() > until) return LOST
  const d = useData.getState()
  // Saving can wait behind something slow, so the time is looked at again right before it is written. What is left out then is lost for sure.
  const add = (f: (s: DataState) => Partial<DataState>) => transact([useData], (s) => { const late = Date.now() > until; return [[late ? null : f(s)], late ? LOST : null] }).catch(() => UNSAVED)
  switch (v.do) {
    case 'review': {
      if (!settings().phoneJobs) return 'Jobs from paired phones are off in Permissions.'
      const { review } = await import('../crew/review')
      if (Date.now() > until) return LOST
      return review(v.job)
    }
    case 'press': void press(v.id, how); return null
    case 'slide': return slideAction(v.id, v.value, 'phone') ? null : 'That slider does not work on your computer right now.'
    case 'task': { const t = { id: uid(), title: v.text, done: false, createdAt: Date.now() }; return add((s) => ({ tasks: [t, ...s.tasks] })) }
    case 'tick': {
      const t = d.tasks.find((x) => x.id === v.id)
      const x = t ? null : d.deadlines.find((y) => y.id === v.id)
      if (!t && !x) return alsoDated().some((y) => y.id === v.id) ? 'That one comes from somewhere else, so it cannot be ticked here.' : 'That is not on your computer any more.'
      if (t && t.done !== v.done) d.toggleTask(t.id)
      if (x && !!x.doneAt !== v.done) d.toggleDeadline(x.id)
      return null
    }
    case 'note': { const n = { id: uid(), text: v.text, updatedAt: Date.now() }; return add((s) => ({ notes: [{ ...n, tint: s.notes.length % 6 }, ...s.notes] })) }
    case 'remind': { const r = { id: uid(), title: v.text, at: v.at, priority: 'high' as const }; return add((s) => ({ reminders: [...s.reminders, r].sort((a, b) => a.at - b.at) })) }
    case 'timer': d.startTimer(v.minutes, 'work'); return null
    case 'stop': d.stopTimer(); return null
    case 'pause': d.pauseTimer(); return null
    case 'resume': d.resumeTimer(); return null
    case 'done': useNotifs.getState().dismiss([v.id]); return null
    case 'later': useNotifs.getState().snooze(v.id, Date.now() + v.minutes * 60e3); return null
    case 'read': useNotifs.getState().read(useNotifs.getState().list.filter((n) => !n.read).map((n) => n.id)); return null
    case 'media': void command(v.cmd).then((trouble) => { if (trouble) toast(trouble, 'bad') }); return null
    case 'page': return transact([usePhone], (s) => { if (Date.now() > until) return [[null], LOST]; const pages = editPages(s.pages, v.edit); return [[pages && { pages }], pages ? null : 'The pages have changed since. Look again.'] }).catch(() => UNSAVED)
  }
}

/** What was asked for lately, by its number. The desktop side asks again when it heard nothing in time, and that is not a second time. */
const asked = new Map<number, Promise<string | null>>()
export function onceOnly(n: number, job: () => Promise<string | null>): Promise<string | null> {
  const p = (asked.get(n) ?? Promise.resolve(LOST)).then((r) => (r === LOST ? job() : r))
  asked.set(n, p)
  if (asked.size > 500) asked.delete(asked.keys().next().value!)
  return p
}

/** Runs where the engine runs. Tells paired devices what changed, and does what they ask. */
export function servePhones() {
  platform.on('verb', ({ verb, until, n, by, press }) => onceOnly(n, async () => {
    // Nobody at this computer did it, so it does not end up in what they are recording.
    const loud = quietly()
    try { return await obey(verb, until, { by, press }) } finally { loud() }
  }))
  platform.on('gone', endRuns)
  platform.on('joined', (name) => toast(`${name} is paired. You can remove it in Settings, under Phone.`, 'good'))
  if (!caps.phone) return
  let sharing = false
  let soon: ReturnType<typeof setTimeout> | null = null
  function publish() {
    soon = null
    platform.phone.publish(hubNow())
    if (!sharing) return
    const { pages, boards } = useDeck.getState()
    const live = useLive.getState()
    const calendar = live.calendar.data
    const events = [...(calendar?.events ?? []), ...alsoOn(calendar?.events)]
    const layout = useLayout.getState()
    const profile = layout.profiles.find(p => p.id === layout.active) ?? layout.profiles[0]
    const widgets = profile.pages.flatMap(p => p.items.flatMap(item => item.widgets))
    const ids = new Set(widgets.map(w => w.id))
    const types = new Set(widgets.map(w => w.type))
    const visible = (...names: string[]) => names.some(name => types.has(name))
    const sources: Record<string, string[]> = {
      feed: ['news'], builds: ['builds', 'deploys', 'ghcenter'], ghnotices: ['ghcenter'],
      canvas: ['assignments', 'grades'], bart: ['transit'], markets: ['markets', 'finance'],
      sports: ['matches'], valorant: ['matches'], discord: ['discord'],
    }
    const connections = useLinks.getState().links.flatMap(({ id, name, source, on }) =>
      on && Object.hasOwn(sources, source) && visible(...sources[source]) ? [{ id, name, source, feed: broughtBy(id) }] : [])
    const things = useThings.getState()
    const life = useLife.getState()
    platform.mirror?.publish(project({
      layout: { active: profile.id, profiles: [profile] },
      settings: { ...settings(), theme: themeNow() }, data: useData.getState(),
      live: { ...live, calendar: { ...live.calendar, data: calendar || events.length ? { ...calendar, events } : null } },
      things: { ...things, papers: things.papers.filter(p => ids.has(p.id)) },
      connections,
      life: {
        ...life,
        money: visible('finance') ? life.money : [],
        subs: visible('finance', 'subs') ? life.subs : [],
        books: visible('reading', 'shelf') ? life.books : [],
        parcels: visible('packages') ? life.parcels : [],
        projects: visible('projects', 'workload') ? life.projects : [],
      },
      notifs: { list: useNotifs.getState().list.filter(n => !n.dismissedAt) },
      crew: useCrew.getState(), pages, boards: Object.values(boards),
    }))
  }
  const tell = () => { soon ??= setTimeout(publish, 100) }
  const enabled = (s: { mirror?: { enabled: boolean } } | null) => {
    sharing = !!s?.mirror?.enabled
    tell()
  }
  if (platform.mirror) {
    void platform.settings.get().then(enabled)
    platform.on('permissions', enabled)
  }
  for (const store of [useLife, useThings, useCrew, useDeck, useSettings, useData, useNotifs, useLive, useKeys, useSystem, useDoing, useRules, useLayout, useLinks, useBrought, usePhone]) (store.subscribe as (f: () => void) => void)(tell)
  tell()
  // Dates pass by themselves.
  setInterval(tell, 60e3)
  setInterval(() => { if (useSystem.getState().phones) { void refresh('calendar'); void refresh('weather'); void listen() } }, 5000)
}
