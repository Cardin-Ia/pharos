// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { whileSeen } from '../src/buddies/awake'
import { airOf, anything, newMemory, told, worthReading, type Facts } from '../src/buddies/mind'

const at = (h: number, m = 0, d = 29) => new Date(2026, 11, d, h, m)
async function app() {
  vi.resetModules()
  const a = {
    data: (await import('../src/store/data')).useData, notifs: (await import('../src/store/notifs')).useNotifs, settings: (await import('../src/store/settings')).useSettings,
    persist: await import('../src/store/persist'), engine: await import('../src/engine'), buddy: await import('../src/store/buddy'), facts: await import('../src/buddies/facts'), io: await import('../src/ui/io'),
  }
  await a.persist.ready()
  a.settings.getState().set({ welcomed: true, quiet: { enabled: false, from: 0, to: 0 } })
  a.data.getState().addTask('Essay', at(17).getTime())
  return a
}
type App = Awaited<ReturnType<typeof app>>
const minute = async (a: App) => { await vi.advanceTimersByTimeAsync(61_000); await a.persist.settled() }
const mornings = (a: App) => a.notifs.getState().list.filter((n) => n.title === 'First light').length

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: at(8) })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('the morning', () => {
  it('is left to the buddy, and still comes as a signal when the buddy never got to it', async () => {
    const a = await app()
    a.engine.lead(); await minute(a)
    expect(mornings(a)).toBe(0)
    vi.setSystemTime(at(12, 5)); await minute(a)
    expect(mornings(a)).toBe(1)
  })
  it('gives no signal for the rest of the day once the buddy has told it', async () => {
    const a = await app()
    a.buddy.useBuddy.setState((s) => ({ memory: { ...s.memory, at: { 'briefing:2026-12-29': at(8).getTime() } } }))
    a.engine.lead(); vi.setSystemTime(at(13)); await minute(a)
    expect(mornings(a)).toBe(0)
  })
  it('comes as a signal at once when the buddy is off, hushed, elsewhere or asked not to', async () => {
    const off: ((a: App) => object)[] = [
      (a) => ({ buddy: { ...a.settings.getState().buddy, on: false } }), (a) => ({ talk: { ...a.settings.getState().talk, brief: false } }),
      () => ({ hushUntil: at(9).getTime() }), () => ({ mode: 'dock' }),
    ]
    for (const how of off) {
      vi.stubGlobal('indexedDB', new IDBFactory()); vi.setSystemTime(at(8))
      const a = await app()
      a.settings.getState().set(how(a)); a.engine.lead(); await minute(a)
      expect(mornings(a), JSON.stringify(how(a))).toBe(1)
    }
  })
  it('counts for the buddy when it came as a signal', async () => {
    const a = await app()
    const m = a.facts.remembered(newMemory(), { 'brief:2026-12-29': 5 }, at(9).getTime())
    expect(m.at).toEqual({ 'briefing:2026-12-29': 5 })
    expect(a.facts.remembered(newMemory(), { 'brief:2026-12-28': 5 }, at(9).getTime()).at).toEqual({})
  })
})

describe('hush', () => {
  it('holds for as long as it was asked for and can be ended', async () => {
    const a = await app()
    a.buddy.hush(60)
    expect(a.settings.getState().hushUntil).toBe(at(9).getTime())
    a.buddy.unhush()
    expect(a.settings.getState().hushUntil).toBeUndefined()
  })
})

describe('a visit', () => {
  it('starts again after an hour away and not before', async () => {
    const a = await app()
    a.facts.arriveHere(at(8).getTime()); a.facts.markSeen(at(8).getTime())
    a.facts.arriveHere(at(8, 40).getTime())
    expect(a.facts.gather(at(8, 41).getTime()).visit).toEqual({ from: at(8).getTime(), before: null })
    a.facts.markSeen(at(8, 40).getTime()); a.facts.arriveHere(at(10).getTime())
    expect(a.facts.gather(at(10).getTime()).visit).toEqual({ from: at(10).getTime(), before: at(8, 40).getTime() })
  })
})

describe('talk settings in an export', () => {
  it('come along when they are whole and are left out when they are not', async () => {
    const a = await app()
    const { settings: given } = JSON.parse(JSON.stringify(a.io.buildExport(false).file))
    expect(given.talk).toEqual({ chat: 'normal', brief: true, point: true, sit: true }); expect(given.voice).toEqual({ on: false, volume: 0.8, uri: null })
    await a.io.applyImport({ app: 'pharos', version: 1, settings: { talk: { ...given.talk, chat: 'chatty', sit: false }, voice: { on: true, volume: 0.5, uri: 'x' } } })
    expect(a.settings.getState().talk).toEqual({ chat: 'chatty', brief: true, point: true, sit: false }); expect(a.settings.getState().voice.uri).toBe('x')
    await a.io.applyImport({ app: 'pharos', version: 1, settings: { talk: { chat: 'loud', brief: true, point: true, sit: true }, voice: { on: true, volume: 9, uri: null }, depth: '2d' } })
    expect(a.settings.getState().talk.chat).toBe('chatty'); expect(a.settings.getState().voice.volume).toBe(0.5)
  })
})

describe('while the page is hidden', () => {
  it('has no timer at all, and looks again at once when it comes back', () => {
    const page = Object.assign(new EventTarget(), { hidden: false })
    const show = (seen: boolean) => { page.hidden = !seen; page.dispatchEvent(new Event('visibilitychange')) }
    const job = vi.fn()
    const stop = whileSeen(1000, job, page as unknown as Document)
    vi.advanceTimersByTime(2000); expect(job).toHaveBeenCalledTimes(3)
    show(false); expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(60_000); expect(job).toHaveBeenCalledTimes(3)
    show(true); expect(job).toHaveBeenCalledTimes(4)
    stop(); expect(vi.getTimerCount()).toBe(0); show(false); show(true); expect(job).toHaveBeenCalledTimes(4)
  })
})

describe('talk to me', () => {
  const now = at(15).getTime()
  const facts = (o: Partial<Facts> = {}): Facts => ({ now, tasks: [], deadlines: [], reminders: [], focusLog: [], timer: null, signals: [], quiet: false, h24: true, celsius: true, ...o })
  const dl = (title: string, h: number) => ({ id: title, title, at: now + h * 3600e3, createdAt: 0 })
  it('gives the most pressing thing first, then what was not said yet, and nothing when there is nothing', () => {
    const f = facts({ deadlines: [dl('Essay', 0.5), dl('Lab', 3)] })
    const a = anything(f, newMemory())!
    expect(a.values.title).toBe('Essay')
    const b = anything(f, told(newMemory(), a, now))!
    expect(b.values.title).toBe('Lab')
    expect(anything(facts(), newMemory())).toBeNull()
  })
  it('has no day to read out while nothing was written down and nothing is connected', () => {
    const off = { data: null, error: '' }
    expect(worthReading(facts({ calendar: off, weather: off }))).toBe(false)
    expect(worthReading(facts({ deadlines: [dl('Essay', 400)] }))).toBe(true)
    expect(worthReading(facts({ calendar: { data: { events: [], from: now - 86400e3, to: now + 9 * 86400e3 }, error: null, okAt: now } }))).toBe(true)
  })
  it('feels only weather that is really known', () => {
    const w = (code: number, feels: number, okAt = now) => ({ now, weather: { data: { now: { temp: feels, feels, code, wind: 0, humidity: 0, day: true } } as never, error: null, okAt } })
    expect(airOf({ now })).toBeNull(); expect(airOf(w(63, 10))).toBe('rain'); expect(airOf(w(73, -2))).toBe('snow'); expect(airOf(w(0, 0))).toBe('cold'); expect(airOf(w(0, 18))).toBeNull()
    expect(airOf(w(63, 10, now - 86400e3))).toBeNull()
  })
})
