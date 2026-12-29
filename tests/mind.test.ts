import { afterEach, describe, expect, it } from 'vitest'
import { allowed, briefing, buildOf, focusRun, newMemory, span, TALK, think, told, wrapUp, type Facts, type Memory, type TalkSetting } from '../src/buddies/mind'
import type { Notif } from '../src/core/types'
import type { Weather } from '../src/core/weather'

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3
const zone = process.env.TZ
afterEach(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone })
const t = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()
// A Tuesday, in the middle of the afternoon.
const NOW = t(2026, 12, 29, 15)
const facts = (o: Partial<Facts> = {}): Facts => ({ now: NOW, tasks: [], deadlines: [], reminders: [], focusLog: [], timer: null, signals: [], quiet: false, h24: true, celsius: true, ...o })
const ok = <T,>(data: T, okAt = NOW) => ({ data, error: null, okAt })
const off = { data: null, error: '' }
const dl = (title: string, at: number, o = {}) => ({ id: title, title, at, createdAt: 0, ...o })
const task = (title: string, o = {}) => ({ id: title, title, done: false, createdAt: 0, ...o })
const sig = (o: Partial<Notif>): Notif => ({ id: 's1', title: 'x', source: 'x', kind: 'info', priority: 'normal', ts: NOW - 1000, read: false, ...o })
const ev = (title: string, start: number, o = {}) => ({ uid: title, title, start, end: start + HOUR, allDay: false, ...o })
const cal = (events: ReturnType<typeof ev>[], now = NOW) => ok({ events, from: now - 40 * DAY, to: now + 60 * DAY }, now)
const sky = (o: { code?: number; feels?: number; temp?: number; hours?: [number, number, number?][] } = {}, now = NOW): Weather => ({
  now: { temp: o.temp ?? 12, feels: o.feels ?? 12, code: o.code ?? 1, wind: 5, humidity: 50, day: true }, today: { hi: 18, lo: 5, rain: 0, sunrise: 0, sunset: 0 }, days: [],
  hours: (o.hours ?? []).map(([h, rain, code]) => ({ at: now + h * HOUR, rain, code: code ?? 1, temp: 12 })),
})
const say = (f: Facts, talk: Partial<TalkSetting> = {}, m: Memory = newMemory()) => think(f, m, { ...TALK, brief: false, ...talk })

describe('what is worth saying', () => {
  it('says nothing when there is nothing to say', () => { for (const chat of ['quiet', 'normal', 'chatty'] as const) expect(say(facts(), { chat })).toBeNull() })

  it('counts down to a deadline in three steps, once each', () => {
    const f = facts({ deadlines: [dl('Essay', NOW + 3 * HOUR)] })
    const a = say(f)!
    expect(a).toMatchObject({ situation: 'deadlineNear', values: { title: 'Essay', left: '3 hours', time: '18:00' }, urgency: 'high', own: true, widget: 'deadlines', about: { kind: 'deadline', id: 'Essay' } })
    let m = told(newMemory(), a, NOW)
    expect(say({ ...f, now: NOW + HOUR }, {}, m)).toBeNull()
    const b = say({ ...f, now: NOW + 2 * HOUR }, {}, m)!
    expect(b).toMatchObject({ values: { left: '1 hour' }, urgency: 'urgent' })
    m = told(m, b, NOW + 2 * HOUR)
    expect(say({ ...f, now: NOW + 2.5 * HOUR }, {}, m)).toBeNull()
    expect(say({ ...f, now: NOW + 2.8 * HOUR }, {}, m)!.values.left).toBe('12 minutes')
    expect(say({ ...f, now: NOW + 3.1 * HOUR }, {}, m)).toBeNull()
    expect(say({ ...f, now: NOW + 5 * HOUR }, {}, m)).toMatchObject({ situation: 'overdue', values: { left: '2 hours' } })
  })
  it('starts over when the date is moved, and is silent about what is done or has no hour', () => {
    const m = told(newMemory(), say(facts({ deadlines: [dl('Essay', NOW + 2 * HOUR)] }))!, NOW - HOUR)
    expect(say(facts({ deadlines: [dl('Essay', NOW + 2.5 * HOUR)] }), {}, m)).not.toBeNull()
    expect(say(facts({ deadlines: [dl('Essay', NOW + HOUR, { doneAt: NOW - HOUR })], tasks: [task('A', { due: NOW + HOUR, dueDay: true }), task('B', { due: NOW + HOUR, done: true, doneAt: NOW - HOUR })] }))).toBeNull()
  })
  it('does not list every overdue thing in one go', () => {
    const f = facts({ deadlines: [dl('A', NOW - HOUR), dl('B', NOW - 2 * HOUR)] })
    const m = told(newMemory(), say(f)!, NOW)
    expect(say({ ...f, now: NOW + 10 * MIN }, {}, m)).toBeNull()
    expect(say({ ...f, now: NOW + 3 * HOUR }, {}, m)!.situation).toBe('overdue')
  })
  it('gives the most pressing thing first', () => {
    const f = facts({ deadlines: [dl('Late', NOW - HOUR), dl('Essay', NOW + 10 * MIN)], calendar: cal([ev('Call', NOW + 14 * MIN)]), signals: [sig({ id: 'r', title: 'Pills', source: 'Reminders', own: true, about: { kind: 'reminder', id: 'r1' } })] })
    let m = newMemory()
    const order: string[] = []
    for (let i = 0; i < 4; i++) { const x = say({ ...f, now: NOW + i * MIN }, {}, m)!; order.push(x.situation); m = told(m, x, NOW + i * MIN) }
    expect(order).toEqual(['reminderRang', 'deadlineNear', 'eventSoon', 'overdue'])
  })
  it('announces an event shortly before it starts, never one that lasts all day', () => {
    expect(say(facts({ calendar: cal([ev('Call', NOW + 12 * MIN)]) }))).toMatchObject({ situation: 'eventSoon', values: { title: 'Call', left: '12 minutes', time: '15:12' }, widget: 'calendar' })
    expect(say(facts({ calendar: cal([ev('Holiday', NOW + 12 * MIN, { allDay: true }), ev('Later', NOW + 40 * MIN), ev('Gone', NOW - MIN)]) }))).toBeNull()
  })

  it('sees rain coming only when it is dry now', () => {
    expect(say(facts({ weather: ok(sky({ hours: [[-0.5, 10], [0.5, 20], [2, 80], [3, 90]] })) }))).toMatchObject({ situation: 'rainSoon', values: { time: '17:00' }, widget: 'weather' })
    expect(say(facts({ weather: ok(sky({ hours: [[1, 90, 73]] })) }))!.situation).toBe('snowSoon')
    for (const w of [sky({ code: 61, hours: [[2, 90]] }), sky({ hours: [[-0.5, 90], [1, 90]] }), sky({ hours: [[5, 90]] }), sky({ hours: [[1, 40]] })]) expect(say(facts({ weather: ok(w) }))).toBeNull()
    // An old forecast says nothing about now.
    expect(say(facts({ weather: ok(sky({ hours: [[2, 80]] }), NOW - 3 * HOUR) }))).toBeNull()
  })
  it('knows very hot, very cold and snow, in the right unit', () => {
    expect(say(facts({ weather: ok(sky({ feels: 34, temp: 33 })) }))).toMatchObject({ situation: 'veryHot', values: { n: 33 } })
    expect(say(facts({ celsius: false, weather: ok(sky({ feels: -9, temp: -5 })) }))).toMatchObject({ situation: 'veryCold', values: { n: 23 } })
    expect(say(facts({ weather: ok(sky({ code: 75 })) }))!.situation).toBe('snow')
  })

  it('tells builds from pull requests', () => {
    const gh = (title: string, why: string) => buildOf({ title, body: `me/lamp · ${why}`, source: 'GitHub', kind: 'code' })
    expect(gh('CI workflow run failed for main branch', 'ci activity')).toEqual({ place: 'lamp', ok: false })
    expect(gh('CI workflow run succeeded for main branch', 'ci activity')).toEqual({ place: 'lamp', ok: true })
    expect(gh('Fix build that failed on Windows', 'review requested')).toBeNull()
    expect(gh('CI workflow run cancelled for main branch', 'ci activity')).toBeNull()
    expect(buildOf({ title: 'Deploy failed', source: 'Server', kind: 'code' })).toEqual({ place: 'Server', ok: false })
    expect(buildOf({ title: 'Payment failed', source: 'Bank', kind: 'money' })).toBeNull()
  })
  it('only calls a build fixed when it was broken before', () => {
    const bad = sig({ id: 'a', title: 'Build failed', source: 'Server', kind: 'code', ts: NOW - HOUR }), good = sig({ id: 'b', title: 'Build passed', source: 'Server', kind: 'code' })
    expect(say(facts({ signals: [good, bad] }))).toMatchObject({ situation: 'buildFixed', values: { title: 'Server' }, signal: 'b' })
    expect(say(facts({ signals: [good] }))).toBeNull()
    expect(say(facts({ signals: [good, { ...bad, source: 'Other' }] }))).toBeNull()
    expect(say(facts({ signals: [{ ...bad, ts: NOW - 1000 }] }))).toMatchObject({ situation: 'buildFailed', urgency: 'high', widget: 'signals' })
  })

  it('cheers for a finished task, and louder for the last one', () => {
    const done = { done: true, doneAt: NOW - 1000 }
    expect(say(facts({ tasks: [task('A', done), task('B')] }))).toMatchObject({ situation: 'taskDone', values: { title: 'A' } })
    const f = facts({ tasks: [task('A', done), task('B', { done: true, doneAt: NOW - HOUR })] })
    const all = say(f)!
    expect(all.situation).toBe('allDone')
    // One cheer for one click.
    expect(say({ ...f, now: NOW + 2000 }, { chat: 'chatty' }, told(newMemory(), all, NOW))?.situation ?? '').not.toMatch(/Done$/)
    expect(say(facts({ tasks: [task('A', { done: true, doneAt: NOW - MIN })] }))?.situation).toBe('nothingDue')
    expect(say(facts({ deadlines: [dl('Essay', NOW + HOUR, { doneAt: NOW - 1000 })] }))).toMatchObject({ situation: 'deadlineDone' })
  })
  it('follows a focus block from start to end', () => {
    const run = (min: number, total = 90) => ({ id: 't', kind: 'work' as const, total: total * MIN, endsAt: NOW + (total - min) * MIN })
    expect(say(facts({ timer: run(0.1, 25) }))).toMatchObject({ situation: 'focusStarted', values: { n: 25 } })
    expect(say(facts({ timer: run(20) }))).toBeNull()
    expect(say(facts({ timer: run(51) }))).toMatchObject({ situation: 'longFocus', values: { n: 51 } })
    expect(say(facts({ timer: run(51), quiet: true }))).toBeNull()
    expect(say(facts({ focusLog: [{ at: NOW - 5000, minutes: 25 }] }))).toMatchObject({ situation: 'focusEnded', values: { n: 25 } })
    expect(say(facts({ signals: [sig({ title: 'Break is over', source: 'Focus', kind: 'focus', own: true })] }))).toMatchObject({ situation: 'breakOver' })
  })
  it('adds up blocks with short breaks between them', () => {
    const log = [{ at: NOW - 10 * MIN, minutes: 25 }, { at: NOW - 40 * MIN, minutes: 25 }, { at: NOW - 5 * HOUR, minutes: 25 }]
    expect(focusRun(log, { kind: 'work', total: 25 * MIN, endsAt: NOW + 20 * MIN }, NOW)).toBe(55)
    expect(focusRun(log, { kind: 'work', total: 25 * MIN, left: 20 * MIN }, NOW)).toBe(50)
    expect(focusRun([{ at: NOW - 30 * MIN, minutes: 25 }], { kind: 'work', total: 25 * MIN, endsAt: NOW + 20 * MIN }, NOW)).toBe(5)
    expect(focusRun([], null, NOW)).toBe(0)
  })
  it('watches the streak', () => {
    const at = (d: number, h = 12) => ({ at: t(2026, 12, d, h), minutes: 25 })
    const eve = t(2026, 12, 29, 19)
    expect(say(facts({ now: eve, focusLog: [at(27), at(28)] }))).toMatchObject({ situation: 'streakAtRisk', values: { n: 2 } })
    expect(say(facts({ now: eve, focusLog: [at(28)] }))).toBeNull()
    expect(say(facts({ focusLog: [at(27), at(28)] }))).toBeNull()
    expect(say(facts({ focusLog: [at(27), at(28), { at: NOW - 3 * MIN, minutes: 25 }] }))).toMatchObject({ situation: 'streakKept', values: { n: 3 } })
  })
  it('says hello once, and welcome back after a while', () => {
    const f = facts({ name: 'Sam', visit: { from: NOW, before: NOW - 20 * HOUR } })
    const a = say(f)!
    expect(a).toMatchObject({ situation: 'helloAfternoon', values: { name: 'Sam' } })
    const m = told(newMemory(), a, NOW)
    expect(say({ ...f, now: NOW + 9 * MIN }, {}, m)).toBeNull()
    expect(say(facts({ now: NOW + 3 * HOUR, visit: { from: NOW + 3 * HOUR, before: NOW + 5 * MIN } }), {}, m)).toMatchObject({ situation: 'back', values: { left: '3 hours' } })
    expect(say(facts({ visit: { from: NOW - 20 * MIN, before: null } }))).toBeNull()
    expect(say(facts({ now: t(2026, 12, 29, 23, 10), visit: { from: t(2026, 12, 29, 23, 10), before: null } }))!.situation).toBe('helloNight')
  })
  it('notices songs, mail, a late hour, a clear list and being ignored', () => {
    expect(say(facts({ media: ok({ title: 'Lamp', artist: 'B', playing: true }) }))).toMatchObject({ situation: 'newSong', values: { title: 'Lamp' } })
    expect(say(facts({ media: ok({ title: 'Lamp', artist: 'B', playing: false }) }))).toBeNull()
    expect(say(facts({ signals: [sig({ title: 'Hi', source: 'Inbox', kind: 'mail' })] }))).toMatchObject({ situation: 'newMail', values: { title: 'Hi' } })
    expect(say(facts({ signals: [sig({ title: 'Hi', source: 'Inbox', kind: 'mail', held: 'dnd' })] }))).toBeNull()
    expect(say(facts({ now: t(2026, 12, 30, 0, 40) }))).toMatchObject({ situation: 'lateNight', values: { time: '00:40' } })
    expect(say(facts({ tasks: [task('A')] }))!.situation).toBe('nothingDue')
    expect(say(facts({ touchedAt: NOW - HOUR }))!.situation).toBe('ignored')
    expect(say(facts({ now: t(2027, 1, 2, 11) }), { chat: 'chatty' })!.situation).toBe('weekend')
  })
})

describe('how much is said', () => {
  const song = facts({ media: ok({ title: 'Lamp', artist: 'B', playing: true }) })
  const soon = facts({ deadlines: [dl('Essay', NOW + 50 * MIN)] }), later = facts({ deadlines: [dl('Essay', NOW + 2 * HOUR)] })
  const timer = { kind: 'work' as const, total: 25 * MIN, endsAt: NOW + 10 * MIN }
  it('says less when quiet and more when chatty', () => {
    expect(say(song, { chat: 'quiet' })).toBeNull()
    const said = { at: {}, last: NOW - 4 * MIN }
    expect(say(song, { chat: 'normal' }, said)).toBeNull()
    expect(say(song, { chat: 'chatty' }, said)).not.toBeNull()
    // What matters does not wait for its turn, at any level.
    for (const chat of ['quiet', 'normal', 'chatty'] as const) expect(say(later, { chat }, said), chat).not.toBeNull()
  })
  it('keeps quiet during focus and quiet hours, except for urgent things of your own', () => {
    for (const o of [{ timer }, { quiet: true }]) {
      expect(say({ ...song, ...o }, { chat: 'chatty' })).toBeNull()
      expect(say({ ...later, ...o })).toBeNull()
      expect(say({ ...soon, ...o })!.situation).toBe('deadlineNear')
      expect(say({ ...facts({ signals: [sig({ title: 'Build failed', kind: 'code', priority: 'urgent' })] }), ...o })).toBeNull()
      expect(say({ ...facts({ visit: { from: NOW, before: null } }), ...o })).toBeNull()
    }
    // A pause is not a block.
    expect(say({ ...song, timer: { kind: 'work', total: 25 * MIN, left: 5 * MIN } })).not.toBeNull()
  })
  it('says nothing at all while hushed, and speaks again after', () => {
    expect(say(soon, { hushUntil: NOW + 1 })).toBeNull()
    expect(say(soon, { hushUntil: NOW })).not.toBeNull()
  })
  it('waits before it says the same sort of thing again', () => {
    const next = (title: string, now: number) => ({ ...song, now, media: ok({ title, artist: 'B', playing: true }) })
    const m = told(newMemory(), say(song)!, NOW)
    expect(say(next('Other', NOW + 20 * MIN), {}, m)).toBeNull()
    expect(say(next('Other', NOW + 50 * MIN), {}, m)).not.toBeNull()
    expect(say(next('Lamp', NOW + 50 * MIN), {}, m)).toBeNull()
  })
  it('is not struck dumb by a clock that was set back', () => { expect(say(song, {}, { at: { '~newSong': NOW + DAY }, last: NOW + DAY })).not.toBeNull() })
  it('forgets old things, so its memory stays small', () => {
    let m = newMemory()
    for (let i = 0; i < 400; i++) m = told(m, { key: `k${i}`, situation: 'newSong' }, NOW + i * HOUR)
    expect(Object.keys(m.at).length).toBeLessThan(110)
    expect(allowed({ situation: 'newSong', key: 'k399', values: {}, urgency: 'low' }, { ...song, now: NOW + 400 * HOUR }, m, TALK)).toBe(false)
  })
})

describe('words for a stretch of time', () => {
  it('rounds like a person', () => { expect([20e3, MIN, 50 * MIN, 89 * MIN, 95 * MIN, 5.4 * HOUR, 30 * HOUR, 40 * HOUR].map(span)).toEqual(['1 minute', '1 minute', '50 minutes', '89 minutes', '2 hours', '5 hours', '30 hours', '2 days']) })
})

describe('the morning briefing', () => {
  const morning = t(2026, 12, 29, 8)
  const text = (f: Facts) => briefing(f).map((l) => l.text)
  it('reads the day from what is there', () => {
    const f = facts({
      now: morning, calendar: cal([ev('Standup', t(2026, 12, 29, 9)), ev('Dentist', t(2026, 12, 29, 16)), ev('Tomorrow', t(2026, 12, 30, 9))], morning),
      deadlines: [dl('Essay', t(2026, 12, 29, 17)), dl('Rent', t(2026, 12, 28, 12))], tasks: [task('Milk', { due: t(2026, 12, 29, 9), dueDay: true })],
      reminders: [{ id: 'r', title: 'Pills', at: t(2026, 12, 29, 10), priority: 'normal' }], weather: ok(sky({ hours: [[9, 80]] }, morning), morning),
      mail: ok([{ unread: true }, { unread: false }]), github: ok({ login: 'me', unread: 3 }),
    })
    expect(briefing(f)).toEqual([
      { text: '2 events today. First: Standup at 09:00.', widget: 'calendar' }, { text: 'Overdue: Rent.', widget: 'deadlines' }, { text: 'Due today: Milk and 1 more.', widget: 'tasks' },
      { text: 'One reminder: Pills at 10:00.', widget: 'reminders' }, { text: '12° now, up to 18° today. Rain is likely around 17:00.', widget: 'weather' }, { text: 'Unread: 1 in your mail and 3 on GitHub.', widget: 'inbox' },
    ])
  })
  it('names what is not connected and says nothing about it otherwise', () => {
    expect(text(facts({ now: morning, calendar: off, weather: off, mail: { data: null, error: 'No answer.' }, github: { data: null, error: null } }))).toEqual(['Nothing due on your lists for two weeks.', 'Not connected: calendar and weather.', 'Could not be loaded: mail.', 'Still loading: GitHub.'])
    // This device cannot read mail, so there is nothing to connect.
    expect(text(facts({ now: morning, calendar: cal([], morning) }))).toEqual(['Nothing on your calendar today.', 'Nothing due on your lists for two weeks.'])
  })
  it('does not call a day empty that the calendar was never asked about', () => {
    expect(text(facts({ now: morning, calendar: ok({ events: [], from: morning, to: morning + HOUR }) })).join()).not.toContain('calendar today')
  })
  it('knows a meeting that is running, whole days, and what comes next', () => {
    const f = facts({ now: t(2026, 12, 29, 9, 30), calendar: cal([ev('Standup', t(2026, 12, 29, 9)), ev('Holiday', t(2026, 12, 28), { allDay: true, end: t(2026, 12, 31) })]), deadlines: [dl('Essay', t(2026, 12, 30, 17))] })
    expect(text(f)).toEqual(['On now: Standup, until 10:00.', 'All day: Holiday.', 'Next due: Essay, tomorrow 17:00.'])
  })
  it('comes once each morning, stands in for the hello, and can be switched off', () => {
    const f = facts({ now: morning, visit: { from: morning, before: null }, calendar: off })
    const a = say(f, { brief: true })!
    expect(a.situation).toBe('briefing'); expect(a.more!.length).toBeGreaterThan(0)
    const m = told(newMemory(), a, morning)
    expect(say({ ...f, now: morning + 8 * MIN }, { brief: true }, m)).toBeNull()
    expect(say(f, { brief: false })!.situation).toBe('helloMorning')
    expect(say({ ...f, now: morning + DAY, visit: undefined }, { brief: true }, m)!.situation).toBe('briefing')
  })
})

describe('the evening wrap-up', () => {
  const eve = t(2026, 12, 29, 21)
  it('sums up the day and looks at tomorrow', () => {
    const f = facts({
      now: eve, tasks: [task('A', { done: true, doneAt: t(2026, 12, 29, 10) }), task('B', { done: true, doneAt: t(2026, 12, 28, 10) }), task('C', { due: t(2026, 12, 29, 9), dueDay: true })],
      doneLog: [{ id: 'z', kind: 'task', title: 'Z', at: t(2026, 12, 29, 11) }], deadlines: [dl('Essay', eve, { doneAt: t(2026, 12, 29, 12) }), dl('Report', t(2026, 12, 30, 12))],
      focusLog: [{ at: t(2026, 12, 28, 12), minutes: 25 }, { at: t(2026, 12, 29, 12), minutes: 75 }], calendar: cal([ev('Standup', t(2026, 12, 30, 9))]),
    })
    expect(wrapUp(f).map((l) => l.text)).toEqual(['2 tasks done, 1 deadline handed in and 1 h 15 min of focus today.', 'That makes 2 days of focus in a row.', 'Still open for today: C.', 'Tomorrow starts with Standup at 09:00.', 'Due tomorrow: Report at 12:00.'])
  })
  it('is honest about an empty day and a missing calendar', () => { expect(wrapUp(facts({ now: eve, calendar: off })).map((l) => l.text)).toEqual(['Nothing was ticked off or timed today. That happens.', 'Not connected: calendar.']) })
  it('comes in the evening and only then', () => {
    expect(say(facts({ now: eve }), { brief: true })!.situation).toBe('wrapUp')
    expect(say(facts({ now: t(2026, 12, 29, 19, 59) }), { brief: true })).toBeNull()
  })
})

describe('days that are not 24 hours long', () => {
  it('keeps days and streaks right when the clocks change', () => {
    process.env.TZ = 'America/New_York'
    // Clocks went forward on 8 March 2026 and back on 1 November 2026.
    const log = [{ at: t(2026, 3, 7, 23, 30), minutes: 25 }, { at: t(2026, 3, 8, 23, 30), minutes: 25 }]
    expect(say(facts({ now: t(2026, 3, 9, 19), focusLog: log }))).toMatchObject({ situation: 'streakAtRisk', values: { n: 2 } })
    const now = t(2026, 10, 31, 21)
    expect(wrapUp(facts({ now, deadlines: [dl('Late one', t(2026, 11, 1, 23, 30)), dl('Monday', t(2026, 11, 2, 0, 15))] })).map((l) => l.text)).toContain('Due tomorrow: Late one at 23:30.')
    const spring = t(2026, 3, 8, 6)
    expect(briefing(facts({ now: spring, deadlines: [dl('Night', t(2026, 3, 9, 0, 30))] }))[0]!.text).toBe('Next due: Night, tomorrow 00:30.')
  })
  it('counts the hours that really pass', () => {
    process.env.TZ = 'America/New_York'
    // From one in the morning to four it is only two hours that night.
    expect(say(facts({ now: t(2026, 3, 8, 1), deadlines: [dl('Essay', t(2026, 3, 8, 4))] }))).toMatchObject({ values: { left: '2 hours', time: '04:00' } })
  })
  it('greets by the clock on this device', () => {
    const at = Date.UTC(2026, 11, 29, 7)
    const hi = () => say(facts({ now: at, visit: { from: at, before: null } }))!.situation
    process.env.TZ = 'Europe/Berlin'; expect(hi()).toBe('helloMorning')
    process.env.TZ = 'Asia/Tokyo'; expect(hi()).toBe('helloAfternoon')
    process.env.TZ = 'America/Los_Angeles'; expect(hi()).toBe('helloNight')
  })
  it('counts one in the morning as part of the evening before', () => {
    const m = told(newMemory(), say(facts({ now: t(2026, 12, 29, 23, 50) }))!, t(2026, 12, 29, 23, 50))
    expect(say(facts({ now: t(2026, 12, 30, 1, 30) }), {}, m)).toBeNull()
    expect(say(facts({ now: t(2026, 12, 30, 23, 50) }), {}, m)!.situation).toBe('lateNight')
  })
})
