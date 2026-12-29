import { describe, expect, it } from 'vitest'
import { cleanRule, closeTo, fill, fits, mayRun, onTime, thenText, whenText } from '../src/core/rules'
import { dayKey, doneTasks, focusDays, onTimeRate, plusDays, streaks, taskDays, weekOf, weekStartOf, yearGrid, type Kept } from '../src/core/numbers'
import type { Notif, Rule } from '../src/core/types'

const now = new Date(2026, 11, 29, 11, 0).getTime()
const sig = (o: Partial<Notif> = {}): Notif => ({ id: 'a', title: 'Build failed on main', source: 'Webhook', kind: 'code', priority: 'high', ts: now, read: false, ...o })

describe('rules', () => {
  it('never lets something from outside run a command, open a page or send a request', () => {
    const run = { steps: [{ type: 'command', command: 'deploy' }] as never }
    for (const t of [{ type: 'signal' }, { type: 'song' }, { type: 'deadline', hours: 3 }, { type: 'focus', what: 'start' }, { type: 'focus', what: 'end' }, { type: 'task' }] as const) {
      expect(mayRun(t, run)).toBe(false)
      for (const s of [{ type: 'app', target: 'x' }, { type: 'file', path: 'x' }, { type: 'script', path: 'x' }, { type: 'url', url: 'https://x' }, { type: 'request', method: 'POST', url: 'https://x' }]) expect(mayRun(t, { steps: [{ type: 'theme', theme: 'a' }, s] as never })).toBe(false)
      expect(mayRun(t, { steps: [{ type: 'timer', minutes: 5 }, { type: 'theme', theme: 'fog' }] })).toBe(true)
    }
    for (const t of [{ type: 'time', at: 540, days: [] }, { type: 'open' }] as const) expect(mayRun(t as never, run)).toBe(true)
  })
  it('matches signals by source, kind and words, and never one that a rule sent', () => {
    expect(fits({ type: 'signal', source: 'webhook', words: 'failed main' }, { type: 'signal', n: sig() })).toBe(true)
    expect(fits({ type: 'signal', words: 'passed' }, { type: 'signal', n: sig() })).toBe(false)
    expect(fits({ type: 'signal', kind: 'mail' }, { type: 'signal', n: sig() })).toBe(false)
    expect(fits({ type: 'signal' }, { type: 'signal', n: sig({ rule: true }) })).toBe(false)
    expect(fits({ type: 'song', words: 'miles' }, { type: 'song', title: 'So What', artist: 'Miles Davis' })).toBe(true)
  })
  it('runs once a day at its time, also a little late, and not on other days', () => {
    const t = { type: 'time' as const, at: 11 * 60, days: [2] }
    expect(onTime(t, now)).toBe(true); expect(onTime(t, now + 9 * 60e3)).toBe(true); expect(onTime(t, now + 11 * 60e3)).toBe(false); expect(onTime(t, now - 60e3)).toBe(false)
    expect(onTime(t, now + 60e3, now)).toBe(false); expect(onTime(t, now + 86400e3)).toBe(false); expect(onTime(t, plusDays(now, 7) + 11 * 3600e3, now)).toBe(true)
  })
  it('finds what is due soon and leaves out what is done', () => {
    const r = { id: 'r', name: '', on: true, when: { type: 'deadline' as const, hours: 3 }, then: [] }
    const d = { deadlines: [{ id: '1', title: 'Essay', at: now + 2 * 3600e3, createdAt: 0 }, { id: '2', title: 'Done', at: now + 3600e3, createdAt: 0, doneAt: 1 }, { id: '3', title: 'Later', at: now + 5 * 3600e3, createdAt: 0 }], tasks: [{ id: '4', title: 'Lab', done: false, createdAt: 0, due: now + 3600e3 }] }
    expect(closeTo(r, d, now).map((x) => x.title)).toEqual(['Essay', 'Lab'])
  })
  it('takes rules from a file apart, keeps only what it knows, and leaves them off', () => {
    const r = cleanRule({ name: 'x', on: true, when: { type: 'time', at: 540, days: [1, 1, 8] }, then: [{ type: 'command', command: 'rm' }, { type: 'say', text: 'hi' }, { type: 'mode', mode: 'nope' }] }) as Rule
    expect(r).toEqual({ name: 'x', on: false, when: { type: 'time', at: 540, days: [1] }, then: [{ type: 'say', text: 'hi' }] })
    expect(cleanRule({ when: { type: 'time', at: 9999 }, then: [{ type: 'say', text: 'hi' }] })).toBeNull(); expect(cleanRule(null)).toBeNull()
  })
  it('reads out loud what it does', () => {
    expect(whenText({ type: 'time', at: 540, days: [1, 2, 3, 4, 5] })).toBe('At 9 AM on weekdays')
    expect(thenText({ type: 'button', id: 'x' }, { profile: () => '', theme: () => '', button: () => undefined })).toContain('gone')
    expect(fill('{title} by {artist} {nope}', { title: 'A', artist: '{title}' })).toBe('A by {title} {nope}')
  })
})

describe('statistics', () => {
  const at = (n: number, h = 10) => plusDays(now, n) + h * 3600e3
  const k: Kept = {
    tasks: [{ id: 'a', title: 'A', done: true, createdAt: 0, doneAt: at(0) }, { id: 'b', title: 'B', done: false, createdAt: 0 }],
    doneLog: [{ id: 'c', kind: 'task', title: 'C', at: at(-1) }, { id: 'd', kind: 'deadline', title: 'D', at: at(-2), due: at(-3) }],
    deadlines: [{ id: 'e', title: 'E', at: at(-1), createdAt: 0, doneAt: at(-1, 5) }, { id: 'f', title: 'F', at: at(-1), createdAt: 0 }],
    focusLog: [{ at: at(-1), minutes: 25 }, { at: at(-1, 12), minutes: 50 }, { at: at(-2), minutes: 25 }, { at: at(-9), minutes: 60 }],
  }
  it('counts finished things, cleared ones too, and only what was marked as handed in', () => {
    expect(doneTasks(k)).toHaveLength(2)
    expect(onTimeRate(k)).toEqual({ done: 2, inTime: 1, unmarked: 1 })
    expect(streaks(focusDays(k), now)).toEqual({ now: 2, best: 2 })
    expect(streaks(taskDays(k), now)).toEqual({ now: 2, best: 2 })
    expect(streaks(new Map(), now)).toEqual({ now: 0, best: 0 })
    expect(weekOf(k, plusDays(weekStartOf(now), -7), 1).to).toBe(plusDays(weekStartOf(now), -6))
    const w = weekOf(k, weekStartOf(now))
    expect(new Date(w.from).getDay()).toBe(1); expect(w).toMatchObject({ tasks: 2, focus: 75, sessions: 2 }); expect(w.best!.minutes).toBe(75)
  })
  it('lays out a year that ends today, in whole weeks', () => {
    const g = yearGrid(focusDays(k), now)
    expect(g).toHaveLength(53); expect(g.slice(0, -1).every((c) => c.length === 7)).toBe(true)
    expect(g.at(-1)!.at(-1)!.day).toBe(dayKey(now)); expect(new Date(g[0]![0]!.t).getDay()).toBe(1)
    expect(g.flat().filter((c) => c.level > 0)).toHaveLength(3); expect(new Set(g.flat().map((c) => c.day)).size).toBe(g.flat().length)
  })
})
