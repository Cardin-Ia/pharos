import { onDay } from '../core/classes'
import { still, nudgeDue, type Here } from '../core/nudges'
import { quietNow } from '../core/notify'
import { dayKey, plusDays } from '../core/numbers'
import { valuesOf } from '../core/options'
import { applyBy, followUps, type Cup } from '../core/things'
import { span } from '../core/timers'
import type { CalEvent } from '../core/types'
import { PREFIX } from '../platform/storage'
import { useData } from '../store/data'
import { activeProfile, useLayout } from '../store/layout'
import { fresh, land, notify, useNotifs } from '../store/notifs'
import { transact } from '../store/persist'
import { settings } from '../store/settings'
import { useThings } from '../store/things'
import { options as nudges } from '../widgets/more/nudges'
import { dueElsewhere, eventsElsewhere } from './links'

/** Classes of the coming days as events, today and tomorrow unless told otherwise, apart from the ones that are in the calendar already. */
export function classEvents(now = Date.now(), known: CalEvent[] = [], days = 2): CalEvent[] {
  const all = useThings.getState().classes
  if (!all.length) return []
  const same = (a: string, b: string) => a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase())
  return Array.from({ length: days }, (_, i) => onDay(all, plusDays(now, i))).flat().filter((s) => !known.some((e) => e.start === s.start && same(e.title, s.course.title)))
    .map((s) => ({ uid: `class:${s.course.id}:${dayKey(s.start)}:${s.course.from}`, title: s.course.title, start: s.start, end: s.end, allDay: false, location: s.course.room, calendar: 'Classes' }))
}
/** Events next to the ones in the calendar: from connections, and classes. */
export const alsoOn = (known: CalEvent[] = []) => { const theirs = eventsElsewhere(known); return [...theirs, ...classEvents(Date.now(), [...known, ...theirs])] }
/** What is due next to the person's own deadlines. */
export const alsoDue = () => [...dueElsewhere(), ...applyBy(useThings.getState().jobs).map((x) => ({ ...x, id: `apply:${x.id}`, createdAt: 0, from: 'Applications' }))]
/** The same with the days to write to somebody again. */
export const alsoDated = () => [...alsoDue(), ...followUps(useThings.getState().jobs).map((x) => ({ ...x, id: `follow:${x.id}`, createdAt: 0, from: 'Applications' }))]

/** Takes timers off that are done, and says so once. */
export async function checkTimers(now: number) {
  const over = (t: { endsAt?: number }) => !!t.endsAt && t.endsAt <= now
  if (!useThings.getState().timers.some(over)) return
  await transact([useThings, useNotifs], (s, n) => {
    let next: Pick<typeof n, 'list' | 'sent'> = n
    // One that ended half a day ago, as in an old backup, is only marked as done.
    for (const t of s.timers.filter((x) => over(x) && now - x.endsAt! < 12 * 3600e3)) {
      const late = now - t.endsAt! > 5 * 60e3
      next = land(next, fresh({ title: t.label ? `${t.label}: time is up` : `Your ${span(t.total)} timer is done`, body: late ? 'It ended while Pharos was closed or asleep.' : undefined, source: 'Timers', kind: 'focus', priority: 'high', own: true }, now), now) ?? next
    }
    return [[{ timers: s.timers.map((t) => (over(t) ? { id: t.id, label: t.label, total: t.total, rang: t.endsAt } : t)) }, { list: next.list, sent: next.sent }], null]
  })
}

function checkFollowUps(now: number) {
  if (new Date(now).getHours() < 9) return
  const today = dayKey(now)
  for (const f of followUps(useThings.getState().jobs)) {
    if (f.day > today || now - f.at > 7 * 86400e3) continue
    notify({ title: f.title, body: [f.of, f.day < today ? `This was for ${new Date(f.at).toLocaleDateString(undefined, { weekday: 'long' })}.` : 'You wanted to write again today.'].filter(Boolean).join('. '), source: 'Applications', kind: 'info', url: f.url, dedupeKey: `follow:${f.id}:${f.day}` })
  }
}

const HERE = `${PREFIX}here`
const here = (): Here | null => { try { const h = JSON.parse(localStorage.getItem(HERE) ?? ''); return typeof h?.from === 'number' && typeof h?.seen === 'number' ? h : null } catch { return null } }
/** Notes that somebody is using Pharos, for all tabs together. Only when, never what, and at most every ten seconds. */
export function watchHere() {
  let last = 0
  const sign = () => { const now = Date.now(); if (now >= last && now - last < 10_000) return; last = now; try { localStorage.setItem(HERE, JSON.stringify(still(here(), now))) } catch { /* Full or blocked. Then there are no nudges. */ } }
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const) addEventListener(e, sign, { passive: true })
}

const SAY: Record<keyof Cup, { source: string; title: string }> = { water: { source: 'Water', title: 'Time for some water' }, breaks: { source: 'Breaks', title: 'Time to look up for a bit' } }
function checkNudges(now: number) {
  const w = activeProfile(useLayout.getState()).pages.flatMap((p) => p.items).flatMap((i) => i.widgets).filter((x) => x.type === 'nudges').map((x) => valuesOf(nudges, x.set))
  if (!w.some((o) => o.water || o.breaks) || quietNow(settings(), new Date(now))) return
  // Somebody in the middle of a focus block, or on a break, is left alone.
  if (useData.getState().timer?.endsAt) return
  const s = useThings.getState()
  for (const what of ['water', 'breaks'] as const) {
    // One widget may be for water and another for breaks.
    const o = w.find((x) => x[what] && (x.what === 'both' || x.what === what))
    if (!o) continue
    const n = s.cups[dayKey(now)]?.[what] ?? 0
    if (what === 'water' && n >= o.goal) continue
    const due = nudgeDue({ here: here(), now, every: o[what], had: s.cupAt[what], said: s.nudged[what] })
    if (!due) continue
    useThings.setState((x) => ({ nudged: { ...x.nudged, [what]: now } }))
    const { source, title } = SAY[what]
    // The new one takes the place of the last, so they never pile up.
    useNotifs.getState().dismiss(useNotifs.getState().list.filter((x) => x.source === source && !x.dismissedAt).map((x) => x.id))
    const min = Math.round((now - due.since) / 60e3)
    notify({ title, reason: what === 'water' ? 'Water reminders are on.' : 'Break reminders are on.', body: what === 'water' ? `${n} of ${o.goal} glasses today.` : due.had ? `${min} minutes since your last break.` : `You have been here for ${min} minutes.`, source, kind: 'info', priority: 'low' })
  }
}

/** Everything the everyday widgets have to say. The engine calls this once a second. */
export function checkEveryday(now: number) {
  checkFollowUps(now)
  checkNudges(now)
}
