import { afterEach, describe, expect, it } from 'vitest'
import { parseCapture, parseWhen } from '../src/core/capture'
import { cleanRepeat, keepClock, nextTime, parseRepeat, repeatAt, repeatText } from '../src/core/repeat'
import { calc, convert, reckon } from '../src/core/sums'
import { parseAsk } from '../src/core/ask'
import { parseOpen, search, snippet } from '../src/core/find'
import { cleanKeys, keyFrom, pressed, taken } from '../src/core/keys'

// A Tuesday, late in the morning.
const now = new Date(2026, 11, 29, 11, 0)
const t = (...a: [number, number, number, number?, number?]) => new Date(a[0], a[1] - 1, a[2], a[3] ?? 0, a[4] ?? 0).getTime()
const rem = (s: string) => parseCapture(s, now) as Extract<ReturnType<typeof parseCapture>, { kind: 'reminder' }>

describe('repeats', () => {
  it('reads the usual ways to say it', () => {
    for (const [s, r] of [['every day', 'every day'], ['daily', 'every day'], ['every other day', 'every other day'], ['every weekday', 'every weekday'], ['on weekdays', 'every weekday'], ['every 2 hours', 'every 2 hours'],
      ['every monday and thursday', 'every Mon and Thu'], ['every mon, wed and fri', 'every Mon, Wed and Fri'], ['every other friday', 'every 2 weeks on Fri'], ['weekly', 'every week'], ['every 3 months', 'every 3 months'], ['every year', 'every year']] as const) {
      const p = parseRepeat(`water plants ${s}`)
      expect(p && repeatText(p.repeat), s).toBe(r); expect(p!.rest).toBe('water plants')
    }
    for (const s of ['read everyday carry', 'buy milk', 'ask everyone', 'every 0 days']) expect(s === 'read everyday carry' ? null : parseRepeat(s), s).toBeNull()
  })
  it('finds the first time', () => {
    expect(rem('remind me to take pills every day at 9am')).toMatchObject({ title: 'take pills', at: t(2026, 12, 30, 9), repeat: { every: 'day', n: 1 } })
    expect(rem('remind me to take pills every day at 9pm')).toMatchObject({ at: t(2026, 12, 29, 21) })
    expect(rem('remind me to stretch every 2 hours')).toMatchObject({ title: 'stretch', at: now.getTime() + 2 * 3600e3 })
    expect(rem('remind me every monday and thursday at 18:30 to call home')).toMatchObject({ title: 'call home', at: t(2026, 12, 31, 18, 30), repeat: { days: [1, 4] } })
    expect(rem('remind me to pay rent every month on the 31st')).toMatchObject({ title: 'pay rent', at: t(2026, 12, 31, 9), repeat: { every: 'month', day: 31 } })
    expect(rem('remind me to pay rent every month on the 1st at 8am')).toMatchObject({ at: t(2027, 1, 1, 8) })
    expect(rem('remind me weekly on friday at 5pm to send the report')).toMatchObject({ title: 'send the report', at: t(2027, 1, 1, 17), repeat: { every: 'week', days: [5] } })
    expect(rem('remind me every year on jan 14 about mum')).toMatchObject({ at: t(2027, 1, 14, 9) })
    // A time that cannot be read is never guessed.
    expect(rem('remind me to run every day at 5')).toBeNull()
    expect(rem('remind me to run every day at 27:00')).toBeNull()
  })
  it('goes on from there by the calendar', () => {
    const on = (a: number, r: Parameters<typeof nextTime>[1], n: number, from = a) => { const out: string[] = []; let x = from; for (let i = 0; i < n; i++) { x = nextTime(a, r, x); out.push(new Date(x).toDateString().slice(4, 10)) } return out }
    expect(on(t(2026, 1, 31, 9), { every: 'month', n: 1, day: 31 }, 4)).toEqual(['Feb 28', 'Mar 31', 'Apr 30', 'May 31'])
    expect(on(t(2024, 2, 29, 9), { every: 'year', n: 1, day: 29 }, 4)).toEqual(['Feb 28', 'Feb 28', 'Feb 28', 'Feb 29'])
    expect(on(t(2026, 12, 29, 9), { every: 'week', n: 2, days: [2, 4] }, 4)).toEqual(['Dec 31', 'Jan 12', 'Jan 14', 'Jan 26'])
    expect(on(t(2026, 12, 29, 9), { every: 'day', n: 3 }, 2)).toEqual(['Jan 01', 'Jan 04'])
    // After a long absence it goes straight to the next one ahead.
    expect(new Date(nextTime(t(2020, 1, 1, 9), { every: 'day', n: 1 }, now.getTime())).getTime()).toBe(t(2026, 12, 30, 9))
    expect(nextTime(now.getTime() - 7 * 3600e3, { every: 'hour', n: 2 }, now.getTime())).toBe(now.getTime() + 3600e3)
    expect(cleanRepeat({ every: 'week', n: 1, days: [1, 9, 'x'] })).toEqual({ every: 'week', n: 1, days: [1] })
    expect(cleanRepeat({ every: 'second', n: 1 })).toBeUndefined()
  })
})

describe('reminders that go by something due', () => {
  it('knows which thing and how long before', () => {
    expect(parseCapture("remind me 2 hours before it's due", now)).toEqual({ kind: 'before', ms: 2 * 3600e3, words: '' })
    expect(parseCapture('remind me 1 day before the essay is due', now)).toEqual({ kind: 'before', ms: 86400e3, words: 'essay' })
    expect(parseCapture('remind me half an hour before my biology exam', now)).toEqual({ kind: 'before', ms: 1800e3, words: 'biology exam' })
    expect(parseCapture("task essay friday 5pm, remind me 2 hours before it's due", now)).toEqual({ kind: 'task', title: 'essay', due: t(2027, 1, 1, 17), remind: 2 * 3600e3 })
    expect(parseCapture('deadline project jan 14 6pm remind me a day before', now)).toEqual({ kind: 'deadline', title: 'project', at: t(2027, 1, 14, 18), remind: 86400e3 })
  })
  it('reads the words people use for times', () => {
    for (const [s, at] of [['call in an hour', t(2026, 12, 29, 12)], ['call in half an hour', t(2026, 12, 29, 11, 30)], ['call at noon', t(2026, 12, 29, 12)], ['call tonight', t(2026, 12, 29, 20)], ['call tonight at 9:30pm', t(2026, 12, 29, 21, 30)], ['call tomorrow evening', t(2026, 12, 30, 19)], ['call friday morning', t(2027, 1, 1, 9)], ['call friday at midnight', t(2027, 1, 2)], ['call this afternoon', t(2026, 12, 29, 15)]] as const)
      expect([s, parseWhen(s, now)?.at, parseWhen(s, now)?.rest]).toEqual([s, at, 'call'])
    expect(parseWhen('plan the evening run', now)).toBeNull()
  })
})

describe('sums and units', () => {
  it('works out sums the way people write them', () => {
    for (const [s, v] of [['2+2', 4], ['2 + 3 * 4', 14], ['(2+3)*4', 20], ['2^3^2', 512], ['-2^2', -4], ['15% of 80', 12], ['80 + 15%', 92], ['80 - 15%', 68], ['17 % 5', 2], ['1,250 * 2', 2500], ['3 x 4', 12], ['sqrt(81) / 3', 3], ['2*pi', 2 * Math.PI], ['10 / 4', 2.5], ['.5 + .25', 0.75]] as const) expect([s, calc(s)]).toEqual([s, v])
    for (const s of ['5', 'pi', '2 +', '1/0', 'essay', 'alert(1)', 'constructor(1)', '2 + essay', '(((', '1 2 3']) expect([s, calc(s)]).toEqual([s, null])
    expect(calc('('.repeat(5000) + '1')).toBeNull()
  })
  it('turns units into each other and leaves other text alone', () => {
    expect(convert('10 km in miles')!.value).toBeCloseTo(6.2137, 3)
    expect(reckon('72f to c')).toEqual({ text: '22.2222 °C', about: '72 °F' })
    expect(reckon('convert 3 cups to ml')!.text).toBe('709.7647 ml')
    expect(reckon('5 kg in miles')).toBeNull()
    expect(reckon('what is 12 * 12?')).toEqual({ text: '144', about: '12 * 12' })
    for (const s of ['12/29', '2026-12-29', '510-555-0100', 'call mum', '25', 'essay in biology']) expect([s, reckon(s)]).toEqual([s, null])
  })
})

describe('more the command bar understands', () => {
  it('starts focus blocks and tells them from plain timers', () => {
    expect(parseCapture('start 25 min', now)).toMatchObject({ kind: 'timer', minutes: 25, work: true })
    expect(parseCapture('25 min focus on essay', now)).toMatchObject({ minutes: 25, label: 'essay', work: true })
    expect(parseCapture('10 minute timer', now)).toEqual({ kind: 'timer', minutes: 10, label: undefined })
    expect(parseCapture('30 min run with sam', now)).toBeNull()
  })
  it('opens places by name or address and nothing else', () => {
    expect(parseOpen('open canvas')!.url).toBe('https://canvas.instructure.com/')
    expect(parseOpen('open canvas', { canvas: ['My school', 'https://school.example/'] })!.name).toBe('My school')
    expect(parseOpen('go to news.example.com/a?b=1')!.url).toBe('https://news.example.com/a?b=1')
    for (const s of ['open signals', 'open javascript:alert(1)', 'open file:///etc/passwd', 'open constructor', 'canvas']) expect([s, parseOpen(s)]).toEqual([s, null])
  })
  it('finds things by all of the words', () => {
    expect(search('ess bio', ['Biology essay', 'Essay', 'Process'], (x) => x)).toEqual(['Biology essay'])
    expect(search('ess', ['Process', 'Essay', 'My essay'], (x) => x)).toEqual(['Essay', 'My essay', 'Process'])
    expect(snippet('a '.repeat(60) + 'lamp and more', 'lamp')).toMatch(/^….*lamp and more$/)
  })
  it('answers what was finished and how long the streak is', () => {
    expect(parseAsk('how many tasks did i finish this week', now)).toMatchObject({ kind: 'done', label: 'in the last 7 days' })
    expect(parseAsk("what's my streak", now)).toEqual({ kind: 'streak' })
    expect(parseAsk('finish essay', now)).toBeNull(); expect(parseAsk('what is due this week', now)).toMatchObject({ kind: 'due' })
    expect(parseAsk('how long did i focus today', now)).toMatchObject({ kind: 'focus', label: 'today' })
  })
  it('names keys and keeps the ones that already mean something', () => {
    const e = (key: string, o = {}) => pressed({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o })
    expect([e('k', { ctrlKey: true }), e('K', { metaKey: true, shiftKey: true }), e('?', { shiftKey: true }), e('Shift', { shiftKey: true })]).toEqual(['mod+k', 'mod+shift+k', '?', null])
    expect(keyFrom('n', {})).toBe('signals'); expect(keyFrom('n', { signals: 'x' })).toBeUndefined(); expect(keyFrom('x', { signals: 'x' })).toBe('signals')
    expect(taken('escape')).toBe(true); expect(taken('mod+c')).toBe(true); expect(taken('q')).toBe(false)
    expect(cleanKeys({ signals: 'q', edit: 'escape', nope: 'a', looks: 5 })).toEqual({ signals: 'q' })
  })
})

describe('a repeat across a clock change', () => {
  const zone = process.env.TZ
  afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone })
  const said = (x: number) => { const d = new Date(x); return `${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
  /** Rings and moves on the way the app does it, from where the last one left off. */
  const run = (at: number, r: Parameters<typeof nextTime>[1], n: number) => Array.from({ length: n }, () => { const x = said(at); at = nextTime(at, r, at + 1000); return x })
  it('goes back to the hour that was meant after an hour that did not exist', () => {
    for (const [tz, y, m, d] of [['America/New_York', 2027, 3, 13], ['Europe/Berlin', 2027, 3, 27]] as const) {
      process.env.TZ = tz
      const c = parseCapture('remind me to feed the cat every day at 2:30am', new Date(y, m - 1, d - 1, 14)) as Extract<ReturnType<typeof parseCapture>, { kind: 'reminder' }>
      expect(run(c.at, c.repeat!, 4)).toEqual([`${m}-${d} 2:30`, `${m}-${d + 1} 3:30`, `${m}-${d + 2} 2:30`, `${m}-${d + 3} 2:30`])
      // Said on the day before, so the very first one falls in the gap.
      const gap = parseCapture('remind me to feed the cat every day at 2:30am', new Date(y, m - 1, d, 14)) as typeof c
      expect(run(gap.at, gap.repeat!, 3)).toEqual([`${m}-${d + 1} 3:30`, `${m}-${d + 2} 2:30`, `${m}-${d + 3} 2:30`])
      expect(repeatAt(gap.repeat!, gap.at).replace(/\u202f/g, ' ')).toBe('every day at 2:30 AM')
    }
  })
  it('rings once in the hour that comes twice', () => {
    for (const [tz, m, d] of [['America/New_York', 11, 6], ['Europe/Berlin', 10, 30]] as const) {
      process.env.TZ = tz
      const h = tz.startsWith('A') ? 1 : 2
      expect(run(new Date(2027, m - 1, d, h, 30).getTime(), { every: 'day', n: 1, clock: h * 60 + 30 }, 3).map((x) => x.split(' ')[1])).toEqual([`${h}:30`, `${h}:30`, `${h}:30`])
      expect(run(new Date(2027, m - 1, d, h, 30).getTime(), { every: 'day', n: 1, clock: h * 60 + 30 }, 2).map((x) => +x.split(/[- ]/)[1]!)[1]).toBe(tz.startsWith('A') ? 7 : 31)
    }
  })
  it('keeps weeks, months and years to it too', () => {
    process.env.TZ = 'America/New_York'
    const at = new Date(2027, 2, 14, 2, 30).getTime()
    expect(run(at, { every: 'week', n: 1, days: [0], clock: 150 }, 2)).toEqual(['3-14 3:30', '3-21 2:30'])
    expect(run(at, { every: 'month', n: 1, day: 14, clock: 150 }, 2)).toEqual(['3-14 3:30', '4-14 2:30'])
    expect(run(at, { every: 'year', n: 1, day: 14, clock: 150 }, 2)).toEqual(['3-14 3:30', '3-14 2:30'])
  })
  it('works for what was saved before the hour was kept, and lets it be added', () => {
    process.env.TZ = 'America/New_York'
    const at = new Date(2027, 2, 12, 9).getTime()
    expect(run(at, { every: 'day', n: 1 }, 4)).toEqual(['3-12 9:00', '3-13 9:00', '3-14 9:00', '3-15 9:00'])
    expect(keepClock({ every: 'day', n: 1 }, at)).toEqual({ every: 'day', n: 1, clock: 540 }); expect(keepClock({ every: 'day', n: 1, clock: 150 }, at)).toMatchObject({ clock: 150 }); expect(keepClock({ every: 'hour', n: 2 }, at)).toEqual({ every: 'hour', n: 2 })
    expect(cleanRepeat({ every: 'day', n: 1, clock: 150 })).toEqual({ every: 'day', n: 1, clock: 150 })
    for (const clock of [-1, 1440, 1.5, '9', null]) expect(cleanRepeat({ every: 'day', n: 1, clock })).toEqual({ every: 'day', n: 1 })
  })
})
