import { dayKey } from '../core/numbers'
import { quietNow } from '../core/notify'
import { alsoDated, alsoOn } from '../engine/everyday'
import { refresh } from '../engine/feeds'
import { canHear, heard, listen, nowOn } from '../engine/player'
import { caps, platform } from '../platform'
import { isDemo, PREFIX } from '../platform/storage'
import { useBuddy } from '../store/buddy'
import { useData } from '../store/data'
import { useLive } from '../store/live'
import { useNotifs } from '../store/notifs'
import { settings } from '../store/settings'
import type { Memory } from './habits'
import type { Facts } from './mind'

type Live = Pick<Facts, 'calendar' | 'weather' | 'mail' | 'github' | 'media' | 'also'>
const own = platform.role === 'buddy'

/** What is loaded right now. Something this device can never have is left out, so nobody is told to connect it. */
function loaded(): Live {
  const l = useLive.getState()
  const of = <T,>(f: { data: T | null; error: string | null; okAt: number }) => ({ data: f.data, error: f.error, okAt: f.okAt })
  const music = () => { const all = heard(); return { data: nowOn(), error: all.length > 0 && all.every((h) => h.error) ? all[0]!.error : null, okAt: Math.max(0, ...all.map((h) => h.okAt)) } }
  return {
    calendar: of(l.calendar), weather: of(l.weather), github: of(l.github),
    ...((isDemo || caps.gmail) && { mail: { ...of(l.mail), data: l.mail.data?.filter((m) => !m.box).map((m) => ({ unread: m.unread })) ?? null } }),
    ...(canHear() && { media: music() }),
    // The same things the briefing widget lists next to the calendar and the person's own lists.
    also: { events: alsoOn(l.calendar.data?.events ?? []), due: alsoDated().map((d) => ({ title: d.title, at: d.at, day: 'day' in d, widget: d.from === 'Applications' ? 'jobs' as const : 'assignments' as const })) },
  }
}
/** Each of these only asks again when its last answer has become old, however often this is called. */
const freshen = () => Promise.all([refresh('calendar'), refresh('weather'), refresh('github'), ...(isDemo || caps.gmail ? [refresh('mail')] : []), listen()])

/*
 * A buddy in a window of its own may not ask for mail or a calendar. The main window has them, and tells it when asked.
 */
let told: Live = {}
const line = caps.desktop && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(`${PREFIX}buddy`) : null
let answered: (() => void) | null = null
if (line) line.onmessage = (e: MessageEvent<'facts' | Live>) => {
  if (own) { if (e.data && typeof e.data === 'object') { told = e.data; answered?.() } }
  else if (e.data === 'facts' && platform.role === 'main') void freshen().then(() => line.postMessage(loaded()))
}
/** Sees to it that what it is about to talk about is not old. */
export const lookAround = async (): Promise<unknown> => (!own ? freshen() : new Promise<void>((ok) => { answered = ok; line?.postMessage('facts'); setTimeout(ok, 3000) }))

/** This visit. It goes on when the page changes modes, and a new one begins after an hour away. */
let visit: Facts['visit']
let touched = 0
export const touch = () => { touched = Date.now() }
const AWAY = 3600e3
export function arriveHere(now = Date.now()) {
  const { seen } = useBuddy.getState()
  if (visit && now - seen < AWAY) return
  visit = { from: now, before: seen || null }
  touched = now
}
export const markSeen = (now = Date.now()) => { if (now - useBuddy.getState().seen > 30e3) useBuddy.setState({ seen: now }) }

export function gather(now = Date.now()): Facts {
  const s = settings()
  const { tasks, deadlines, reminders, focusLog, doneLog, timer } = useData.getState()
  return {
    now, name: s.name, h24: s.clock24, celsius: s.celsius, tasks, deadlines, reminders, focusLog, doneLog, timer,
    signals: useNotifs.getState().list, ...(own ? told : loaded()), visit, touchedAt: touched || undefined, quiet: !!quietNow(s, new Date(now)),
  }
}

/** What was said, counting the summary of the day that may have come as a signal: a buddy does not say good morning after that. */
export function remembered(memory: Memory, sent: Record<string, number>, now: number): Memory {
  const day = dayKey(now)
  const at = sent[`brief:${day}`]
  return at ? { ...memory, at: { ...memory.at, [`briefing:${day}`]: at } } : memory
}
