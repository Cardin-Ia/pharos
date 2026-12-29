// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { daylight } from '../src/backgrounds/daylight'
import type { Notif, Priority } from '../src/core/types'
import type { UsageBucket } from '../src/core/tokens/types'
import type { Weather } from '../src/core/weather'
import { patchSaved } from '../src/store/persist'
import { useSettings } from '../src/store/settings'
import { airNow, drift, FAIR, overcast, sheetLight } from '../src/world/air'
import { courses, echoes, PER_HOUR, perHour, raysOf, tideOf, waterLine } from '../src/world/day'
import { focusing } from '../src/world/focus'
import { lampHue, lightOf } from '../src/world/light'
import { moonAge, skyOf, STALE, windOf } from '../src/world/sky'

const now = new Date(2026, 11, 29, 14).getTime()
const H = 3600e3
const n = (priority: Priority, more: Partial<Notif> = {}): Notif => ({ id: Math.random().toString(36), title: 't', source: 's', kind: 'info', priority, ts: now - H, read: false, ...more })
const nothing = { list: [] as Notif[], deadlines: [], reminders: [], tasks: [], quiet: false }

describe('what the lamp says', () => {
  it('has its own color when nothing is waiting', () => {
    expect(lightOf(nothing, now)).toBeNull()
    expect(lightOf({ ...nothing, list: [n('urgent', { read: true }), n('high', { dismissedAt: now }), n('normal', { snoozedUntil: now + H })] }, now)).toBeNull()
  })
  it('goes by the most urgent thing and names the color', () => {
    const list = [n('low'), n('normal'), n('normal')]
    expect(lightOf({ ...nothing, list }, now)).toEqual({ priority: 'normal', text: 'Blue: 2 new signals' })
    expect(lightOf({ ...nothing, list: [...list, n('urgent')] }, now)).toEqual({ priority: 'urgent', text: 'Red: 1 urgent signal' })
    expect(lightOf({ ...nothing, list: [n('low')] }, now)?.text).toBe('Green: 1 small signal')
  })
  it('counts what is overdue for as long as the lists still show it', () => {
    const deadline = (at: number, more = {}) => ({ id: 'd', title: 'Essay', at, createdAt: 0, ...more })
    expect(lightOf({ ...nothing, deadlines: [deadline(now - H)] }, now)?.text).toBe('Red: 1 overdue deadline')
    for (const d of [deadline(now + H), deadline(now - 25 * H), deadline(now - H, { doneAt: now })]) expect(lightOf({ ...nothing, deadlines: [d] }, now)).toBeNull()
    const reminders = [{ id: 'r', title: 'Call', at: now - H, priority: 'normal' as const }]
    expect(lightOf({ ...nothing, reminders }, now)?.text).toBe('Orange: 1 overdue reminder')
    expect(lightOf({ ...nothing, reminders: [{ ...reminders[0]!, firedAt: now - H }] }, now)).toBeNull()
  })
  it('gives a task without a time until the end of its day', () => {
    const task = { id: 't', title: 'Read', done: false, createdAt: 0, due: now - 5 * H, dueDay: true }
    expect(lightOf({ ...nothing, tasks: [task] }, now)).toBeNull()
    expect(lightOf({ ...nothing, tasks: [{ ...task, dueDay: undefined }] }, now)?.text).toBe('Orange: 1 overdue task')
  })
  it('does not count one thing twice, and says several in one sentence', () => {
    const deadlines = [{ id: 'd', title: 'Essay', at: now - H, createdAt: 0 }]
    const list = [n('urgent', { about: { kind: 'deadline', id: 'd' } })]
    expect(lightOf({ ...nothing, deadlines, list }, now)?.text).toBe('Red: 1 overdue deadline')
    expect(lightOf({ ...nothing, deadlines, list: [...list, n('urgent')] }, now)?.text).toBe('Red: 1 urgent signal and 1 overdue deadline')
  })
  it('leaves out what is muted, and what quiet holds back while it is quiet', () => {
    const list = [n('high', { held: 'dnd' }), n('urgent', { held: 'muted' })]
    expect(lightOf({ ...nothing, list, quiet: true }, now)).toBeNull()
    expect(lightOf({ ...nothing, list }, now)?.priority).toBe('high')
  })
  it('keeps the theme lamp when nothing is waiting, and four clearly different colors otherwise', () => {
    expect(lampHue('#ffcb70', null)).toBe('#ffcb70')
    expect(new Set([null, 'low', 'normal', 'high', 'urgent'].map((p) => lampHue('#ffcb70', p as Priority | null))).size).toBe(5)
  })
})

const weather = (code: number, wind = 12, more: Partial<Weather['today']> = {}): Weather => ({
  now: { temp: 8, feels: 6, code, wind, humidity: 80, day: true }, hours: [], days: [],
  today: { hi: 10, lo: 3, rain: 0, sunrise: new Date(2026, 11, 29, 8, 30).getTime(), sunset: new Date(2026, 11, 29, 16, 15).getTime(), ...more },
})
describe('the weather outside', () => {
  it('turns each kind of weather into its own scene', () => {
    const s = (code: number) => skyOf(weather(code), now, now)!
    expect(s(0)).toMatchObject({ cloud: 0, rain: 0, snow: 0, fog: 0, storm: false })
    expect(s(3).cloud).toBe(1)
    expect(s(45).fog).toBeGreaterThan(0.5)
    expect(s(65).rain).toBeGreaterThan(s(61).rain)
    expect(s(61).rain).toBeGreaterThan(s(51).rain)
    expect(s(75)).toMatchObject({ rain: 0, snow: 1 })
    expect(s(95).storm).toBe(true)
  })
  it('shows nothing without data, with old data or with a code nobody knows', () => {
    expect(skyOf(null, 0, now)).toBeNull()
    expect(skyOf(weather(63), now - STALE - 1, now)).toBeNull()
    expect(skyOf(weather(42), now, now)).toBeNull()
  })
  it('makes the sea as rough as the wind is', () => {
    expect(windOf(3)).toBe(0); expect(windOf(30)).toBeCloseTo(0.5); expect(windOf(120)).toBe(1); expect(windOf(NaN)).toBe(0)
  })
  it('goes by the real sunrise and sunset', () => {
    const { sun } = skyOf(weather(0), now, now)!
    expect(sun).toEqual({ rise: 8.5, set: 16.25 })
    expect(daylight(7, sun).night).toBeCloseTo(1); expect(daylight(7).day).toBeGreaterThan(0.2)
    expect(daylight(12.4, sun).day).toBeCloseTo(1); expect(daylight(18, sun).night).toBeCloseTo(1)
    expect(daylight(16.3, sun)).toMatchObject({ evening: true }); expect(daylight(8.6, sun)).toMatchObject({ evening: false })
    // A day that runs past midnight on this clock, for a place far away.
    expect(daylight(1, { rise: 20, set: 6 }).day).toBeCloseTo(1); expect(daylight(13, { rise: 20, set: 6 }).night).toBeCloseTo(1)
    expect(skyOf(weather(0, 5, { sunrise: 0, sunset: 0 }), now, now)!.sun).toBeNull()
  })
  it('never jumps in the course of a day', () => {
    for (const sun of [null, { rise: 8.5, set: 16.25 }, { rise: 3.5, set: 22.6 }]) for (let h = 0; h < 24; h += 0.05) expect(Math.abs(daylight(h, sun).day - daylight(h + 0.05, sun).day)).toBeLessThan(0.05)
  })
  it('knows the moon', () => {
    // New moon on 9 December 2026 and full moon on 24 December 2026.
    const off = (a: number, b: number) => Math.abs(((a - b + 1.5) % 1) - 0.5)
    expect(off(moonAge(Date.UTC(2026, 11, 9, 1)), 0)).toBeLessThan(0.03)
    expect(off(moonAge(Date.UTC(2026, 11, 24, 1, 30)), 0.5)).toBeLessThan(0.03)
  })
})

describe('radar courses', () => {
  it('keep everything in the next 12 hours on a desktop screen', () => {
    for (const shape of [1000 / 640, 1360 / 900, 1920 / 1080]) {
      const [a, wide] = courses(shape)
      expect(wide).toBeGreaterThan(0.6)
      for (const f of [0, 0.5, 1]) for (const h of [0.2, 6, 12]) {
        const x = 0.76 * shape * 900 + Math.cos(a + f * wide) * h * PER_HOUR, y = 0.66 * 900 + Math.sin(a + f * wide) * h * PER_HOUR
        expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(shape * 900); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(900)
      }
    }
  })
  it('still leave room on a phone', () => { expect(courses(390 / 844)[1]).toBeGreaterThan(0.3) })
})

describe('weather while it changes', () => {
  it('drifts over and never jumps, and looks as before when nothing is known', () => {
    expect(airNow(null)).toEqual(FAIR); expect(overcast(FAIR.cloud)).toBe(0); expect(overcast(1)).toBe(1)
    const a = airNow(null), to = airNow(skyOf(weather(65, 50), now, now))
    let was = a.rain
    for (let i = 0; i < 60; i++) { drift(a, to, 1 / 60); expect(a.rain - was).toBeLessThan(0.02); was = a.rain }
    expect(a.rain).toBeGreaterThan(0.2)
    for (let i = 0; i < 1200; i++) drift(a, to, 1 / 60)
    expect(a).toEqual(to); expect(drift(a, to, 1 / 60)).toBe(false)
  })
  it('lights up the clouds softly and seldom', () => {
    const f = sheetLight()
    let was = 0, starts = 0, last = -99
    for (let t = 30; t < 330; t += 1 / 60) {
      const v = f(t, true)
      expect(Math.abs(v - was)).toBeLessThan(0.08)
      if (v > 0 && !was) { expect(t - last).toBeGreaterThan(10); last = t; starts++ }
      was = v
    }
    expect(starts).toBeGreaterThan(5)
    const calm = sheetLight(); for (let t = 0; t < 100; t++) expect(calm(t, false)).toBe(0)
  })
})

describe('focus', () => {
  it('is only a running focus block', () => {
    expect(focusing({ kind: 'work', endsAt: now + H }, now)).toBe(true)
    for (const t of [null, { kind: 'work' as const }, { kind: 'work' as const, endsAt: now - 1 }, { kind: 'break' as const, endsAt: now + H }, { kind: 'timer' as const, endsAt: now + H }]) expect(focusing(t, now)).toBe(false)
  })
})

describe('scenes that show the day', () => {
  it('puts what is coming up on the radar, nearest first, each on a course of its own', () => {
    const all = [{ id: 'b', at: now + 6 * H, due: false }, { id: 'a', at: now + H, due: true }, { id: 'old', at: now - H, due: true }, { id: 'far', at: now + 13 * H, due: true }]
    const e = echoes(all, now)
    expect(e.map((x) => x.hours)).toEqual([1, 6]); expect(e[0]!.size).toBeGreaterThan(e[1]!.size)
    expect(echoes([], now)).toEqual([])
    // An hour later it has come nearer on the same course.
    const later = echoes(all, now + H / 2)
    expect(later[0]!.from).toBe(e[0]!.from); expect(later[0]!.hours).toBeLessThan(e[0]!.hours)
    const many = echoes(Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, at: now + (i + 1) * 60e3, due: false })), now)
    expect(many).toHaveLength(9)
    for (const a of many) for (const b of many) if (a !== b) expect(Math.abs(((a.from - b.from + 1.5) % 1) - 0.5)).toBeGreaterThan(0.05)
  })
  it('gives the aurora one ray for each thing finished today', () => {
    const d = { tasks: [{ done: true, doneAt: now - H }, { done: false }, { done: true, doneAt: now - 30 * H }], deadlines: [{ doneAt: now - 2 * H }, {}], doneLog: [{ at: now - 3 * H }], focusLog: [{ at: now - 4 * H }, { at: now - 40 * H }] }
    expect(raysOf(d, now).map((r) => r.focus)).toEqual([true, false, false, false])
    expect(raysOf({ tasks: [], deadlines: [], focusLog: [] }, now)).toEqual([])
  })
  it('sets the tide by today against a usual day, and says nothing without enough days', () => {
    const b = (day: number, input: number): UsageBucket => { const d = new Date(now - day * 24 * H); return { day: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, provider: 'claude', model: 'm', project: 'p', ctx: 0, fast: false, input, output: 0, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0, reasoning: 0, requests: 1 } }
    expect(tideOf([b(0, 300), b(1, 100), b(2, 150), b(3, 50), b(60, 9e9)], now)).toEqual({ today: 300, times: 3 })
    expect(tideOf([b(0, 300), b(1, 100)], now)).toBeNull(); expect(tideOf([b(1, 1), b(2, 1), b(3, 1)], now)).toBeNull(); expect(tideOf(null, now)).toBeNull()
    expect(waterLine(1)).toBe(0); expect(waterLine(2)).toBeGreaterThan(0.5); expect(waterLine(0.5)).toBeLessThan(-0.5); expect(waterLine(1000)).toBe(1); expect(waterLine(0)).toBe(-1)
  })
})

describe('its settings', () => {
  it('are all on for someone who saved before there were any, and leave the rest alone', () => {
    const saved = patchSaved({ settings: { rev: 'x', version: 1, state: { theme: 'radar', tilt: false } } }, useSettings, { clock24: true }).settings!.state
    expect(saved).toMatchObject({ theme: 'radar', tilt: false, clock24: true, world: { lamp: true, weather: true, focus: true, day: true } })
  })
  it('stay as they were picked', () => {
    const world = { lamp: false, weather: true, focus: false, day: true }
    expect(patchSaved({ settings: { rev: 'x', version: 1, state: { world } } }, useSettings, {}).settings!.state).toMatchObject({ world })
  })
})

describe('the radar on any screen', () => {
  it('has everything it counts in the picture, and keeps an hour as long as a ring says', () => {
    for (const shape of [0.3, 390 / 844, 0.75, 1, 1.2, 1360 / 900, 21 / 9, 3.6]) {
      const [a, wide] = courses(shape), hour = perHour(shape)
      for (const e of echoes(Array.from({ length: 30 }, (_, i) => ({ id: `x${i}`, at: now + (i % 12 + 0.95) * H, due: false })), now)) for (const h of [e.hours, 11, 12]) {
        const x = 0.76 * shape * 900 + Math.cos(a + e.from * wide) * h * hour, y = 0.66 * 900 + Math.sin(a + e.from * wide) * h * hour
        expect(Math.min(x, shape * 900 - x, y, 900 - y), `${shape} ${h}`).toBeGreaterThan(8)
      }
    }
    expect(perHour(1360 / 900)).toBe(PER_HOUR); expect(perHour(390 / 844)).toBeLessThan(PER_HOUR)
  })
})
