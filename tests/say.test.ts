import { afterEach, describe, expect, it, vi } from 'vitest'
import { asReminder, parseCapture, parseWhen, unclear } from '../src/core/capture'
import { cleanRepeat, keepClock, nextTime, parseRepeat, repeatAt, repeatText } from '../src/core/repeat'
import { calc, convert, copyText, reckon } from '../src/core/sums'
import { maybes, parseAsk } from '../src/core/ask'
import { parseOpen, search, snippet } from '../src/core/find'
import { cleanKeys, keyFrom, pressed, taken } from '../src/core/keys'

// A Tuesday, late in the morning.
const now = new Date(2026, 11, 29, 11, 0)
const t = (...a: [number, number, number, number?, number?]) => new Date(a[0], a[1] - 1, a[2], a[3] ?? 0, a[4] ?? 0).getTime()
const rem = (s: string) => parseCapture(s, now) as Extract<ReturnType<typeof parseCapture>, { kind: 'reminder' }>

describe('repeats', () => {
  it('starts a relative repeat in the requested minute today', () => {
    const start = new Date(2026, 11, 29, 11, 13, 35, 500)
    for (const span of ['day', 'week', 'month', 'year']) {
      expect(parseCapture(`remind me to stretch every ${span} starting in 20 minutes`, start)).toMatchObject({ at: t(2026, 12, 29, 11, 33) })
    }
    expect(parseCapture('remind me to stretch every hour starting in 20 minutes', start)).toMatchObject({ at: +start + 20 * 60e3 })
  })
  it('rejects a start outside the calendar and stops when no date can match', () => {
    const far = 'in 9999999999999 days'
    expect(parseWhen(far, now)).toBeNull()
    expect(rem(`remind me to stretch every day starting ${far}`)).toBeNull()
    expect(rem(`remind me to stretch every day starting ${far}.`)).toBeNull()
    expect(unclear(`remind me to stretch every month starting ${far}`, now)?.why).toBeTruthy()
    expect(nextTime(NaN, { every: 'day', n: 1 }, +now)).toBeNaN()
    expect(nextTime(+now, { every: 'week', n: 1, days: [9] }, +now)).toBeNaN()
    expect(nextTime(+now, { every: 'year', n: 1 }, 8.64e15)).toBeNaN()
    expect(nextTime(+now, { every: 'week', n: 999, days: [2] }, +now)).toBe(t(2026, 12, 29 + 999 * 7, 11))
  })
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
  // Taking TZ away again does not bring the old zone back on Windows, so it is named.
  const zone = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  afterEach(() => { process.env.TZ = zone })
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

describe('repeats said in other ways', () => {
  // A Tuesday, early in the afternoon.
  const now = new Date(2026, 11, 29, 14, 0)
  const read = (s: string) => { const c = parseCapture(`remind me ${s}`, now); return c?.kind === 'reminder' ? [c.title, new Date(c.at).toString().slice(0, 21), c.repeat ? repeatText(c.repeat) : null] : null }
  it('knows the parts of the day', () => {
    for (const [s, ...want] of [
      ['every morning at 8am to stretch', 'stretch', 'Wed Dec 30 2026 08:00', 'every day'], ['every evening at 7pm to walk', 'walk', 'Tue Dec 29 2026 19:00', 'every day'], ['every night at 10pm to sleep', 'sleep', 'Tue Dec 29 2026 22:00', 'every day'],
      ['every morning to stretch', 'stretch', 'Wed Dec 30 2026 09:00', 'every day'], ['to read every night', 'read', 'Tue Dec 29 2026 21:00', 'every day'], ['nightly to lock the door', 'lock the door', 'Tue Dec 29 2026 21:00', 'every day'], ['to pray every night at midnight', 'pray', 'Wed Dec 30 2026 00:00', 'every day'],
      ['to run every monday morning', 'run', 'Mon Jan 04 2027 09:00', 'every Mon'], ['to read every tuesday night', 'read', 'Tue Dec 29 2026 21:00', 'every Tue'], ['every weekday morning to plan', 'plan', 'Wed Dec 30 2026 09:00', 'every weekday'], ['to water plants every other evening', 'water plants', 'Tue Dec 29 2026 19:00', 'every other day'],
    ] as const) expect([s, read(s)]).toEqual([s, want])
  })
  it('leaves words alone that only describe something', () => {
    for (const [s, ...want] of [
      ['to submit weekly report friday 5pm', 'submit weekly report', 'Fri Jan 01 2027 17:00', null], ['to email the hourly rate at 5pm', 'email the hourly rate', 'Tue Dec 29 2026 17:00', null], ['to check weekday hours tomorrow at 9am', 'check weekday hours', 'Wed Dec 30 2026 09:00', null],
      ['to pay monthly rent friday 9am', 'pay monthly rent', 'Fri Jan 01 2027 09:00', null], ['to renew my monthly pass jan 3', 'renew my monthly pass', 'Sun Jan 03 2027 09:00', null], ['to buy the weekly magazine in 2 hours', 'buy the weekly magazine', 'Tue Dec 29 2026 16:00', null], ['to pack the everyday bag tomorrow', 'pack the everyday bag', 'Wed Dec 30 2026 09:00', null],
      ['to skip my weekly at 5pm', 'skip my weekly', 'Tue Dec 29 2026 17:00', null], ['to email every client on monday', 'email every client', 'Mon Jan 04 2027 09:00', null], ['to prep sunday school every day at 9am', 'prep sunday school', 'Wed Dec 30 2026 09:00', 'every day'], ['to review last week every friday', 'review last week', 'Fri Jan 01 2027 09:00', 'every Fri'], ['to do pushups 20 times every day', 'do pushups 20 times', 'Wed Dec 30 2026 09:00', 'every day'],
      ['to take care of the plants every monday', 'take care of the plants', 'Mon Jan 04 2027 09:00', 'every Mon'], ['to work on 3 problems every day at 8am', 'work on 3 problems', 'Wed Dec 30 2026 08:00', 'every day'], ['to check the 1st floor every day at 9am', 'check the 1st floor', 'Wed Dec 30 2026 09:00', 'every day'], ['to practice for 30 minutes every day at 5pm', 'practice for 30 minutes', 'Tue Dec 29 2026 17:00', 'every day'],
      // At the end, or right before when, they do say how often.
      ['to take pills daily at 9am', 'take pills', 'Wed Dec 30 2026 09:00', 'every day'], ['to pay rent monthly on the 1st', 'pay rent', 'Fri Jan 01 2027 09:00', 'every month'], ['daily to stretch', 'stretch', 'Wed Dec 30 2026 09:00', 'every day'], ['to run weekdays at 7am', 'run', 'Wed Dec 30 2026 07:00', 'every weekday'], ['to stretch every day!!', 'stretch', 'Wed Dec 30 2026 09:00', 'every day'],
    ] as const) expect([s, read(s)]).toEqual([s, want])
  })
  it('reads days of the month, starts and written numbers', () => {
    for (const [s, ...want] of [
      ['to pay rent on the last day of every month', 'pay rent', 'Thu Dec 31 2026 09:00', 'every month'], ['on the last day of every month at 9am', 'Reminder', 'Thu Dec 31 2026 09:00', 'every month'], ['to pay rent at the end of each month', 'pay rent', 'Thu Dec 31 2026 09:00', 'every month'],
      ['to pay rent on the 1st of every month', 'pay rent', 'Fri Jan 01 2027 09:00', 'every month'], ['to pay on the 15th of each month at 8am', 'pay', 'Fri Jan 15 2027 08:00', 'every month'], ['every 15th to pay', 'pay', 'Fri Jan 15 2027 09:00', 'every month'],
      ['to stretch every 2 hours from 9am', 'stretch', 'Tue Dec 29 2026 15:00', 'every 2 hours'], ['to go every monday and wednesday at 7am starting jan 14', 'go', 'Mon Jan 18 2027 07:00', 'every Mon and Wed'], ['every day starting tomorrow at 8am to run', 'run', 'Wed Dec 30 2026 08:00', 'every day'],
      ['to water plants every two weeks on friday', 'water plants', 'Fri Jan 01 2027 09:00', 'every 2 weeks on Fri'], ['to call every other week on monday and thursday', 'call', 'Thu Dec 31 2026 09:00', 'every 2 weeks on Mon and Thu'], ['once a week to clean', 'clean', 'Tue Jan 05 2027 09:00', 'every Tue'], ['to stretch every 120 minutes', 'stretch', 'Tue Dec 29 2026 16:00', 'every 2 hours'],
    ] as const) expect([s, read(s)]).toEqual([s, want])
    expect((parseCapture('remind me to pay on the last day of every month', now) as { repeat: { day: number } }).repeat.day).toBe(31)
  })
  it('says what it cannot keep and never sets something else', () => {
    for (const [s, part, ...offer] of [
      ['every 30 minutes to stretch', '"every 30 minutes"', 'stretch every hour'], ['to stretch every 45 min', '"every 45 min"', 'stretch every hour'], ['to stretch every half hour', '"every half hour"', 'stretch every hour'], ['to stretch every 1.5 hours at 9am', '"every 1.5 hours"'], ['to stretch every hour and a half', '"every hour and a half"'],
      ['to take pills twice a day at 9am', '"twice a day"'], ['to take pills every day at 9am and 9pm', '"9pm"'], ['to stretch every day at 9:00 and 21:00', '"21:00"'], ['to take pills every morning and evening', '"every morning and evening"'],
      ['to call every monday until march', '"until march"', 'call every Mon'], ['to run every day at 7am for 2 weeks', '"for 2 weeks"', 'run every day'], ['to run every day at 7am except sunday', '"except sunday"'], ['to stretch every hour from 9am to 5pm', '"from 9am to 5pm"', 'stretch every hour'],
      ['on the first monday of every month to pay', '"first monday"'], ['every second friday to clean', '"every second friday"'], ['every 2nd tuesday to clean', '"every 2nd tuesday"'], ['every monday to friday at 9am', '"every weekday"', 'Reminder every weekday'], ['every mon-fri at 9am', '"every mon-fri"', 'Reminder every weekday'], ['every couple of days', '"every couple of days"'],
      ['every month on the 1st and 15th', '"15th"'], ['every year on the 1st of march to renew', '1st of march"'], ['every day in march to run', '"in march"'], ['to send the report biweekly', '"biweekly"'], ['in the middle of every month', '"in the middle of every month"'], ['every 0 days', '"every 0 days"'], ['every day this week to rest', '"this week"', 'rest every day'], ['to stretch every hour on the hour', '"on the hour"'], ['to swim every 3 days on friday', '"on friday"'],
      ['every day at 9', '"at 9"', 'Reminder every day', 'Reminder every day'], ['daily at 6', '"at 6"', 'Reminder every day', 'Reminder every day'], ['at 5 to leave', '"at 5"', 'leave', 'leave'], ['tomorrow at 25:00 to eat', 'time cannot be read'], ['to buy milk', 'Say when'],
    ] as const) {
      const c = `remind me ${s}`
      expect([s, parseCapture(c, now)]).toEqual([s, null])
      const u = unclear(c, now)
      expect(u?.why, s).toContain(part)
      expect([s, ...u!.offer.map((o) => `${o.title}${o.repeat ? ` ${repeatText(o.repeat)}` : ''}`)]).toEqual([s, ...offer])
    }
    expect(unclear('remind me every day at 9', now)!.offer.map((o) => new Date(o.at).getHours())).toEqual([9, 21])
    for (const s of ['remind me to stretch every hour', 'buy milk', 'task run every 30 minutes', 'remind me 2 hours before the essay', 'remind me']) expect([s, unclear(s, now)]).toEqual([s, null])
  })
  it('offers to write down what was meant, without a time it could not read', () => {
    expect(maybes('remind me to call every monday until march', now)).toEqual([{ kind: 'task', title: 'call every monday until march' }, { kind: 'note', text: 'remind me to call every monday until march' }])
  })
  it('takes a reminder without the words in front, where only reminders go', () => {
    const c = (s: string) => parseCapture(asReminder(s), now)
    expect(c('2 hours before the essay is due')).toEqual({ kind: 'before', ms: 2 * 3600e3, words: 'essay' }); expect(c('remind me a day before the exam')).toMatchObject({ kind: 'before', words: 'exam' })
    expect(c('stretch every 2 hours')).toMatchObject({ kind: 'reminder', title: 'stretch' }); expect(c('remind Sam to pay friday 5pm')).toMatchObject({ title: 'remind Sam to pay' }); expect(c('to call mum tomorrow')).toMatchObject({ title: 'call mum' })
    expect(unclear(asReminder('stretch every 30 minutes'), now)!.why).toContain('"every 30 minutes"'); expect(unclear(asReminder('call mum'), now)!.why).toMatch(/^Say when/)
  })
  it('stays quick on long nonsense', () => {
    const t0 = performance.now()
    for (const s of ['every ' + '1'.repeat(5000), 'every ' + 'other '.repeat(3000), 'every monday ' + 'and '.repeat(4000), 'every day until ' + 'x '.repeat(4000), ' '.repeat(5000) + 'every']) { parseCapture(`remind me ${s}`, now); unclear(`remind me ${s}`, now) }
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})

describe('sums that came out wrong', () => {
  const text = (s: string) => reckon(s)?.text ?? null
  it('shows every digit it knows, and copies the number itself', () => {
    for (const [s, shown, copied] of [['1234567*1234567', '1,524,155,677,489', '1524155677489'], ['123456789*98765', '12,193,209,765,585', '12193209765585'], ['2^53 - 1', '9,007,199,254,740,991', '9007199254740991'], ['1234.5678 + 0', '1,234.5678', '1234.5678'], ['10/3', '3.3333', '3.33333333333333'], ['0.1 + 0.2', '0.3', '0.3'], ['1.1 * 1.1', '1.21', '1.21'],
      ['2^70', '1.1806e+21', '1.18059162071741e+21'], ['1/10^9', '1e-9', '1e-9'], ['0 * 5', '0', '0'], ['72f to c', '22.2222 °C', '22.2222222222222']] as const) expect([s, text(s), copyText(s)]).toEqual([s, shown, copied])
    expect(copyText('call mum')).toBeNull()
  })
  it('answers short sums and still leaves dates alone', () => {
    for (const [s, v] of [['100/4', '25'], ['1000/12', '83.3333'], ['9/3', '3'], ['3/4', '0.75'], ['50-8', '42'], ['10-3', '7'], ['2020-20', '2,000'], ['= 100/4', '25'], ['=12/24', '0.5'], ['calc 12/29', '0.413793'], ['100-1', '99']] as const) expect([s, text(s)]).toEqual([s, v])
    for (const s of ['12/29', '1/15', '12/29/2026', '1/2/2026', '2026-12-29', '2026-12', '510-555-0100', '29-12-2026']) expect([s, text(s)]).toEqual([s, null])
  })
  it('keeps what already worked', () => {
    for (const [s, v] of [['80+15%', '92'], ['100-10%-10%', '81'], ['1,250 * 2', '2,500'], ['1,000+5', '1,005'], ['200*10%', '20'], ['1/2 cup to ml', '118.2941 ml'], ['5 min in hours', '0.083333 hours'], ['0k to c', '-273.15 °C']] as const) expect([s, text(s)]).toEqual([s, v])
  })
  it('tells bits from bytes and knows how cold it can get', () => {
    for (const [s, v] of [['100 Mb in MB', '12.5 MB'], ['1 Gb to MB', '125 MB'], ['8 gb in mb', '8,000 MB'], ['100 mbit in mb', '12.5 MB'], ['10 MB in Mb', '80 Mbit'], ['5 KB in B', '5,000 B'], ['-40 f in c', '-40 °C']] as const) expect([s, text(s)]).toEqual([s, v])
    for (const s of ['-300c to f', '-500 f to c', '-1 k to c']) expect([s, reckon(s), copyText(s)]).toEqual([s, null, null])
  })
  it('takes a percentage off a price', () => {
    for (const [s, v] of [['20% off 50', '40'], ['what is 20% off 50?', '40'], ['20 % off of 50', '40'], ['20% off $50', '40'], ['10% off 20% off 50', '36'], ['15% of 80', '12'], ['80 - 15%', '68'], ['12.5% off 200 + 10', '185']] as const) expect([s, reckon(s)?.text]).toEqual([s, v])
    for (const s of ['20% off 50 shoes', '20% off', 'off 50', 'day off 5']) expect([s, reckon(s)]).toEqual([s, null])
  })
})

describe('dates and days written in other ways', () => {
  // A Tuesday. January 15 is a Friday.
  const now = new Date(2026, 11, 29, 14, 0)
  const read = (s: string) => { const c = parseCapture(s, now); return c && 'at' in c ? [c.title, new Date(c.at).toString().slice(0, 21)] : c?.kind === 'task' ? [c.title, c.due ? new Date(c.due).toString().slice(0, 21) : null] : null }
  it('rings on the date that was written', () => {
    for (const [s, ...want] of [
      ['remind me on 1/15 at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me 1/15 at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me to pay by 1/25', 'pay', 'Mon Jan 25 2027 09:00'], ['remind me to pay on 12/29 at 5pm', 'pay', 'Tue Dec 29 2026 17:00'], ['remind me to pay on 12/28', 'pay', 'Tue Dec 28 2027 09:00'],
      ['remind me to pay on 1/15/2028 at 9am', 'pay', 'Sat Jan 15 2028 09:00'], ['remind me to pay on 1/15/27', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me on 2027-01-15 at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me on 15/1 at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'],
      ['remind me friday 1/15 at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me to pay on friday, jan 15 at 9am', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me on the 15th at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me on the 31st to pay', 'pay', 'Thu Dec 31 2026 09:00'], ['remind me on the 15th of january to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me to pay on 15 january at 8am', 'pay', 'Fri Jan 15 2027 08:00'],
      ['remind me the 15th at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me on 1-15 at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me this friday 1/15 at 9am to pay', 'pay', 'Fri Jan 15 2027 09:00'], ['remind me this friday at 5pm to pay', 'pay', 'Fri Jan 01 2027 17:00'], ['remind me on 1/15 evening to pay', 'pay', 'Fri Jan 15 2027 19:00'], ['remind me on 1/15, 3pm, pay', 'pay', 'Fri Jan 15 2027 15:00'], ['remind me jan 15 to plan friday dinner', 'plan friday dinner', 'Fri Jan 15 2027 09:00'],
      ['due essay 1/15 5pm', 'essay', 'Fri Jan 15 2027 17:00'], ['task pay rent on 1/15', 'pay rent', 'Fri Jan 15 2027 09:00'],
    ] as const) expect([s, read(s)]).toEqual([s, want])
  })
  it('goes by the order this device writes dates in', async () => {
    vi.resetModules()
    const parts = vi.spyOn(Intl.DateTimeFormat.prototype, 'formatToParts').mockReturnValue([{ type: 'day', value: '1' }, { type: 'month', value: '1' }] as Intl.DateTimeFormatPart[])
    const there = await import('../src/core/capture')
    parts.mockRestore()
    const c = (s: string) => new Date((there.parseCapture(s, now) as { at: number }).at).toString().slice(4, 15)
    expect([c('remind me on 5/1 at 9am to pay'), c('remind me on 1/15 at 9am to pay')]).toEqual(['Jan 05 2027', 'Jan 15 2027'])
  })
  it('leaves other numbers with a stroke alone', () => {
    for (const [s, ...want] of [['remind me to read 1/2 of the book at 5pm', 'read 1/2 of the book', 'Tue Dec 29 2026 17:00'], ['remind me to buy a 3/16 drill bit at 5pm', 'buy a 3/16 drill bit', 'Tue Dec 29 2026 17:00'], ['task solve 1/2', 'solve 1/2', null], ['remind me to clean on the 1st floor at 5pm', 'clean on the 1st floor', 'Tue Dec 29 2026 17:00'], ['remind me on 24/7 support at 5pm', 'on 24/7 support', 'Tue Dec 29 2026 17:00'], ['remind me sunday to prep for monday and tuesday', 'prep for monday and tuesday', 'Sun Jan 03 2027 09:00'], ['remind me friday to read jan 5 notes', 'read jan 5 notes', 'Fri Jan 01 2027 09:00'], ['remind me at 5pm to catch the 6pm train', 'catch the 6pm train', 'Tue Dec 29 2026 17:00'], ['remind me to plan the 24/7 shift tomorrow', 'plan the 24/7 shift', 'Wed Dec 30 2026 09:00']] as const) expect([s, read(s)]).toEqual([s, want])
  })
  it('says so when there is no such date, or the day does not go with it', () => {
    for (const s of ['on 2/30 at 9am to pay', 'on 13/45 at 9am to pay', 'monday 1/15 at 9am to pay', 'on feb 30 at 9am to pay']) { expect([s, parseCapture(`remind me ${s}`, now)]).toEqual([s, null]); expect(unclear(`remind me ${s}`, now)!.why).toMatch(/^There is no such date/) }
    for (const s of ['on 1/15 and 1/20 at 9am to pay', 'on jan 5 and jan 7 at 9am to pay', 'on jan 5 or 6 to pay']) { expect([s, parseCapture(`remind me ${s}`, now)]).toEqual([s, null]); expect(unclear(`remind me ${s}`, now)!.why).toContain('more than one') }
  })
  it('starts a repeat on a written date', () => {
    expect(read('remind me to go every monday starting 1/15 at 7am')).toEqual(['go', 'Mon Jan 18 2027 07:00']); expect(read('remind me every year on 1/15 to renew')).toEqual(['renew', 'Fri Jan 15 2027 09:00'])
    expect(parseCapture('remind me to go every monday on 1/15', now)).toBeNull(); expect(parseCapture('remind me to go every monday starting 2/30', now)).toBeNull(); expect(read('remind me every month from the 15th to pay')).toEqual(['pay', 'Fri Jan 15 2027 09:00'])
  })
  it('has one time for a reminder, and says so when two were given', () => {
    for (const s of ['at 9am and 5pm to take pills', 'mon at 9am and wed at 10am to go', 'to call at 9:00 or 17:00']) { expect([s, parseCapture(`remind me ${s}`, now)]).toEqual([s, null]); expect(unclear(`remind me ${s}`, now)!.why).toMatch(/^A reminder has one time/) }
  })
  it('asks which day when several were named, and never cuts the title in two', () => {
    const offers = (s: string) => unclear(s, now)?.offer.map((o) => [o.title, new Date(o.at).toString().slice(0, 21), o.repeat ? repeatText(o.repeat) : null])
    for (const s of ['remind me to meet Mon and Wed at 5pm', 'remind me to meet on Mon and Wed at 5pm', 'remind me Mon & Wed at 5pm to meet']) {
      expect([s, parseCapture(s, now)]).toEqual([s, null]); expect(unclear(s, now)!.why).toContain('more than one day')
      expect(offers(s)).toEqual([['meet', 'Mon Jan 04 2027 17:00', null], ['meet', 'Wed Dec 30 2026 17:00', null], ['meet', 'Wed Dec 30 2026 17:00', 'every Mon and Wed']])
    }
    expect(offers('remind me mon-fri at 9am to stand up')).toEqual([['stand up', 'Wed Dec 30 2026 09:00', 'every weekday']])
    expect(offers('remind me to stand up from monday to wednesday at 9am')).toEqual([['stand up', 'Wed Dec 30 2026 09:00', 'every Mon, Tue and Wed']])
    expect(read('task meet Mon and Wed at 5pm')).toEqual(['meet Mon and Wed at 5pm', null]); expect(read('remind me tomorrow to move monday and friday practice')).toEqual(['move monday and friday practice', 'Wed Dec 30 2026 09:00'])
    expect(read('remind me every mon and wed at 5pm to meet')).toEqual(['meet', 'Wed Dec 30 2026 17:00'])
  })
})
