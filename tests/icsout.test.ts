import { afterEach, describe, expect, it } from 'vitest'
import { fold, repeatRules, toICal } from '../src/core/icsout'
import { parseICal } from '../src/core/ical'
import type { Reminder, Repeat } from '../src/core/types'

// Taking TZ away again does not bring the old zone back on Windows, so it is named.
const original = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone
afterEach(() => {
  process.env.TZ = original
})
const lines = (ics: string) => ics.replace(/\r\n[ \t]/g, '').split('\r\n')
const reminder = (at: number, repeat?: Repeat, more: Partial<Reminder> = {}): Reminder => ({ id: 'r1', title: 'Water the plants', at, priority: 'normal', repeat, ...more })
const said = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` }
/** Writes a reminder to a file, reads that file back and tells when it would ring. */
const back = (start: Date, repeat: Repeat, days: number) => parseICal(toICal({ reminders: [reminder(+start, repeat)] }), +start - 1000, +start + days * 86400e3).map((e) => said(e.start))

describe.each(['America/New_York', 'Europe/Berlin', 'Asia/Tokyo', 'UTC'])('repeats come back the same in %s', (zone) => {
  const go = (fn: () => void) => () => { process.env.TZ = zone; fn() }
  it('every day at 9, across both clock changes', go(() => {
    for (const [m, d] of [[2, 6], [2, 27], [9, 23], [9, 30]] as const) {
      const got = back(new Date(2026, m, d, 9), { every: 'day', n: 1 }, 5.5)
      expect(got).toHaveLength(6)
      expect(got.every((s) => s.endsWith(' 9:00'))).toBe(true)
    }
  }))
  it('at the hour that was meant, also when the first one had to ring later', go(() => {
    const start = new Date(2027, 2, 14, 2, 30)
    expect(back(start, { every: 'day', n: 1, clock: 150 }, 3).slice(1, 3)).toEqual(['2027-3-15 2:30', '2027-3-16 2:30'])
    expect(lines(toICal({ reminders: [reminder(+start, { every: 'day', n: 1, clock: 150 })] }))).toContain('DTSTART:20270314T023000')
  }))
  it('every third day', go(() => expect(back(new Date(2026, 0, 30, 18, 30), { every: 'day', n: 3 }, 8)).toEqual(['2026-1-30 18:30', '2026-2-2 18:30', '2026-2-5 18:30'])))
  it('every 5 hours of real time', go(() => {
    const start = new Date(2026, 2, 7, 22)
    const got = parseICal(toICal({ reminders: [reminder(+start, { every: 'hour', n: 5 })] }), +start, +start + 24 * 3600e3).map((e) => (e.start - +start) / 3600e3)
    expect(got).toEqual([0, 5, 10, 15, 20])
  }))
  it('on some days of the week, and every other week', go(() => {
    expect(back(new Date(2026, 0, 5, 8), { every: 'week', n: 1, days: [1, 3, 5] }, 8)).toEqual(['2026-1-5 8:00', '2026-1-7 8:00', '2026-1-9 8:00', '2026-1-12 8:00'])
    expect(back(new Date(2026, 0, 5, 8), { every: 'week', n: 2 }, 30)).toEqual(['2026-1-5 8:00', '2026-1-19 8:00', '2026-2-2 8:00'])
  }))
  it('keeps Sunday and Monday together every other week', go(() => {
    expect(back(new Date(2027, 0, 3, 8), { every: 'week', n: 2, days: [0, 1] }, 16)).toEqual(['2027-1-3 8:00', '2027-1-4 8:00', '2027-1-17 8:00', '2027-1-18 8:00'])
  }))
  it.each([[31, '2026-2-28 9:00', '2026-3-31 9:00', '2026-4-30 9:00'], [30, '2026-2-28 9:00', '2026-3-30 9:00', '2026-4-30 9:00'], [29, '2026-2-28 9:00', '2026-3-29 9:00', '2026-4-29 9:00'], [15, '2026-2-15 9:00', '2026-3-15 9:00', '2026-4-15 9:00']])('on day %i of each month, or the last one there is', (day, ...rest) => {
    process.env.TZ = zone
    expect(back(new Date(2026, 0, day, 9), { every: 'month', n: 1, day }, 101)).toEqual([`2026-1-${day} 9:00`, ...rest])
  })
  it('keeps the 31st in mind when it starts in a short month', go(() => expect(back(new Date(2026, 1, 28, 9), { every: 'month', n: 1, day: 31 }, 65)).toEqual(['2026-2-28 9:00', '2026-3-31 9:00', '2026-4-30 9:00'])))
  it('on day 30 of every other or every fifth month, with February where it belongs', go(() => {
    expect(back(new Date(2026, 11, 30, 9), { every: 'month', n: 2 }, 130)).toEqual(['2026-12-30 9:00', '2027-2-28 9:00', '2027-4-30 9:00'])
    expect(back(new Date(2026, 8, 30, 9), { every: 'month', n: 5 }, 365)).toEqual(['2026-9-30 9:00', '2027-2-28 9:00', '2027-7-30 9:00'])
    expect(back(new Date(2026, 0, 30, 9), { every: 'month', n: 2 }, 100)).toEqual(['2026-1-30 9:00', '2026-3-30 9:00'])
    expect(back(new Date(2027, 1, 28, 9), { every: 'month', n: 1, day: 29 }, 400)).toEqual(['2027-2-28 9:00', ...[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => `2027-${m}-29 9:00`), '2028-1-29 9:00', '2028-2-29 9:00', '2028-3-29 9:00'])
  }))
  it('every year, and February 29 on the 28th in between', go(() => {
    expect(back(new Date(2026, 9, 31, 7), { every: 'year', n: 1 }, 800)).toEqual(['2026-10-31 7:00', '2027-10-31 7:00', '2028-10-31 7:00'])
    expect(back(new Date(2028, 1, 29, 7), { every: 'year', n: 1, day: 29 }, 366 * 4 + 5)).toEqual(['2028-2-29 7:00', '2029-2-28 7:00', '2030-2-28 7:00', '2031-2-28 7:00', '2032-2-29 7:00'])
  }))
  it('a deadline and a task with a time land on their moment, a task with only a day on that day', go(() => {
    const at = +new Date(2026, 5, 3, 17, 30)
    const day = +new Date(2026, 5, 4)
    const got = parseICal(toICal({ deadlines: [{ id: 'd', title: 'Essay', at, createdAt: 1 }], tasks: [{ id: 't', title: 'Call', done: false, createdAt: 1, due: at }, { id: 'u', title: 'Shop', done: false, createdAt: 1, due: day, dueDay: true }] }), at - 86400e3, at + 3 * 86400e3)
    expect(got.map((e) => [e.title, said(e.start), e.allDay])).toEqual([['Essay', said(at), false], ['Call', said(at), false], ['Shop', '2026-6-4 0:00', true]])
  }))
})

describe('the file itself', () => {
  const at = Date.UTC(2026, 11, 30, 15)
  it('ends every line the way the standard asks and never makes one too long', () => {
    const title = `${'🐙ünï'.repeat(40)}, a; b\\c\nsecond line`
    const ics = toICal({ reminders: [reminder(at, undefined, { title })] })
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
    const size = new TextEncoder()
    for (const l of ics.split('\r\n')) expect(size.encode(l).length).toBeLessThanOrEqual(75)
    // A character cut in half would come back as something else.
    expect(new TextDecoder('utf-8', { fatal: true }).decode(size.encode(ics))).toBe(ics)
    expect(parseICal(ics, at - 1000, at + 1000)[0]!.title).toBe(title)
  })
  it('breaks exactly at 75 bytes', () => {
    expect(fold('a'.repeat(75))).toBe('a'.repeat(75))
    expect(fold('a'.repeat(76))).toBe(`${'a'.repeat(75)}\r\n a`)
    expect(fold(`${'a'.repeat(74)}é`)).toBe(`${'a'.repeat(74)}\r\n é`)
  })
  it('text cannot add lines of its own', () => {
    const ics = toICal({ reminders: [reminder(at, undefined, { title: 'x\r\nEND:VEVENT\r\nBEGIN:VEVENT\u0007' })] })
    expect(lines(ics).filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(1)
  })
  it('rings a reminder at its time, and deadlines and tasks as long before as asked', () => {
    const now = Date.UTC(2026, 11, 29)
    const out = lines(toICal({ reminders: [reminder(at)], deadlines: [{ id: 'd', title: 'Essay', at, createdAt: 1, tag: 'school' }], tasks: [{ id: 't', title: 'Shop', done: false, createdAt: 1, due: at, dueDay: true }] }, { leads: [1440, 60], now }))
    expect(out.filter((l) => l.startsWith('TRIGGER'))).toEqual(['TRIGGER:-PT1440M', 'TRIGGER:-PT60M', 'TRIGGER:-PT900M', 'TRIGGER:PT480M', 'TRIGGER:PT0S'])
    expect(out).toContain('CATEGORIES:school')
    expect(out.filter((l) => l === 'DTSTAMP:20261229T000000Z')).toHaveLength(3)
    expect(out.filter((l) => l.startsWith('UID'))).toEqual(['UID:deadline-d@pharos', 'UID:task-t@pharos', 'UID:reminder-r1@pharos'])
  })
  it('a reminder that goes by a deadline rings as part of it, or stands alone without it', () => {
    const r = reminder(at - 2 * 3600e3, undefined, { before: { kind: 'deadline', id: 'd', ms: 2 * 3600e3 } })
    const out = lines(toICal({ reminders: [r], deadlines: [{ id: 'd', title: 'Essay', at, createdAt: 1 }] }, { leads: [] }))
    expect(out.filter((l) => /^(UID|TRIGGER)/.test(l))).toEqual(['UID:deadline-d@pharos', 'TRIGGER:-PT120M'])
    expect(lines(toICal({ reminders: [r] }))).toContain('UID:reminder-r1@pharos')
  })
  it('leaves out what is done, has rung or has no date', () => {
    const out = toICal({ reminders: [reminder(at, undefined, { firedAt: 1 })], deadlines: [{ id: 'd', title: 'Essay', at, createdAt: 1, doneAt: 2 }], tasks: [{ id: 'a', title: 'x', done: true, createdAt: 1, due: at }, { id: 'b', title: 'y', done: false, createdAt: 1 }] })
    expect(out).not.toContain('VEVENT')
    expect(toICal({ reminders: [reminder(at, { every: 'day', n: 1 }, { firedAt: 1 })] })).toContain('RRULE:FREQ=DAILY')
  })
  it('leaves out reminders for finished tasks and deadlines', () => {
    const reminders = (['task', 'deadline'] as const).map((kind) => reminder(at - 60000, undefined, { id: kind, before: { kind, id: kind, ms: 60000 } }))
    expect(toICal({ reminders, tasks: [{ id: 'task', title: 'Read', done: true, due: at, createdAt: 1 }],
      deadlines: [{ id: 'deadline', title: 'Write', at, createdAt: 1, doneAt: 2 }] })).not.toContain('VEVENT')
  })
  it('writes a rule once, and twice only for the days February lacks', () => {
    const jan31 = +new Date(2026, 0, 31, 9)
    expect(repeatRules({ every: 'month', n: 1, day: 31 }, jan31)).toEqual([{ at: jan31, rule: 'FREQ=MONTHLY;BYMONTHDAY=-1' }])
    expect(repeatRules({ every: 'year', n: 1, day: 30 }, jan31).map((x) => x.rule)).toEqual(['FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=30'])
    const out = lines(toICal({ reminders: [reminder(+new Date(2026, 0, 30, 9), { every: 'month', n: 1 })] }))
    expect(out.filter((l) => l.startsWith('UID'))).toEqual(['UID:reminder-r1@pharos', 'UID:reminder-r1-2@pharos'])
  })
})
