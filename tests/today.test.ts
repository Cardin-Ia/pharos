import { describe, expect, it } from 'vitest'

process.env.TZ = 'Europe/Berlin'
const { weatherOn } = await import('../src/today/sky')
const { buildDay, hourMarks, isBefore, leftText, readAdd, roomFor, snap, spread, stepTime, timeAt, topOf } = await import('../src/today/day')
import type { DayInput } from '../src/today/day'
import type { CalEvent } from '../src/core/types'

const H = 3600e3
const at = (d: number, h: number, m = 0, mon = 5) => new Date(2026, mon, d, h, m).getTime()
const now = at(10, 10, 30)
const event = (title: string, start: number, end: number, more: Partial<CalEvent> = {}): CalEvent => ({ uid: title, title, start, end, allDay: false, ...more })
const day = (o: Partial<DayInput> = {}) => buildDay({ day: now, now, events: [], tasks: [], deadlines: [], dates: [], reminders: [], focusLog: [], plans: [], timer: null, ...o })
const titles = (l: { title: string }[]) => l.map((x) => x.title)

describe('one day out of everything', () => {
  it('is empty when nothing is planned, and says so without making anything up', () => {
    const d = day()
    expect([d.timed, d.allDay, d.todo, d.left, d.next, d.on, d.empty]).toEqual([[], [], [], [], null, [], true])
    expect([new Date(d.lo).getHours(), new Date(d.hi).getHours()]).toEqual([8, 22])
    // What is long over does not make the day longer, what is ahead does.
    const early = [{ at: at(10, 2), minutes: 25 }]
    expect(day({ focusLog: early }).lo).toBe(at(10, 8)); expect(day({ focusLog: early, now: at(10, 3) }).lo).toBe(at(10, 1))
  })
  it('puts what has a time in order and knows what is on and what is next', () => {
    const d = day({
      events: [event('Lab', at(10, 15), at(10, 17)), event('Lecture', at(10, 10), at(10, 11)), event('Trip', at(9, 0), at(12, 0), { allDay: true }), event('Yesterday', at(9, 10), at(9, 11))],
      tasks: [{ id: 'a', title: 'Call', done: false, createdAt: 1, due: at(10, 12) }, { id: 'b', title: 'Read', done: false, createdAt: 1, due: at(10, 0), dueDay: true }, { id: 'c', title: 'Someday', done: false, createdAt: 1 }],
      deadlines: [{ id: 'd', title: 'Essay', at: at(10, 23, 59), createdAt: 1 }],
      reminders: [{ id: 'r', title: 'Water', at: at(10, 14), priority: 'high' }],
    })
    expect(titles(d.timed)).toEqual(['Lecture', 'Call', 'Water', 'Lab', 'Essay'])
    expect(titles(d.on)).toEqual(['Lecture'])
    expect(d.next?.title).toBe('Call')
    expect(titles(d.allDay)).toEqual(['Trip'])
    expect(titles(d.todo)).toEqual(['Read', 'Someday'])
    expect(d.hi).toBe(at(11, 0))
  })
  it('cuts an event over midnight at the edges of the day', () => {
    const night = event('Night train', at(9, 22), at(10, 6))
    const d = day({ events: [night] })
    expect([d.timed[0]!.at, d.timed[0]!.end]).toEqual([at(10, 0), at(10, 6)])
    expect(day({ events: [event('Late', at(10, 23), at(11, 2))] }).timed[0]!.end).toBe(at(11, 0))
    // It ended at midnight, so it is not on this day.
    expect(day({ events: [event('Party', at(9, 20), at(10, 0))] }).timed).toEqual([])
  })
  it('keeps the loose ends of the days before, and only shows them today', () => {
    const o = {
      tasks: [{ id: 'a', title: 'Old', done: false, createdAt: 1, due: at(9, 12) }, { id: 'b', title: 'Old and done', done: true, doneAt: at(9, 13), createdAt: 1, due: at(9, 12) }],
      deadlines: [{ id: 'd', title: 'Form', at: at(8, 12), createdAt: 1 }, { id: 'e', title: 'Long ago', at: at(1, 12, 0, 1), createdAt: 1 }],
      plans: [{ id: 'p', at: at(9, 15), minutes: 25, label: 'Thesis' }],
    }
    expect(titles(day(o).left)).toEqual(['Form', 'Old', 'Thesis'])
    expect(day({ ...o, day: at(11, 0) }).left).toEqual([])
  })
  it('shows focus that was done and focus that is planned, and what was ticked off', () => {
    const d = day({
      focusLog: [{ at: at(10, 9, 30), minutes: 25, label: 'Thesis' }, { at: at(9, 9), minutes: 25 }],
      plans: [{ id: 'p', at: at(10, 13), minutes: 50 }], tasks: [{ id: 't', title: 'Mail', done: true, doneAt: at(10, 9, 45), createdAt: 1 }],
    })
    expect(d.timed.map((r) => [r.kind, r.title, r.at])).toEqual([['focus', 'Thesis', at(10, 9, 5)], ['plan', 'Focus', at(10, 13)]])
    expect([d.focus, titles(d.done)]).toEqual([25, ['Mail']])
    // The one that is running stands there too, and nothing else is planned in its place.
    const r = day({ timer: { kind: 'work', total: 25 * 60e3, endsAt: now + 10 * 60e3, label: 'Thesis' } })
    expect(r.on.map((x) => x.kind)).toEqual(['running'])
    // One that was started a moment after the last look at the clock is on, not next.
    expect(day({ timer: { kind: 'work', total: 25 * 60e3, endsAt: now + 25 * 60e3 + 9e3, label: '' } })).toMatchObject({ next: null, on: [{ kind: 'running' }] })
  })
  it('shows a repeating reminder on the days it rings, once when it rings by the hour', () => {
    const daily = { id: 'r', title: 'Pills', at: at(10, 9), priority: 'high' as const, repeat: { every: 'day' as const, n: 1, clock: 540 } }
    expect(day({ day: at(13, 0), reminders: [daily] }).timed.map((x) => x.at)).toEqual([at(13, 9)])
    const hourly = { id: 'h', title: 'Stretch', at: at(10, 11), priority: 'high' as const, repeat: { every: 'hour' as const, n: 2 } }
    const d = day({ reminders: [hourly] })
    expect(d.timed.map((x) => [x.at, x.note])).toEqual([[at(10, 11), 'every 2 hours']])
    // One before the first time it rings.
    expect(day({ day: at(9, 0), reminders: [daily] }).timed).toEqual([])
  })
  it('gives a task without a time a place, and a finished deadline no urgency', () => {
    const d = day({ dates: [{ id: 'x', title: 'Apply', at: at(10, 23, 59), from: 'Applications', day: true }, { id: 'y', title: 'Quiz', at: at(10, 18), from: 'Canvas', day: false }], deadlines: [{ id: 'd', title: 'Essay', at: at(10, 12), doneAt: now, createdAt: 1 }] })
    expect(titles(d.allDay)).toEqual(['Apply'])
    expect(d.next?.title).toBe('Quiz')
  })
  it('counts the time that is left in plain words', () => {
    expect([20e3, 5 * 60e3, 61 * 60e3, 2 * H, 5.5 * H].map(leftText)).toEqual(['1 min', '5 min', '1 h 1 min', '2 h', '5 h 30 min'])
  })
})

describe('the clock change', () => {
  // In Berlin 2 AM is left out on March 29, 2026 and comes twice on October 25.
  const spring = at(29, 0, 0, 2), autumn = at(25, 0, 0, 9)
  it('has 23 or 25 hours, each once and in its place', () => {
    const s = hourMarks(spring, at(30, 0, 0, 2)), a = hourMarks(autumn, at(26, 0, 0, 9))
    expect(s.length).toBe(24); expect(a.length).toBe(26)
    expect(s.slice(0, 4).map((t) => new Date(t).getHours())).toEqual([0, 1, 3, 4])
    expect(a.slice(0, 5).map((t) => new Date(t).getHours())).toEqual([0, 1, 2, 2, 3])
  })
  it('puts things by real time, so an hour is as tall as any other', () => {
    const d = buildDay({ day: spring, now: spring + H, events: [event('Early', at(29, 3, 0, 2), at(29, 4, 0, 2))], tasks: [], deadlines: [], dates: [], reminders: [], focusLog: [], plans: [], timer: null })
    expect(topOf(d.timed[0]!.at, spring, 50)).toBe(100)
    expect(d.to - d.from).toBe(23 * H)
  })
  it('moves a time by a quarter of an hour through it, and never off the day', () => {
    expect(stepTime(at(29, 1, 45, 2), 1, spring)).toBe(at(29, 3, 0, 2))
    expect(stepTime(spring, -1, spring)).toBe(spring)
    expect(stepTime(at(10, 23, 45), 1, at(10, 0))).toBe(at(10, 23, 45))
    expect(snap(at(10, 9, 8))).toBe(at(10, 9, 15))
  })
})

describe('the timeline', () => {
  it('turns a place into a time and back', () => {
    expect(timeAt(75, at(10, 8), 50, at(10, 0))).toBe(at(10, 9, 30))
    expect(timeAt(-900, at(10, 8), 50, at(10, 0))).toBe(at(10, 0))
    expect(topOf(at(10, 9, 30), at(10, 8), 50)).toBe(75)
  })
  it('puts what would lie on top of each other side by side, also when it only takes a moment', () => {
    const d = day({ events: [event('A', at(10, 12), at(10, 13)), event('B', at(10, 12, 30), at(10, 14)), event('C', at(10, 16), at(10, 17))], tasks: [{ id: 't', title: 'T', done: false, createdAt: 1, due: at(10, 16, 55) }, { id: 'u', title: 'U', done: false, createdAt: 1, due: at(10, 20) }] })
    const s = spread(d.timed, d.lo, 50, 28)
    expect(s.map((x) => [x.row.title, x.lane, x.of])).toEqual([['A', 0, 2], ['B', 1, 2], ['C', 0, 2], ['T', 1, 2], ['U', 0, 1]])
    expect(s.every((x) => x.height >= 28)).toBe(true)
    // A minute before midnight still ends with the day.
    const l = spread(day({ deadlines: [{ id: 'd', title: 'Essay', at: at(10, 23, 59), createdAt: 1 }] }).timed, at(10, 8), 50, 28, at(11, 0))[0]!
    expect(l.top + l.height).toBe(16 * 50)
  })
  it('leaves out what was over before its first hour, and never moves that onto it', () => {
    const o = { events: [event('Early', at(10, 8), at(10, 9)), event('Mid', at(10, 10), at(10, 11)), event('Lunch', at(10, 13), at(10, 14)), event('Long', at(10, 16), at(10, 18)), event('Late', at(10, 19), at(10, 20))], tasks: [{ id: 't', title: 'Call', done: false, createdAt: 1, due: at(10, 17) }] }
    const d = day({ ...o, now: at(10, 18) }), lo = at(10, 17)
    expect(spread(d.timed, lo, 60, 30, d.hi).map((x) => [x.row.title, x.top, x.height])).toEqual([['Call', 0, 30], ['Long', 0, 60], ['Late', 120, 60]])
    expect(titles(d.timed.filter((r) => isBefore(r, lo)))).toEqual(['Early', 'Mid', 'Lunch'])
    expect(spread(d.timed, d.from, 60, 30, d.hi)).toHaveLength(6)
  })
  it('finds the next free stretch for something', () => {
    const d = day({ events: [event('A', at(10, 10, 30), at(10, 12)), event('B', at(10, 12, 15), at(10, 13))] })
    expect(roomFor(d, 25, now)).toBe(at(10, 13))
    expect(roomFor(day(), 25, now)).toBe(at(10, 10, 30))
    expect(roomFor(day({ day: at(12, 0) }), 25, now)).toBe(at(12, 9))
  })
})

describe('adding from the day', () => {
  const add = (s: string, d = now) => readAdd(s, d, now)
  it('takes plain words as something for that day', () => {
    expect(add('buy stamps')).toEqual({ kind: 'task', title: 'buy stamps', due: at(10, 0), dueDay: true })
    expect(add('buy stamps', at(12, 0))).toMatchObject({ due: at(12, 0), dueDay: true })
    expect(add('call home 6pm')).toEqual({ kind: 'task', title: 'call home', due: at(10, 18) })
    expect(add('call home 6pm', at(12, 0))).toMatchObject({ due: at(12, 18) })
    expect(add('  ')).toBeNull()
  })
  it('plans a focus block, with or without how long', () => {
    expect(add('focus 2pm')).toEqual({ kind: 'plan', at: at(10, 14) })
    expect(add('focus on thesis at 14:30 for 50 min')).toEqual({ kind: 'plan', at: at(10, 14, 30), minutes: 50, label: 'thesis' })
    expect(add('focus thesis 2pm 90m', at(12, 0))).toEqual({ kind: 'plan', at: at(12, 14), minutes: 90, label: 'thesis' })
    // Without a time it is the command that starts one, as everywhere else.
    expect(add('focus 25')).toMatchObject({ kind: 'timer', minutes: 25, work: true })
    expect(add('focus group notes')).toMatchObject({ kind: 'task', title: 'focus group notes' })
  })
  it('understands the same words as the command bar', () => {
    expect(add('remind me to stretch in 20m')).toMatchObject({ kind: 'reminder', title: 'stretch', at: now + 20 * 60e3 })
    expect(add('remind me to stretch at 3pm', at(12, 0))).toMatchObject({ kind: 'reminder', at: at(12, 15) })
    expect(add('deadline essay tomorrow 5pm', at(12, 0))).toMatchObject({ kind: 'deadline', at: at(11, 17) })
    expect(add('note: buy milk')).toMatchObject({ kind: 'note' })
  })
})

describe('keys that came later', () => {
  it('leave a key alone that somebody already uses for something else', async () => {
    const { capsOf, cleanKeys, keyFor, keyFrom } = await import('../src/core/keys')
    expect([keyFrom('a', {}), keyFrom('?', {})]).toEqual(['today', 'shortcuts'])
    const mine = { numbers: 'a' }
    expect([keyFrom('a', mine), keyFor('today', mine), cleanKeys(mine)]).toEqual(['numbers', '', mine])
    expect([capsOf('mod+shift+k'), capsOf('?'), capsOf('+'), capsOf('mod++')]).toEqual([['mod', 'shift', 'k'], ['?'], ['+'], ['mod', '+']])
  })
})

describe('a key that cannot be pressed', () => {
  it('is refused, and one that was saved already does no harm', async () => {
    const { capsOf, cleanKeys, keyFor, keyFrom, keyText, pressed } = await import('../src/core/keys')
    for (const bad of ['a+', '+a', 'mod+', 'shift+', 'mod+mod+k', 'k+mod', 'a b', ' ', 'A long word', 'ab+c', 7, null, {}]) {
      const mine = { today: bad } as never
      expect(cleanKeys(mine), String(bad)).toEqual({}); expect(keyFor('today', mine)).toBe('a'); expect(keyFrom('a', mine)).toBe('today')
    }
    for (const k of ['a+', '', '+', 'mod+', '++', 'mod++']) expect(() => [keyText(k, true), capsOf(k)]).not.toThrow()
    // Whatever a keyboard sends can still be chosen, in any language.
    const hit = (key: string, o = {}) => pressed({ key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o })!
    for (const k of [hit('+'), hit('?'), hit('ü'), hit('ж'), hit('+', { ctrlKey: true, altKey: true }), hit('K', { shiftKey: true }), hit('Ä', { ctrlKey: true, altKey: true, shiftKey: true })]) expect(cleanKeys({ today: k }), k).toEqual({ today: k })
    expect(cleanKeys({ today: '' })).toEqual({ today: '' })
  })
})

describe('the weather of a day', () => {
  const w = { now: { temp: 21, feels: 21, code: 0, wind: 1, humidity: 50, day: true }, today: { hi: 24, lo: 12, rain: 10, sunrise: 0, sunset: 0 }, hours: [], days: [{ day: '2026-06-10', hi: 24, lo: 12, code: 0, rain: 10 }, { day: '2026-06-11', hi: 15, lo: 9, code: 63, rain: 80 }] }
  it('is what it is like now for as long as that is fresh', () => {
    expect(weatherOn(w, now - H, now, now)).toMatchObject({ text: 'Clear', now: 21, hi: 24, old: false }); expect(weatherOn(w, now, now, at(11, 0))).toMatchObject({ text: 'Rain', now: undefined, hi: 15, old: false })
    expect(weatherOn(null, 0, now, now)).toBeNull(); expect(weatherOn(w, now, now, at(20, 0))).toBeNull()
  })
  it('is only a forecast after a night without news, and that of the right day', () => {
    const later = now + 20 * H
    expect(weatherOn(w, now, later, later)).toMatchObject({ text: 'Rain', now: undefined, hi: 15, lo: 9, old: true }); expect(weatherOn(w, now, now + 72 * H, now + 72 * H)).toBeNull()
  })
})
