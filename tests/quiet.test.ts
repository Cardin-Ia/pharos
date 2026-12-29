// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bySource, heldBack, heldBy, parseWebhook, quietNow, quietSummary, ringsAnyway } from '../src/core/notify'
import type { Notif } from '../src/core/types'

const at = (h: number, m = 0) => new Date(2026, 11, 29, h, m)
const rules = { dnd: false, quiet: { enabled: true, from: 60, to: 420 }, urgentBreaksThrough: true }

describe('what quiet hours hold', () => {
  it('ends in the second 1:30 when the clock has already gone back', () => {
    vi.stubEnv('TZ', 'America/New_York')
    try {
      const r = { ...rules, quiet: { enabled: true, from: 1320, to: 90 } }
      for (const offset of ['-04:00', '-05:00']) {
        const until = quietNow(r, new Date(`2026-11-01T01:15:00${offset}`))?.until
        expect(until).toBe(Date.parse(`2026-11-01T01:30:00${offset}`))
        expect(quietNow({ ...r, quietSkip: until }, new Date(2026, 10, 1, 23))?.by).toBe('quiet')
      }
    } finally { vi.unstubAllEnvs() }
  })
  it('never holds what the person set themselves, whatever kind of quiet is on', () => {
    for (const priority of ['low', 'normal', 'high', 'urgent'] as const) {
      expect(heldBy({ priority, own: true }, { ...rules, urgentBreaksThrough: false }, at(3))).toBeUndefined()
      expect(heldBy({ priority, own: true }, { ...rules, dnd: true, urgentBreaksThrough: false }, at(12))).toBeUndefined()
    }
    expect(heldBy({ priority: 'high' }, rules, at(3))).toBe('quiet')
  })
  it('says which quiet is on and until when', () => {
    expect(quietNow(rules, at(3))).toEqual({ by: 'quiet', until: at(7).getTime() })
    expect(quietNow(rules, at(12))).toBeNull()
    expect(quietNow({ ...rules, quiet: { enabled: true, from: 1320, to: 420 } }, at(23))).toEqual({ by: 'quiet', until: new Date(2026, 11, 30, 7).getTime() })
    expect(quietNow({ ...rules, dnd: true, dndUntil: at(5).getTime() }, at(3))).toEqual({ by: 'dnd', until: at(5).getTime() })
    expect(quietNow({ ...rules, quietSkip: at(7).getTime() }, at(3))).toBeNull()
    expect(quietNow({ ...rules, quietSkip: at(7).getTime() }, new Date(2026, 11, 30, 3))?.by).toBe('quiet')
  })
  it('tells at the time of setting that a reminder in quiet hours will still ring', () => {
    expect(ringsAnyway(at(3).getTime(), rules)).toMatch(/quiet hours.*still ring/i)
    expect(ringsAnyway(at(12).getTime(), rules)).toBe('')
    expect(ringsAnyway(at(12).getTime(), { ...rules, dnd: true })).toMatch(/still ring/)
  })
  it('sums up by source and leaves out what was seen', () => {
    const n = (source: string, x: Partial<Notif> = {}) => ({ id: source, title: 'x', source, kind: 'info', priority: 'normal', ts: 0, read: false, held: 'quiet', ...x }) as Notif
    const list = [n('GitHub'), n('GitHub'), n('Inbox'), n('Inbox', { read: true }), n('Inbox', { told: true }), n('Inbox', { held: undefined })]
    expect(heldBack(list)).toHaveLength(3)
    expect(bySource(heldBack(list))).toBe('2 from GitHub, 1 from Inbox')
    expect(quietSummary(heldBack(list))).toMatchObject({ title: '3 signals came in while it was quiet' })
    expect(quietSummary([])).toBeNull()
  })
  it('lets nothing from outside claim to be set by the person', () => {
    expect(parseWebhook({ title: 'Hi', own: true, held: undefined, told: true })).not.toHaveProperty('own')
  })
})

async function app() {
  vi.resetModules()
  const a = {
    data: (await import('../src/store/data')).useData, alerts: (await import('../src/store/notifs')).useNotifs, notify: (await import('../src/store/notifs')).notify,
    settings: (await import('../src/store/settings')).useSettings, persist: await import('../src/store/persist'), engine: await import('../src/engine'),
    platform: (await import('../src/platform')).platform, sound: await import('../src/core/sound'), run: await import('../src/engine/run'),
  }
  await a.persist.ready()
  return a
}

describe('a night with quiet hours on', () => {
  beforeEach(() => {
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.stubGlobal('BroadcastChannel', undefined)
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: at(2, 59) })
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

  it('rings my reminder at 3 AM, holds the rest, and sums it up at 7', async () => {
    const a = await app()
    const tick = async (ms = 1000) => { await vi.advanceTimersByTimeAsync(ms); await a.persist.settled() }
    const rang = vi.spyOn(a.sound, 'playSound').mockImplementation(() => {})
    const shown = vi.spyOn(a.platform, 'notify')
    a.settings.getState().set({ welcomed: true, brief: false })
    a.engine.lead()
    expect(a.settings.getState()).toMatchObject({ quiet: { enabled: true, from: 60, to: 420 }, sound: { on: false } })
    a.data.getState().addReminder({ title: 'Take the bread out', at: at(3).getTime(), priority: 'high' })
    a.data.getState().startTimer(2, 'timer', 'Tea')
    a.notify({ title: 'Build finished', source: 'CI' })
    a.notify({ title: 'New review', source: 'GitHub' })
    await tick()
    expect(shown).not.toHaveBeenCalled()
    vi.setSystemTime(at(3))
    await tick()
    expect(shown).toHaveBeenCalledWith(expect.objectContaining({ title: 'Take the bread out' }))
    expect(rang).toHaveBeenCalledTimes(1)
    vi.setSystemTime(at(3, 2))
    await tick()
    expect(shown).toHaveBeenCalledWith(expect.objectContaining({ title: 'Tea' }))
    expect(rang).toHaveBeenCalledTimes(2)
    expect(a.alerts.getState().list.filter((n) => n.held).map((n) => n.title).sort()).toEqual(['Build finished', 'New review'])
    shown.mockClear()
    vi.setSystemTime(at(6, 59))
    await tick()
    expect(shown).not.toHaveBeenCalled()
    vi.setSystemTime(at(7))
    await tick()
    expect(shown.mock.calls.map(([n]) => n.title)).toEqual(['2 signals came in while it was quiet'])
    await tick(5000)
    expect(shown).toHaveBeenCalledTimes(1)
  })

  it('rings a snoozed signal at the moment that was picked, and a reminder under do not disturb', async () => {
    const a = await app()
    const tick = async (ms = 1000) => { await vi.advanceTimersByTimeAsync(ms); await a.persist.settled() }
    const shown = vi.spyOn(a.platform, 'notify')
    a.settings.getState().set({ welcomed: true, brief: false, dnd: true })
    a.engine.lead()
    const n = a.notify({ title: 'Read this', source: 'Mail' })!
    a.alerts.getState().snooze(n.id, at(3, 30).getTime())
    a.data.getState().addReminder({ title: 'Call', at: at(3, 30).getTime(), priority: 'normal' })
    vi.setSystemTime(at(3, 30))
    await tick(); await tick()
    expect(shown.mock.calls.map(([x]) => x.title).sort()).toEqual(['Call', 'Read this'])
  })

  it('sums up what was held even when the app was closed as the quiet ended', async () => {
    const a = await app()
    a.settings.getState().set({ welcomed: true, brief: false })
    a.notify({ title: 'Build finished', source: 'CI' })
    await a.persist.settled()
    vi.setSystemTime(at(9))
    const b = await app()
    b.engine.lead()
    await vi.advanceTimersByTimeAsync(1000); await b.persist.settled()
    expect(b.alerts.getState().list[0]).toMatchObject({ title: 'While it was quiet: Build finished', held: undefined })
  })

  it('ends early by hand and comes back the next night', async () => {
    const a = await app()
    a.run.endQuiet()
    expect(quietNow(a.settings.getState(), at(3))).toBeNull()
    expect(quietNow(a.settings.getState(), new Date(2026, 11, 30, 3))?.by).toBe('quiet')
  })
  it('holds what a phone press sends, and what the same button sends here rings', async () => {
    const a = await app()
    a.settings.getState().set({ welcomed: true, brief: false }); a.engine.lead()
    const deck = (await import('../src/store/deck')).useDeck
    const act = { id: 'hi', label: 'Hi', icon: 'bell', color: '#fff', phone: true, steps: [{ type: 'notify' as const, title: 'Hi' }] }
    deck.setState((s) => { const b = s.pages[0]!; return { boards: { ...s.boards, [b]: { ...s.boards[b]!, slots: [{ kind: 'action' as const, id: 'hi', action: act }] } } } }); deck.getState().trust(act)
    await a.run.runAction('hi', 'phone'); expect(a.alerts.getState().list[0]).toMatchObject({ held: 'quiet' }); expect(a.alerts.getState().list[0]!.own).toBeFalsy()
    await a.run.runAction('hi'); expect(a.alerts.getState().list[0]).toMatchObject({ own: true }); expect(a.alerts.getState().list[0]!.held).toBeUndefined()
  })
})
