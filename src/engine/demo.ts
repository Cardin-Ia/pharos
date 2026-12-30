import type { UsageBucket } from '../core/tokens/types'
import { localDay } from '../core/tokens/collector'
import type { CalEvent } from '../core/types'
import type { Result } from '../platform/types'
import { demoTrack } from '../platform/demo'
import { useData } from '../store/data'
import { useDeck } from '../store/deck'
import type { FeedName } from '../store/live'
import { useNotifs } from '../store/notifs'
import { settings } from '../store/settings'
import { uid } from '../store/persist'
import { seedLife } from './demo-life'
import { seedThings } from './demo-things'

/** Everything here is made up. It only loads in demo mode, which always shows a label. */
const H = 3600e3
const D = 86400e3
const day0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime() }
const rnd = (seed: number) => { const x = Math.sin(seed * 127.1) * 43758.5453; return x - Math.floor(x) }

export function seedDemo() {
  if (settings().welcomed) return
  const now = Date.now()
  settings().set({ welcomed: true, place: { name: 'Alexandria', lat: 31.2, lon: 29.92 }, githubUser: 'demo', quiet: { ...settings().quiet, enabled: false }, brief: false, budget: { on: true, amount: 120, period: 'month' } })
  useDeck.getState().addStarters()
  seedThings()
  seedLife()
  useData.setState({
    tasks: [
      { id: uid(), title: 'Finish problem set 6', done: false, createdAt: now - D, due: day0() + 17 * H + (now > day0() + 16 * H ? D : 0) },
      { id: uid(), title: 'Reply to the lab about Thursday', done: false, createdAt: now - 5 * H },
      { id: uid(), title: 'Fix the flaky upload test', done: false, createdAt: now - 6 * H },
      { id: uid(), title: 'Book train home', done: false, createdAt: now - 2 * D },
      { id: uid(), title: 'Print lecture notes', done: true, createdAt: now - 2 * D, doneAt: now - 3 * H },
    ],
    deadlines: [
      { id: uid(), title: 'Compilers project', at: day0() + 2 * D + 23.98 * H, createdAt: now - 12 * D, tag: 'School' },
      { id: uid(), title: 'Internship application', at: day0() + 6 * D + 17 * H, createdAt: now - 15 * D, tag: 'Career' },
      { id: uid(), title: 'Ship version 2', at: day0() + 13 * D + 12 * H, createdAt: now - 20 * D, tag: 'Side project' },
      { id: uid(), title: 'Flight home', at: day0() + 24 * D + 9 * H, createdAt: now - 30 * D, tag: 'Life' },
    ],
    notes: [
      { id: uid(), text: 'Ideas for the talk\n\nStart with the bug, not the fix.\nShow the graph before explaining it.', updatedAt: now - H, tint: 0 },
      { id: uid(), text: 'Groceries\neggs, rice, limes, coffee', updatedAt: now - 9 * H, tint: 3 },
    ],
    focusLog: Array.from({ length: 34 }, (_, i) => ({ at: now - Math.floor(i / 2.4) * D - (i % 3) * 2 * H - H, minutes: i % 4 === 3 ? 50 : 25 })),
  })
  const n = (title: string, body: string, source: string, kind: any, priority: any, ago: number) => ({ id: uid(), title, body, source, kind, priority, ts: now - ago, read: ago > 2 * H })
  useNotifs.setState({
    list: [
      n('Interview slots for next week', 'Marisol Etchegaray, Tidewater Labs', 'Inbox', 'mail', 'high', 12 * 60e3),
      n('Review requested: retry uploads', 'harbor/uploader · review requested', 'GitHub', 'code', 'normal', 40 * 60e3),
      n('Nightly backup finished', '4.2 GB in 6 min', 'backup.sh', 'success', 'low', 3 * H),
      n('Compilers project is in 2 days', '', 'Deadlines', 'deadline', 'normal', 4 * H),
    ],
  })
}

function buckets(): UsageBucket[] {
  const out: UsageBucket[] = []
  const mix = [
    ['claude', 'claude-opus-5-6', 'uploader', 1], ['claude', 'claude-sonnet-5-6', 'compilers', 0.7],
    ['codex', 'gpt-6.2-sol', 'uploader', 0.55], ['claude', 'claude-haiku-5-5', 'site', 0.4],
    ['gemini', 'gemini-3.8-flash', 'site', 0.6], ['grok', 'grok-4.7', 'compilers', 0.5],
    ['claude', 'claude-nova-9', 'site', 0.15],
  ] as const
  for (let i = 0; i < 90; i++) {
    const d = day0() - i * D
    const weekend = [0, 6].includes(new Date(d).getDay()) ? 0.35 : 1
    mix.forEach(([provider, model, project, w], m) => {
      const k = rnd(i * 7 + m * 13 + 3) * w * weekend
      if (k < 0.1) return
      out.push({ day: localDay(d + 12 * H), provider, model, project, ctx: 0, fast: false, input: Math.round(k * 90_000), output: Math.round(k * 62_000), cacheRead: Math.round(k * 6_400_000), cacheWriteShort: provider === 'gemini' || provider === 'grok' ? 0 : Math.round(k * 310_000), cacheWriteLong: 0, reasoning: 0, requests: Math.round(k * 130) + 1 })
    })
  }
  return out
}

function events(): CalEvent[] {
  const t = day0()
  const e = (title: string, d: number, h: number, len: number, location?: string): CalEvent => ({ uid: `${title}${d}`, title, start: t + d * D + h * H, end: t + d * D + (h + len) * H, allDay: false, location })
  return [
    e('Compilers lecture', 0, 10, 1.25, 'Hall 4'), e('Lunch with Ines', 0, 12.5, 1), e('Lab', 0, 15, 2, 'Room 210'), e('Climbing', 0, 19, 1.5), e('Late study group', 0, 22, 1.5, 'Library'),
    e('Office hours', 1, 11, 1), e('Demo rehearsal', 1, 16, 1), e('Compilers lecture', 2, 10, 1.25, 'Hall 4'), e('Dentist', 3, 9.5, 0.5), e('Interview', 5, 14, 1),
    { uid: 'hol', title: 'Regatta weekend', start: t + 4 * D, end: t + 6 * D, allDay: true },
  ]
}

const started = Date.now()
export async function demoFeed(k: FeedName): Promise<Result<any>> {
  const now = Date.now()
  const wave = (s: number, a: number, b: number) => a + (b - a) * (0.5 + 0.3 * Math.sin((now - started) / 4100 + s) + 0.2 * Math.sin((now - started) / 1700 + s * 2))
  switch (k) {
    case 'calendar': return { ok: true, data: { events: events(), from: day0() - 400 * D, to: day0() + 400 * D } }
    case 'weather': return {
      ok: true, data: {
        now: { temp: 19, feels: 18, code: 2, wind: 14, humidity: 61, day: true }, today: { hi: 22, lo: 13, rain: 20, sunrise: day0() + 6.8 * H, sunset: day0() + 17.2 * H },
        hours: Array.from({ length: 24 }, (_, i) => ({ at: Math.floor(now / H) * H + i * H, temp: 17 + 4 * Math.sin((new Date(now + i * H).getHours() - 8) / 3.8), code: [0, 1, 2, 3, 61, 2][Math.floor(i / 4)], rain: i > 14 && i < 20 ? 60 : 5 })),
        days: Array.from({ length: 6 }, (_, i) => ({ day: localDay(day0() + i * D + 12 * H), hi: 22 - i, lo: 13 - (i % 3), code: [2, 0, 61, 3, 1, 0][i], rain: [20, 0, 70, 30, 5, 0][i] })),
      },
    }
    case 'github': return {
      ok: true, data: {
        login: 'demo', unread: 3, unreadMore: false, partial: false, notices: [], days: Array.from({ length: 28 }, (_, i) => ({ day: localDay(day0() - (27 - i) * D + 12 * H), count: Math.floor(rnd(i + 1) * 9) })),
        items: [['Pushed to main', 'push', 'harbor/uploader', 1], ['Opened pull request #214', 'pr', 'harbor/uploader', 3], ['Reviewed pull request #209', 'review', 'harbor/site', 7], ['Commented on: Retry logic drops last chunk', 'comment', 'harbor/uploader', 22], ['Released v1.8.0', 'release', 'harbor/site', 30]]
          .map(([title, type, repo, h], i) => ({ id: String(i), title, type, repo, at: now - (h as number) * H, url: 'https://github.com/' })),
      },
    }
    case 'mail': return {
      ok: true, data: [['Marisol Etchegaray', 'Interview slots for next week', 'Would Tuesday or Wednesday afternoon work for a first chat?', 0.2, true], ['Tidewater Labs', 'We got your application', 'Thanks for applying to the summer program.', 26, false], ['Career Center', 'Resume review confirmed', 'See you Friday at 2.', 50, false]]
        .map(([from, subject, snippet, h, unread], i) => ({ id: String(i), from, subject, snippet, at: now - (h as number) * H, unread, url: 'https://mail.google.com/' })),
    }
    case 'tokens': return { ok: true, data: { buckets: buckets(), files: 0, duplicates: 0, roots: [], scannedAt: now, errors: [] } }
    case 'stats': return { ok: true, data: { cpu: wave(0, 0.08, 0.52), memUsed: wave(2, 9.5, 11) * 1e9, memTotal: 16e9, diskUsed: 311e9, diskTotal: 512e9, uptime: 187_000, cores: Array.from({ length: 8 }, (_, i) => wave(i * 1.7, 0.04, 0.8)), net: { down: wave(1, 2e5, 4.2e6), up: wave(4, 4e4, 6e5) }, self: { cpu: 0.012, mem: 240e6 } } }
    case 'media': return { ok: true, data: demoTrack() }
    default: return { ok: false, error: '' }
  }
}
