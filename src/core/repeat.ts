import type { Repeat } from './types'
import { clockText } from './when'

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const WORKDAYS = [1, 2, 3, 4, 5]
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
/** Which week a day is in, counted from Sunday. Goes by the calendar, so a clock change does not shift it. */
const week = (d: Date) => Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400e3 + 4) / 7)

/** The next time after `after`. It keeps to the hour on the clock, also when the clocks change. */
export function nextTime(at: number, r: Repeat, after: number): number {
  const n = clamp(Math.round(r.n) || 1, 1, 999)
  if (r.every === 'hour') return at > after ? at : at + Math.ceil((after - at + 1) / (n * 3600e3)) * n * 3600e3
  const first = new Date(at)
  // `at` may be an hour off on the day the clocks go forward, so what was meant goes first.
  const on = (y: number, m: number, d: number) => (r.clock === undefined ? new Date(y, m, d, first.getHours(), first.getMinutes(), first.getSeconds()) : new Date(y, m, d, 0, r.clock))
  if (r.every === 'day' || r.every === 'week') {
    const days = r.every === 'week' ? (r.days?.length ? r.days : [first.getDay()]) : null
    const start = new Date(Math.max(at, after))
    const gap = Math.round((Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()) - Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) / 86400e3)
    for (let i = days ? gap : Math.floor(gap / n) * n; ; i += days ? 1 : n) {
      const d = on(first.getFullYear(), first.getMonth(), first.getDate() + i)
      if (days && (!days.includes(d.getDay()) || (week(d) - week(first)) % n)) continue
      if (d.getTime() > after && d.getTime() >= at) return d.getTime()
    }
  }
  const months = r.every === 'year' ? 12 * n : n
  const day = r.day ?? first.getDate()
  const now = new Date(after)
  const gone = Math.max(0, (now.getFullYear() - first.getFullYear()) * 12 + now.getMonth() - first.getMonth())
  for (let i = Math.floor(gone / months) * months; ; i += months) {
    const last = new Date(first.getFullYear(), first.getMonth() + i + 1, 0).getDate()
    const t = on(first.getFullYear(), first.getMonth() + i, Math.min(day, last)).getTime()
    if (t > after && t >= at) return t
  }
}

const list = (x: string[]) => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`)
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x))

/** "every day", "every weekday", "every Mon and Wed", "every 2 weeks on Fri" */
export function repeatText(r: Repeat): string {
  const lead = r.n === 1 ? `every ${r.every}` : r.n === 2 && r.every === 'day' ? 'every other day' : `every ${r.n} ${r.every}s`
  if (r.every !== 'week' || !r.days?.length) return lead
  if (same(r.days, WORKDAYS)) return r.n === 1 ? 'every weekday' : `${lead} on weekdays`
  if (same(r.days, [0, 6])) return r.n === 1 ? 'every weekend day' : `${lead} on weekends`
  const names = list([...r.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => SHORT[d]!))
  return r.n === 1 ? `every ${names}` : `${lead} on ${names}`
}
/** "every day at 9 AM" */
export const repeatAt = (r: Repeat, at: number, h24 = false) => (r.every === 'hour' ? repeatText(r) : `${repeatText(r)} at ${clockText(r.clock === undefined ? at : new Date(2026, 0, 1, 0, r.clock).getTime(), h24)}`)
/** Adds the hour that was meant to a repeat from before it was kept. An hour count has none, it goes by real time. */
export const keepClock = (r: Repeat, at: number): Repeat => (r.every === 'hour' || r.clock !== undefined ? r : { ...r, clock: new Date(at).getHours() * 60 + new Date(at).getMinutes() })

const DAY = `(?:${DAYS.map((d) => `${d}s?`).join('|')}|sun|mon|tues?|wed|thu(?:rs)?|fri|sat)`
const which = (s: string) => DAYS.findIndex((d) => d.startsWith(s.toLowerCase().slice(0, 3)))

/** Pulls words like "every day", "every other week" or "weekly" out of a sentence. */
export function parseRepeat(text: string): { repeat: Repeat; rest: string } | null {
  const s = ` ${text.trim()} `
  const cut = (m: RegExpMatchArray, repeat: Repeat) => ({ repeat, rest: s.replace(m[0], ' ').replace(/\s+/g, ' ').trim() })
  let m = s.match(new RegExp(`\\s(?:every|each)\\s+(other\\s+)?(${DAY}(?:(?:\\s*,\\s*|\\s*,?\\s+and\\s+|\\s*&\\s*)${DAY})*)(?=[\\s,.])`, 'i'))
  if (m) return cut(m, { every: 'week', n: m[1] ? 2 : 1, days: [...new Set(m[2]!.match(new RegExp(DAY, 'gi'))!.map(which))] })
  m = s.match(/\s(?:(?:every|each|on)\s+)?weekdays?(?=[\s,.])/i)
  if (m) return cut(m, { every: 'week', n: 1, days: WORKDAYS })
  m = s.match(/\s(?:every|each)\s+weekends?(?=[\s,.])/i)
  if (m) return cut(m, { every: 'week', n: 1, days: [0, 6] })
  m = s.match(/\s(?:every|each)\s+(other\s+|\d{1,3}\s*)?(hour|hr|h|day|d|week|month|year)s?(?=[\s,.])/i)
  if (m) {
    const n = !m[1] ? 1 : /other/i.test(m[1]) ? 2 : +m[1]
    const u = m[2]!.toLowerCase()
    return n ? cut(m, { every: u.startsWith('h') ? 'hour' : u === 'd' ? 'day' : (u as Repeat['every']), n }) : null
  }
  m = s.match(/\s(hourly|daily|weekly|monthly|yearly|annually|every\s*day|nightly)(?=[\s,.])/i)
  if (!m) return null
  const w = m[1]!.toLowerCase()
  return cut(m, { every: w.startsWith('hour') ? 'hour' : w.startsWith('week') ? 'week' : w.startsWith('month') ? 'month' : w.startsWith('year') || w.startsWith('ann') ? 'year' : 'day', n: 1 })
}

/** A repeat from a file or an old copy, or undefined when it makes no sense. */
export function cleanRepeat(o: any): Repeat | undefined {
  if (!o || !['hour', 'day', 'week', 'month', 'year'].includes(o.every) || !Number.isInteger(o.n) || o.n < 1 || o.n > 999) return undefined
  const days = Array.isArray(o.days) ? [...new Set<number>(o.days.filter((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))] : []
  return { every: o.every, n: o.n, ...(days.length && { days }), ...(Number.isInteger(o.day) && o.day >= 1 && o.day <= 31 && { day: o.day }), ...(Number.isInteger(o.clock) && o.clock >= 0 && o.clock < 1440 && { clock: o.clock }) }
}
