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
  const first = new Date(at)
  const now = new Date(after)
  if (!Number.isFinite(+first) || !Number.isFinite(+now)) return NaN
  const n = clamp(Math.round(r.n) || 1, 1, 999)
  if (r.every === 'hour') return at > after ? at : +new Date(at + Math.ceil((after - at + 1) / (n * 3600e3)) * n * 3600e3)
  // `at` may be an hour off on the day the clocks go forward, so what was meant goes first.
  const on = (y: number, m: number, d: number) => (r.clock === undefined ? new Date(y, m, d, first.getHours(), first.getMinutes(), first.getSeconds()) : new Date(y, m, d, 0, r.clock))
  if (r.every === 'day' || r.every === 'week') {
    const days = r.every === 'week' ? (r.days?.length ? r.days : [first.getDay()]) : null
    const start = new Date(Math.max(at, after))
    const gap = Math.round((Date.UTC(start.getFullYear(), start.getMonth(), start.getDate()) - Date.UTC(first.getFullYear(), first.getMonth(), first.getDate())) / 86400e3)
    // Two full intervals leave room for a skipped calendar day.
    const end = gap + 2 * n * (days ? 7 : 1)
    for (let i = days ? gap : Math.floor(gap / n) * n; i <= end; i += days ? 1 : n) {
      const d = on(first.getFullYear(), first.getMonth(), first.getDate() + i)
      if (!Number.isFinite(+d)) break
      if (days && (!days.includes(d.getDay()) || (week(d) - week(first)) % n)) continue
      if (d.getTime() > after && d.getTime() >= at) return d.getTime()
    }
    return NaN
  }
  const months = r.every === 'year' ? 12 * n : n
  const day = r.day ?? first.getDate()
  const gone = Math.max(0, (now.getFullYear() - first.getFullYear()) * 12 + now.getMonth() - first.getMonth())
  for (let i = Math.floor(gone / months) * months; i <= gone + 2 * months; i += months) {
    const last = new Date(first.getFullYear(), first.getMonth() + i + 1, 0).getDate()
    const t = on(first.getFullYear(), first.getMonth() + i, Math.min(day, last)).getTime()
    if (t > after && t >= at) return t
  }
  return NaN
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
/** The names of the months, in full or short. Also for words that stand next to a date. */
export const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
const DAYLIST = `${DAY}(?:(?:\\s*,\\s*|\\s*,?\\s+and\\s+|\\s*&\\s*)${DAY})*`
const PART = '(?:morning|afternoon|evening|night)'
const NUMBERS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
/** Any stretch of time a repeat could go by, also the ones it cannot. */
const SPAN = `(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|h|days?|d|weeks?|months?|years?|quarters?|fortnights?|weekdays?|weekends?|${PART}s?|${DAY})`
const END = '(?=[\\s,.])'
const re = (s: string) => new RegExp(s, 'i')
const which = (s: string) => DAYS.findIndex((d) => d.startsWith(s.toLowerCase().slice(0, 3)))
const daysIn = (s: string) => [...new Set(s.match(new RegExp(DAY, 'gi'))!.map(which))]

/** What starts a time or a date, so that "daily at 9am" says how often and "daily report" does not. */
const WHEN = `(?:(?:at|by|around|from|on|starting|beginning|until|till?|except|between|in)\\s+){0,2}(?:the\\s+)?(?:\\d{1,2}(?::\\d\\d|\\s*[ap]m\\b|st\\b|nd\\b|rd\\b|th\\b)|(?:noon|midnight|${PART}|today|tomorrow|tonight|next|last\\s+day|first|${DAY}|${MONTH})\\b)|(?:at|by|between|from|for)\\s+\\d`
const OFTEN = re(`(?<!\\b(?:the|my|an?|our|your|his|her|their|this|that|next|last))\\s(hourly|daily|nightly|weekly|monthly|yearly|annually|every\\s*day|weekdays|weekends|bi-?weekly|bi-?monthly|fortnightly|quarterly)(?=[\\s,.]*$|[\\s,.]+(?:${WHEN}))`)
/** Right after "remind me" it can only say how often. */
const FIRST = /^\s(hourly|daily|nightly|weekly|monthly|yearly|annually|every\s*day|weekdays|weekends)(?=\s+(?:to|about|that)\s)/i

const EVERY = {
  days: re(`\\s(?:every|each)\\s+(other\\s+)?(${DAYLIST})(\\s+${PART}s?)?${END}`),
  weekdays: re(`\\s(?:(?:every|each)\\s+(?:weekdays?|(weekend)s?)|on\\s+(?:weekdays|(weekend)s))(\\s+${PART}s?)?${END}`),
  ordinal: re(`\\s(?:on\\s+)?(?:every|each)\\s+(\\d{1,2})(?:st|nd|rd|th)(?:\\s+of\\s+(?:the|every|each)\\s+month)?${END}(?!\\s+(?:${SPAN}|of)\\b)`),
  unit: re(`\\s(?:every|each)\\s+(other\\s+|\\d{1,3}\\s*)?(hour|hr|h|day|d|week|month|year|${PART})s?${END}`),
}
const LASTDAY = re(`\\s(?:(?:on|at|by)\\s+)?the\\s+(?:last\\s+day(?:\\s+of\\s+\\0)?|end\\s+of\\s+\\0)|\\slast\\s+day\\s+of\\s+\\0`)
const DAYOF = re(`\\s(?:(?:on|by|from|(?:starting|beginning)(?:\\s+on)?)\\s+)?the\\s+(\\d{1,2})(?:st|nd|rd|th)(?:\\s+of\\s+\\0)?${END}`)

/** Each of these goes with a repeat in a way that it cannot keep. Leaving one out in silence would set something else. */
const LIMITS: [RegExp, (what: string) => string, drop?: true][] = [
  [re(`\\s(?:until|till?|through(?=\\s+(?:\\d|(?:${MONTH}|${DAY})\\b)))(?:\\s+(?!(?:at|to)\\b|\\0)\\S+){1,4}`), (w) => `A repeat goes on until you take it away, so ${w} cannot be kept.`, true],
  [/\sfor\s+(?:the\s+next\s+)?(?:\d+|an?|one|two|three|four|five|six)\s+(?:day|week|month|year)s?(?=[\s,.])/i, (w) => `A repeat goes on until you take it away, so ${w} cannot be kept.`, true],
  [/\s(?:except|excluding|but\s+not|apart\s+from|other\s+than)(?:\s+(?!(?:at|to)\b|\0)\S+){1,3}/i, (w) => `A repeat cannot leave days out, so ${w} cannot be kept. Name the days it should ring, like "every mon, tue and wed".`],
  [re(`\\s(?:from|between)\\s+(?:\\d{1,2}(?::\\d\\d)?\\s*(?:am|pm)?|noon|midnight|${DAY}|${MONTH})\\s*(?:to|and|until|till?|through|-|–)\\s*(?:\\d{1,2}(?::\\d\\d)?\\s*(?:am|pm)|\\d{1,2}(?::\\d\\d|(?=\\s*(?:$|\\0|to\\b)))|(?:noon|midnight|${DAY}|${MONTH})\\b)`), (w) => `A repeat cannot keep to certain hours or days, so ${w} cannot be kept.`, true],
  [/(?<=\0) (?:this|next) (?:week|weekend|month|year)(?=[\s,.])/i, (w) => `A repeat goes on until you take it away, so ${w} cannot be kept.`, true],
  [/\son the (?:half )?hour(?=[\s,.])/i, (w) => `Hours are counted from the first one, so ${w} cannot be kept. "every hour from 3pm" can.`],
]
const NTH = re(`\\s(?:on\\s+)?(?:the\\s+)?((?:first|second|third|fourth|last|\\d(?:st|nd|rd|th))\\s+(?:${DAY}|weekday|weekend|(?:working|business)\\s+day|week))${END}`)
const ODD = re(`\\s(?:every|each)\\s+(?:(?:other|few|couple|of|first|second|third|fourth|fifth|last|half|quarter|an?|working|business|school|${NUMBERS.join('|')}|\\d[\\d.]*(?:st|nd|rd|th)?)\\s+){0,4}(?:\\d[\\d.]*\\s*)?${SPAN}(?![a-z])(?:-${DAY}\\b)?`)
const SHORT_ONES = /\s(?:every|each)\s+(?:\d+(?:\.\d+)?\s*(?:minutes?|mins?|m|seconds?|secs?|s)|minute|half(?:\s+an)?\s+hour)(?=[\s,.])/i
const TIMES = re(`\\s(?:twice|thrice|(?:(?:two|three|four|five|\\d+)\\s*(?:x|times)))\\s+(?:an?|per)\\s+${SPAN}${END}|\\s(?:twice|thrice|(?:two|three|four|five|[2-5])\\s*(?:x|times))\\s+(?:each|every)\\s+${SPAN}${END}`)
/** Something that goes on right behind the repeat: "every morning and evening", "every monday to friday". */
const MORE = re(`^\\s*(?:(?:,|and\\b|or\\b|&)\\s*(?:every\\s+|each\\s+)?(?:${SPAN}\\b|a\\s+half\\b)|(?:to|through|till?|-|–)\\s*(?:${DAYS.join('|')})\\b)`)

export interface Trouble { /** What cannot be done, as a sentence. */ why: string; /** The same words with something in place of it that can. */ instead?: string }
const quote = (s: string) => `"${s.trim()}"`

/** Finds the words that say how often, or says why they cannot be followed. Null when nothing repeats. */
export function readRepeat(text: string): { repeat: Repeat; rest: string } | Trouble | null {
  const s = ` ${text.trim().replace(/\s+/g, ' ')} `
    .replace(/\s(every|each) single(?=\s)/i, ' $1').replace(/\sonce (?:an?|per|every|each)(?= (?:hour|day|week|month|year)\b)/i, ' every')
    .replace(re(`\\s(every|each) (${NUMBERS.join('|')})(?= (?:minute|hour|day|week|month|year)s?\\b)`), (_, e, n: string) => ` ${e} ${NUMBERS.indexOf(n.toLowerCase()) + 1}`)
    .replace(/\s(every|each) (\d{1,4}) ?(?:minutes?|mins?|m)(?=[\s,.])/i, (all, e, n) => (+n && +n % 60 === 0 ? ` ${e} ${+n / 60} hours` : all))
  const odd = (what: string): Trouble => {
    const work = what.match(/\s(?:every|each) mon(?:day)?s?\s*(?:to|through|till?|-|–)\s*fri(?:day)?s?\s*$/i)
    return { why: `A repeat cannot go by ${quote(what)}. Try ${work ? '"every weekday"' : '"every other friday", "every 3 days" or "every month on the 5th"'}.`, ...(work && { instead: s.replace(work[0].trim(), 'every weekday').trim() }) }
  }
  let m = s.match(SHORT_ONES)
  if (m) return { why: `Every hour is as often as a reminder can ring, so ${quote(m[0])} cannot be set.`, instead: s.replace(m[0], ' every hour').trim() }
  m = s.match(TIMES)
  if (m) return { why: `${quote(m[0])} needs a reminder for each time, like "every day at 9am".` }

  let r: Repeat
  let part = ''
  if ((m = s.match(EVERY.days))) { r = { every: 'week', n: m[1] ? 2 : 1, days: daysIn(m[2]!) }; part = m[3] ?? '' }
  else if ((m = s.match(EVERY.weekdays))) { r = { every: 'week', n: 1, days: m[1] || m[2] ? [0, 6] : WORKDAYS }; part = m[3] ?? '' }
  else if ((m = s.match(EVERY.ordinal))) r = { every: 'month', n: 1, day: +m[1]! }
  else if ((m = s.match(EVERY.unit))) {
    const u = m[2]!.toLowerCase()
    if (re(PART).test(u)) part = u
    r = { every: u.startsWith('h') ? 'hour' : u === 'd' || part ? 'day' : (u as Repeat['every']), n: !m[1] ? 1 : /other/i.test(m[1]) ? 2 : +m[1] }
  } else if ((m = s.match(OFTEN) ?? s.match(FIRST))) {
    const w = m[1]!.toLowerCase()
    if (/^(?:bi|fortnight|quarter)/.test(w)) return odd(w)
    if (w === 'nightly') part = 'night'
    r = w.startsWith('weekd') ? { every: 'week', n: 1, days: WORKDAYS } : w.startsWith('weeke') ? { every: 'week', n: 1, days: [0, 6] }
      : { every: w.startsWith('hour') ? 'hour' : w.startsWith('week') ? 'week' : w.startsWith('month') ? 'month' : w.startsWith('year') || w.startsWith('ann') ? 'year' : 'day', n: 1 }
  } else { m = s.match(ODD); return m && odd(m[0]) }

  // Where the words stood is kept for a moment, because "the 1st of" and "and evening" belong to them.
  const said = m[0]
  const more = s.slice(m.index! + said.length).match(MORE)
  if (more) return /^\s*(?:to|through|till?|-|–|and\s+a\s+half)/i.test(more[0]) ? odd(said + more[0]) : { why: `${quote(said + more[0])} is more than one repeat. Set a reminder for each.` }
  if (!r.n) return odd(said)
  let rest = `${s.slice(0, m.index)} \0 ${s.slice(m.index! + said.length)}`.replace(/ +/g, ' ')
  for (const [bad, why, drop] of LIMITS) { const b = rest.match(bad); if (b) return { why: why(quote(b[0])), ...(drop && { instead: rest.replace(b[0], ' ').replace('\0', said).trim() }) } }
  const nth = (r.every === 'month' || r.every === 'year') && rest.match(NTH)
  if (nth) return { why: `${quote(nth[1]!)} of a month is not something a repeat can go by. A day like "the 1st of every month" is.` }
  if (r.every === 'month' && r.day === undefined) {
    const last = rest.match(LASTDAY)
    const on = last ?? rest.match(DAYOF)
    if (on) { r.day = last ? 31 : +on[1]!; rest = rest.replace(on[0], on[0].includes('\0') ? ' \0' : ' ') }
  }
  if (r.day !== undefined && (r.day < 1 || r.day > 31)) return odd(s)
  if (r.every === 'week' && !r.days) { const on = rest.match(re(`\\son\\s+(${DAYLIST})(\\s+${PART}s?)?${END}`)); if (on) { r.days = daysIn(on[1]!); part = on[2] ?? ''; rest = rest.replace(on[0], ' ') } }
  const left = rest.match(/\s(?:(?:in|on|at|by)\s+)?(?:the\s+)?(?:middle|start|beginning|end|half|\d\w*)\s+of\s+(?=\0)/i)
  if (left) return odd(left[0] + said.trim())
  const again = rest.match(ODD)
  if (again) return odd(`${said.trim()} … ${again[0].trim()}`)
  // "every night at midnight" already has its time.
  if (part && !/\b(?:noon|midnight)\b/i.test(rest)) rest += ` in the ${part.trim().replace(/s$/i, '')}`
  return { repeat: r, rest: rest.replace('\0', ' ').replace(/\s+/g, ' ').trim() }
}
/** Pulls words like "every day", "every other week" or "weekly" out of a sentence. */
export const parseRepeat = (text: string) => { const r = readRepeat(text); return r && 'repeat' in r ? r : null }

/** A repeat from a file or an old copy, or undefined when it makes no sense. */
export function cleanRepeat(o: any): Repeat | undefined {
  if (!o || !['hour', 'day', 'week', 'month', 'year'].includes(o.every) || !Number.isInteger(o.n) || o.n < 1 || o.n > 999) return undefined
  const days = Array.isArray(o.days) ? [...new Set<number>(o.days.filter((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))] : []
  return { every: o.every, n: o.n, ...(days.length && { days }), ...(Number.isInteger(o.day) && o.day >= 1 && o.day <= 31 && { day: o.day }), ...(Number.isInteger(o.clock) && o.clock >= 0 && o.clock < 1440 && { clock: o.clock }) }
}
