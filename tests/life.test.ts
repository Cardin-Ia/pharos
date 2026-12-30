import { beforeEach, describe, expect, it } from 'vitest'
import { carrierOf, cleanLife, columnOf, COLUMNS, forecast, garden, mayNeed, moneyIn, nextRenewal, nightLong, onDay, perMonth, quadOf, waitsFor, workload, type Project } from '../src/core/life'
import { dayKey, plusDays } from '../src/core/numbers'
import { themeFor } from '../src/theme/auto'
import type { Task } from '../src/core/types'

const now = new Date(2026, 5, 10, 10).getTime()
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, title: id, done: false, createdAt: now, ...more })
let n = 0
const uid = () => `new${++n}`
beforeEach(() => { n = 0 })

describe('boards', () => {
  it('a finished task is in the column for that, an open one never is', () => {
    expect(columnOf(task('a'), {}, COLUMNS)).toBe('todo')
    expect(columnOf(task('a'), { a: 'doing' }, COLUMNS)).toBe('doing')
    expect(columnOf(task('a', { done: true }), { a: 'doing' }, COLUMNS)).toBe('done')
    expect(columnOf(task('a'), { a: 'done' }, COLUMNS)).toBe('todo')
    expect(columnOf(task('a'), { a: 'gone' }, COLUMNS)).toBe('todo')
  })
  it('the date sorts a task until somebody does', () => {
    expect(quadOf(task('a', { due: now }), {}, now)).toBe(1)
    expect(quadOf(task('a', { due: plusDays(now, 9) }), {}, now)).toBe(2)
    expect(quadOf(task('a'), {}, now)).toBe(4)
    expect(quadOf(task('a'), { a: 3 }, now)).toBe(3)
  })
  it('moving to another day keeps the time that was set', () => {
    const t = onDay({ due: new Date(2026, 5, 10, 18, 30).getTime() }, '2026-06-12')
    expect(new Date(t.due).toString()).toBe(new Date(2026, 5, 12, 18, 30).toString())
    expect(t.dueDay).toBeUndefined()
    expect(onDay({}, '2026-06-12').dueDay).toBe(true)
  })
  it('counts work on the right days', () => {
    const l = workload({ tasks: [task('a', { due: plusDays(now, -2) }), task('b', { due: plusDays(now, 1) + 3600e3 }), task('c')], deadlines: [{ id: 'd', title: 'd', at: plusDays(now, 1) + 3600e3, createdAt: now }], events: [{ uid: 'e', title: 'e', start: now - 1800e3, end: now + 3600e3, allDay: false }], sizes: { b: 60 }, now, days: 3, each: 30 })
    expect(l.map((x) => x.minutes)).toEqual([30 + 60 + 60, 60 + 60, 0])
    expect(l[1]!.deadlines).toBe(1)
  })
})

it('steps never wait for each other in a circle', () => {
  const steps = [{ id: 'a', title: 'a', done: false }, { id: 'b', title: 'b', done: false, needs: ['a'] }, { id: 'c', title: 'c', done: false, needs: ['b'] }]
  expect(mayNeed(steps, 'a', 'c')).toBe(false)
  expect(mayNeed(steps, 'c', 'a')).toBe(true)
  expect(mayNeed(steps, 'a', 'a')).toBe(false)
  expect(waitsFor({ steps } as Project, steps[2]!).map((s) => s.id)).toEqual(['b'])
})

describe('money', () => {
  it('a renewal on the 31st stays at the end of the month', () => {
    expect(nextRenewal({ next: '2026-01-31', every: 'month' }, new Date(2026, 1, 10).getTime())).toBe('2026-02-28')
    expect(nextRenewal({ next: '2026-01-31', every: 'month' }, new Date(2026, 2, 1).getTime())).toBe('2026-03-31')
    expect(nextRenewal({ next: '2026-06-01', every: 'week' }, now)).toBe('2026-06-15')
    expect(nextRenewal({ next: '2024-02-29', every: 'year' }, now)).toBe('2027-02-28')
    expect(nextRenewal({ next: '2026-06-10', every: 'month' }, now)).toBe('2026-06-10')
  })
  it('adds up', () => {
    expect(perMonth({ price: 120, every: 'year' })).toBe(10)
    const m = moneyIn([{ id: '1', title: 'a', day: '2026-06-01', amount: 100, kind: 'In' }, { id: '2', title: 'b', day: '2026-06-02', amount: -30, kind: 'Food' }, { id: '3', title: 'c', day: '2026-05-02', amount: -30, kind: 'Food' }], '2026-06')
    expect([m.came, m.went, m.kinds]).toEqual([100, 30, [['Food', 30]]])
    expect(forecast([2, 2, 2], 7)).toEqual({ spent: 6, rate: 2, end: 20 })
    expect(forecast([], 7).end).toBe(0)
  })
})

it('nights go past midnight, plants come from focus, numbers tell the carrier', () => {
  expect(nightLong({ from: 1380, to: 420 })).toBe(480)
  expect(garden([{ at: now, minutes: 25 }, { at: now - 1, minutes: 2 }, { at: 5, minutes: 50 }], 10)).toHaveLength(1)
  expect(carrierOf('1Z999AA10123456784')).toBe('ups')
  expect(carrierOf('hello')).toBe('other')
})

describe('what comes out of a file', () => {
  it('keeps what fits and counts the rest', () => {
    const r = cleanLife({ subs: [{ id: 'a', title: 'Music', price: 9, every: 'month', next: '2026-06-01', tint: 1, extra: 1 }, { id: 'a', title: 'Two', price: 1, every: 'year', next: '2026-06-01', tint: 0 }, { title: 'bad', price: 'x' }], moods: { '2026-06-01': { n: 4 }, nope: { n: 2 } }, journal: { '2026-06-01': 'hi' }, wrong: [1] }, uid)
    expect(r.life.subs).toEqual([{ id: 'a', title: 'Music', price: 9, every: 'month', next: '2026-06-01', tint: 1 }, { id: 'new1', title: 'Two', price: 1, every: 'year', next: '2026-06-01', tint: 0 }])
    expect(r.life.moods).toEqual({ '2026-06-01': { n: 4 } })
    expect(r.lost).toBe(2)
    expect(Object.keys(r.life).sort()).toEqual(['journal', 'moods', 'subs'])
  })
  it('breaks circles between steps', () => {
    const p = cleanLife({ projects: [{ id: 'p', title: 'P', tint: 0, createdAt: 1, steps: [{ id: 'a', title: 'a', done: false, needs: ['b', 'zz'] }, { id: 'b', title: 'b', done: false, needs: ['a'] }] }] }, uid).life.projects![0]!
    expect(p.steps.some((s) => s.needs?.length)).toBe(false)
  })
})

it('automatic themes: focus, then profile, then the hour', () => {
  const auto = { on: true, day: 'fog', night: 'aurora', focus: 'midnight', profiles: { w: 'radar' }, from: 7, to: 19 }
  const at = (m: Partial<{ hour: number; focus: boolean; profile: string }>, a = auto) => themeFor(a, 'mine', { hour: 12, focus: false, profile: 'x', ...m }, (id) => id !== 'gone')
  expect(at({})).toBe('fog')
  expect(at({ hour: 23 })).toBe('aurora')
  expect(at({ hour: 23, profile: 'w' })).toBe('radar')
  expect(at({ focus: true, profile: 'w' })).toBe('midnight')
  expect(at({}, { ...auto, day: 'gone' })).toBe('mine')
  expect(at({}, { ...auto, on: false })).toBe('mine')
  expect(at({ hour: 2 }, { ...auto, from: 20, to: 6 })).toBe('fog')
  expect(dayKey(now)).toBe('2026-06-10')
})
