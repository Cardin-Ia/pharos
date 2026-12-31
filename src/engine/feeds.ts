import { waitsFor } from '../connect/sources/gmailweb'
import { useEffect } from 'react'
import { parseICal } from '../core/ical'
import { fetchWeather } from '../core/weather'
import { caps, platform } from '../platform'
import { hear, say } from '../platform/channel'
import { isDemo } from '../platform/storage'
import type { Result } from '../platform/types'
import { useBulk } from '../store/data'
import type { CalEvent } from '../core/types'
import { clearFeed, setFeed, useLive, type FeedName, type LiveState } from '../store/live'
import { settled } from '../store/persist'
import { settings } from '../store/settings'
import { localCalendar, setCalendar } from './calendars'

const DAY = 86400e3
type Loader = () => Promise<Result<any>>

/** The stretch of calendar that is loaded: from last month until two months ahead, and wider once someone looks further. */
const month = (off: number) => new Date(new Date().getFullYear(), new Date().getMonth() + off, 1).getTime()
const reach = { from: month(-1), to: month(3) }
/** The furthest day looked at here. Another window sends it along each time, because Main does the reading. */
let far: number | undefined
function widen(t: number) {
  if (t >= reach.from && t + 7 * DAY <= reach.to) return false
  reach.from = Math.min(reach.from, t - 31 * DAY)
  reach.to = Math.max(reach.to, t + 62 * DAY)
  return true
}
/** Makes sure this day is loaded. */
export function reachTo(t: number) {
  if (!widen(t)) return
  far = t
  void refresh('calendar', true)
}

const loaders: Record<FeedName, Loader> = {
  calendar: async () => {
    const { from, to } = reach
    const file = useBulk.getState().icsFile
    const wrap = (events: CalEvent[], note?: string) => ({ ok: true as const, data: { events, from, to }, note })
    const cut: string[] = []
    const fromFile = (note?: string) => { try { const events = parseICal(file!.text, from, to, undefined, (t) => cut.push(t)); return wrap(events, [note, cut.length && `${cut.join(', ')} repeats too often to show in full.`].filter(Boolean).join(' ') || undefined) } catch { return { ok: false as const, error: 'That .ics file could not be read.' } } }
    if ((await platform.secrets.present()).ical) {
      const r = await platform.calendar(from, to)
      if (r.ok) return wrap(r.data)
      return file ? fromFile(`The calendar link did not work, so these come from ${file.name}.`) : r
    }
    return file ? fromFile() : { ok: false, error: '' }
  },
  github: async () => {
    if (!settings().githubUser && !(await platform.secrets.present()).github) return { ok: false, error: '' }
    return platform.github(settings().githubUser)
  },
  mail: async () => {
    if (!(await platform.secrets.present()).gmail) return { ok: false, error: '' }
    const r = await platform.mail.fetch(waitsFor(settings().mailQuery))
    if (!r.ok) return r
    const seen = new Set(r.data.map((m) => m.id)), was = useLive.getState().mail.data ?? []
    const more = await Promise.all((['drafts', 'sent', 'inbox'] as const).map(async (box) => { const x = await platform.mail.fetch(`in:${box}`); return x.ok ? x.data.map((m) => ({ ...m, box })) : was.filter((m) => m.box === box) }))
    return { ok: true, data: [...r.data, ...more.flat().filter((m) => !seen.has(m.id) && seen.add(m.id))] }
  },
  weather: async () => {
    const p = settings().place
    if (!p) return { ok: false, error: '' }
    try { return { ok: true, data: await fetchWeather(p.lat, p.lon) } } catch (e) { return { ok: false, error: e instanceof TypeError ? 'You seem to be offline.' : (e as Error).message } }
  },
  tokens: () => platform.tokens(),
  stats: () => platform.stats(),
  media: () => platform.media.read(),
  officialClaude: async () => ((await platform.secrets.present()).anthropicAdmin ? platform.officialUsage('claude', 30) : { ok: false, error: '' }),
  officialCodex: async () => ((await platform.secrets.present()).openaiAdmin ? platform.officialUsage('codex', 30) : { ok: false, error: '' }),
  officialGrok: async () => {
    if (!(await platform.secrets.present()).xaiManagement) return { ok: false, error: '' }
    return settings().xaiTeam ? platform.officialUsage('grok', 30, settings().xaiTeam) : { ok: false, error: 'xAI also needs your team ID. Add it under Settings, Connections.' }
  },
}

/** How old a copy can get before a visible widget asks again. */
const STALE: Record<FeedName, number> = {
  calendar: 10 * 60e3, github: 5 * 60e3, mail: 5 * 60e3, weather: 20 * 60e3, tokens: 3 * 60e3, stats: 2000, media: 3000, officialClaude: 30 * 60e3, officialCodex: 30 * 60e3, officialGrok: 30 * 60e3,
}
/** OpenAI lets a browser read an organization's own figures. The other two do not. */
export const reports = (k: FeedName) => caps.usageApi || (k === 'officialCodex' && !isDemo)
const supported = (k: FeedName) => (k === 'stats' ? caps.stats : k === 'media' ? caps.nowPlaying : k === 'tokens' ? caps.logs : k === 'mail' ? caps.gmail : k.startsWith('official') ? reports(k) : true)

/** In the desktop app only the main window may read accounts, logs and the computer. The others ask it, so each is also read once. */
export const second = caps.desktop && platform.role !== 'main' && !isDemo
const waits = new Map<string, () => void>()
export const fromMain = (want: string, link?: true, force = false, day?: number) => new Promise<void>((ok) => { const k = `${link ? 'link ' : ''}${want}`; waits.get(k)?.(); const t = setTimeout(ok, 4000); waits.set(k, () => { clearTimeout(t); ok() }); say({ want, ...(link && { link }), force, ...(day !== undefined && { day }) }) })
export const answered = (k: string) => { waits.get(k)?.(); waits.delete(k) }

const busy = new Map<FeedName, { run: number; done: Promise<void> }>()
let runs = 0
/** When each feed was last asked for. Counting from the answer instead would make every second look come too early and be skipped. */
const asked = new Map<FeedName, number>()
/**
 * An empty error means "not connected", which widgets show as an invitation rather than a fault.
 * A forced refresh always starts over. Whatever an older request brings back after that is thrown away,
 * so an account that was just disconnected cannot show up again.
 */
export function refresh(k: FeedName, force = false): Promise<void> {
  if (import.meta.env.MODE === 'mirror') return Promise.resolve()
  if (second) return fromMain(k, undefined, force, k === 'calendar' ? far : undefined)
  const cur = k === 'calendar' ? localCalendar : useLive.getState()[k]
  const now = busy.get(k)
  if (now && !force) return now.done
  if (!force && cur.at && Date.now() - (asked.get(k) ?? 0) < STALE[k] - 50) return Promise.resolve()
  asked.set(k, Date.now())
  const run = ++runs
  const current = () => busy.get(k)?.run === run
  const done = (async () => {
    if (k === 'calendar') setCalendar({ busy: true })
    else setFeed(k, { busy: true } as Partial<LiveState[typeof k]>)
    await null
    let r: Result<any>
    if (isDemo) r = await import('./demo').then((d) => d.demoFeed(k))
    else if (!supported(k)) r = { ok: false, error: '' }
    else r = await loaders[k]().catch((e: Error) => ({ ok: false as const, error: e.message || 'Something went wrong.' }))
    if (!current()) return
    busy.delete(k)
    const at = Date.now()
    const patch = r.ok ? { data: r.data, error: null, note: r.note ?? null, busy: false, at, okAt: at } : { error: r.error, busy: false, at, ...(r.error === '' && { data: null, note: null }) }
    if (k === 'calendar') setCalendar(patch)
    else setFeed(k, patch)
    if (k === 'stats' && r.ok) {
      const d = r.data
      const on = (all: number[], v: number | undefined) => (v === undefined ? all : [...all, v].slice(-60))
      useLive.setState(({ history: h }) => ({ history: { cpu: on(h.cpu, d.cpu), mem: on(h.mem, d.memUsed / d.memTotal), down: on(h.down, d.net?.down), up: on(h.up, d.net?.up) } }))
    }
  })()
  busy.set(k, { run, done })
  return done
}

const restart = (k: FeedName) => { busy.delete(k); if (k === 'calendar') setCalendar(); else clearFeed(k); return refresh(k, true) }
/** For when the account, place or link behind a feed changes: what was shown goes at once, in every window, then it loads again. */
export function reload(k: FeedName): Promise<void> {
  // Others hear of it once the change itself is saved, or they would load the old account again.
  void settled().then(() => say({ reload: k }))
  return restart(k)
}
hear((w) => { if ('reload' in w && Object.hasOwn(loaders, w.reload)) void settled().then(() => restart(w.reload as FeedName)) })

hear((w) => {
  // Somebody pressed a button of the pretend player in another window.
  if ('demoPlayer' in w && isDemo && useLive.getState().media.at) void refresh('media', true)
  if ('want' in w && !w.link && caps.desktop && platform.role === 'main' && Object.hasOwn(loaders, w.want)) { const k = w.want as FeedName; const more = k === 'calendar' && Number.isFinite(w.day) && widen(w.day!); void refresh(k, more || w.force === true).then(() => { const s = useLive.getState(); say({ have: k, feed: k === 'calendar' ? localCalendar : s[k], ...(k === 'stats' && { history: s.history }) }) }) }
  if ('have' in w && !w.link && second && Object.hasOwn(loaders, w.have)) {
    // Connected calendars come on their own, so this is only the part from a file or link.
    if (w.have === 'calendar') setCalendar(w.feed as LiveState['calendar'])
    else useLive.setState({ [w.have]: w.feed, ...(w.history ? { history: w.history } : {}) } as Partial<LiveState>)
    answered(w.have)
  }
})

const setup = () => { const s = settings(); return { weather: [s.place], github: [s.githubUser], mail: [s.mailQuery], officialGrok: [s.xaiTeam], calendar: [useBulk.getState().icsFile] } }
/** Around anything that can replace a lot of settings at once, like a backup. A feed whose place or account is another one after it starts over. */
export async function keepFeedsRight<T>(work: () => Promise<T>): Promise<T> {
  const was = setup()
  const out = await work()
  const is = setup()
  for (const k of Object.keys(is) as (keyof typeof is)[]) if (JSON.stringify(was[k]) !== JSON.stringify(is[k])) void reload(k)
  return out
}

/** Keeps a feed fresh for as long as something on screen uses it. */
export function useFeed<K extends FeedName>(k: K): LiveState[K] {
  useEffect(() => {
    if (import.meta.env.MODE === 'mirror') return
    void refresh(k)
    const t = setInterval(() => { if (!document.hidden) void refresh(k) }, Math.max(STALE[k], 2000))
    // Back from another window, where something may have been paused or changed.
    const back = () => { if (!document.hidden) void refresh(k) }
    document.addEventListener('visibilitychange', back)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back) }
  }, [k])
  return useLive((s) => s[k])
}
