import { useEffect } from 'react'
import { parseICal } from '../core/ical'
import { fetchWeather } from '../core/weather'
import { caps, platform } from '../platform'
import { isDemo } from '../platform/storage'
import type { Result } from '../platform/types'
import { useData } from '../store/data'
import { setFeed, useLive, type FeedName, type LiveState } from '../store/live'
import { settings } from '../store/settings'

const DAY = 86400e3
type Loader = () => Promise<Result<any>>

const loaders: Record<FeedName, Loader> = {
  calendar: async () => {
    const from = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime() - 7 * DAY
    const to = Date.now() + 60 * DAY
    const file = useData.getState().icsFile
    if ((await platform.secrets.present()).ical) return platform.calendar(from, to)
    if (!file) return { ok: false, error: '' }
    try { return { ok: true, data: parseICal(file.text, from, to) } } catch { return { ok: false, error: 'That .ics file could not be read.' } }
  },
  github: async () => {
    if (!settings().githubUser && !(await platform.secrets.present()).github) return { ok: false, error: '' }
    return platform.github(settings().githubUser)
  },
  mail: async () => ((await platform.secrets.present()).gmail ? platform.mail.fetch(settings().mailQuery) : { ok: false, error: '' }),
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
}

/** How old a copy can get before a visible widget asks again. */
const STALE: Record<FeedName, number> = {
  calendar: 10 * 60e3, github: 5 * 60e3, mail: 5 * 60e3, weather: 20 * 60e3, tokens: 3 * 60e3, stats: 2000, media: 3000, officialClaude: 30 * 60e3, officialCodex: 30 * 60e3,
}
const supported = (k: FeedName) => (k === 'stats' ? caps.stats : k === 'media' ? caps.nowPlaying : k === 'tokens' ? caps.logs : k === 'mail' ? caps.gmail : k.startsWith('official') ? caps.usageApi : true)

const busy = new Map<FeedName, Promise<void>>()
/** An empty error means "not connected", which widgets show as an invitation rather than a fault. */
export function refresh(k: FeedName, force = false): Promise<void> {
  const cur = useLive.getState()[k]
  if (busy.has(k)) return busy.get(k)!
  if (!force && Date.now() - cur.at < STALE[k]) return Promise.resolve()
  const p = (async () => {
    setFeed(k, { busy: true } as Partial<LiveState[typeof k]>)
    let r: Result<any>
    if (isDemo) r = await import('./demo').then((d) => d.demoFeed(k))
    else if (!supported(k)) r = { ok: false, error: '' }
    else r = await loaders[k]().catch((e: Error) => ({ ok: false as const, error: e.message || 'Something went wrong.' }))
    setFeed(k, (r.ok ? { data: r.data, error: null, busy: false, at: Date.now() } : { error: r.error, busy: false, at: Date.now(), ...(r.error === '' && { data: null }) }) as Partial<LiveState[typeof k]>)
    if (k === 'stats' && r.ok) {
      useLive.setState((s) => ({ history: { cpu: [...s.history.cpu, r.data.cpu].slice(-60), mem: [...s.history.mem, r.data.memUsed / r.data.memTotal].slice(-60) } }))
    }
  })().finally(() => busy.delete(k))
  busy.set(k, p)
  return p
}

/** Keeps a feed fresh for as long as something on screen uses it. */
export function useFeed<K extends FeedName>(k: K): LiveState[K] {
  useEffect(() => {
    void refresh(k)
    const t = setInterval(() => { if (!document.hidden) void refresh(k) }, Math.max(STALE[k], 2000))
    return () => clearInterval(t)
  }, [k])
  return useLive((s) => s[k])
}
