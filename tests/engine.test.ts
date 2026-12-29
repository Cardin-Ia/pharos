// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const at = (h: number, m = 0, d = 29) => new Date(2026, 11, d, h, m)
async function app() {
  vi.resetModules()
  const a = {
    data: (await import('../src/store/data')).useData, alerts: (await import('../src/store/notifs')).useNotifs, notify: (await import('../src/store/notifs')).notify, settings: (await import('../src/store/settings')).useSettings,
    rules: (await import('../src/store/rules')).useRules, deck: (await import('../src/store/deck')).useDeck, layout: (await import('../src/store/layout')).useLayout, ui: (await import('../src/store/ui')).useUi,
    persist: await import('../src/store/persist'), engine: await import('../src/engine'), acts: await import('../src/engine/rules'), platform: (await import('../src/platform')).platform, sound: await import('../src/core/sound'), io: await import('../src/ui/io'), deal: await import('../src/ui/deal'),
  }
  await a.persist.ready()
  a.settings.getState().set({ welcomed: true, brief: false, quiet: { enabled: false, from: 0, to: 0 } })
  vi.spyOn(a.sound, 'playSound').mockImplementation(() => {})
  return a
}
type App = Awaited<ReturnType<typeof app>>
const tick = async (a: App, ms = 1000) => { await vi.advanceTimersByTimeAsync(ms); await a.persist.settled() }
const titles = (a: App) => a.alerts.getState().list.map((n) => n.title)

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: at(11) })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('reminders', () => {
  it('rings a repeat again and again and goes on to the next time', async () => {
    const a = await app()
    a.engine.lead()
    a.data.getState().addReminder({ title: 'Stretch', at: at(12).getTime(), priority: 'high', repeat: { every: 'hour', n: 2 } })
    vi.setSystemTime(at(12)); await tick(a)
    expect(titles(a)).toEqual(['Stretch']); expect(a.data.getState().reminders).toMatchObject([{ at: at(14).getTime() }]); expect(a.data.getState().reminders[0]).not.toHaveProperty('firedAt')
    vi.setSystemTime(at(14)); await tick(a)
    expect(titles(a)).toEqual(['Stretch', 'Stretch'])
  })
  it('moves along with the date it goes by, and keeps quiet once the thing is done', async () => {
    const a = await app()
    a.engine.lead()
    const d = a.data.getState()
    const essay = d.addTask('Essay', at(20).getTime()), lab = d.addDeadline({ title: 'Lab', at: at(18).getTime() })
    for (const [id, kind, t] of [[essay, 'task', 18], [lab, 'deadline', 16]] as const) d.addReminder({ title: kind, at: at(t).getTime(), priority: 'high', before: { kind, id, ms: 2 * 3600e3 } })
    d.editTask(essay, { due: at(21).getTime() })
    expect(a.data.getState().reminders.find((r) => r.before!.id === essay)!.at).toBe(at(19).getTime())
    d.toggleDeadline(lab)
    vi.setSystemTime(at(16)); await tick(a); expect(titles(a)).toEqual([])
    vi.setSystemTime(at(19)); await tick(a)
    expect(a.alerts.getState().list).toMatchObject([{ title: 'task is in 2 hours', own: true, about: { kind: 'task', id: essay } }])
    // Done, right from the signal.
    a.deal.dealsFor(a.alerts.getState().list[0]!)[0]!.run()
    expect(a.data.getState().tasks[0]).toMatchObject({ done: true }); expect(a.alerts.getState().list[0]!.dismissedAt).toBeTruthy()
    d.removeTask(essay); expect(a.data.getState()).toMatchObject({ reminders: [{ title: 'deadline' }], doneLog: [{ id: essay, kind: 'task' }] })
  })
  it('sums up what was missed while it was closed and rings a missed repeat once', async () => {
    const a = await app()
    for (const [i, t] of ['One', 'Two', 'Three'].entries()) a.data.getState().addReminder({ title: t, at: at(12 + i).getTime(), priority: 'normal', ...(i === 2 && { repeat: { every: 'day', n: 1 } }) })
    await a.persist.settled()
    vi.setSystemTime(at(9, 0, 31))
    const shown = vi.spyOn(a.platform, 'notify')
    a.engine.lead(); await tick(a)
    expect(titles(a)).toEqual(['3 reminders came up while Pharos was closed or asleep', 'Three', 'Two', 'One'])
    expect(shown).toHaveBeenCalledTimes(1)
    expect(a.data.getState().reminders.find((r) => r.title === 'Three')).toMatchObject({ at: at(14, 0, 31).getTime() })
  })
})

describe('sources', () => {
  it('mutes one source and leaves the others and your own alone', async () => {
    const a = await app()
    a.settings.getState().set({ sources: { CI: { mute: true }, GitHub: { sound: 'horn' } }, sound: { on: true, volume: 0.5 } })
    a.engine.lead()
    const shown = vi.spyOn(a.platform, 'notify')
    a.notify({ title: 'Build', source: 'CI', priority: 'urgent' }); a.notify({ title: 'Review', source: 'GitHub' }); a.notify({ title: 'Mine', source: 'CI', own: true }); await tick(a)
    expect(shown.mock.calls.map(([n]) => n.title)).toEqual(['Review', 'Mine']); expect(a.sound.playSound).toHaveBeenCalledWith('horn', 0.5)
    expect(a.alerts.getState().list.find((n) => n.title === 'Build')).toMatchObject({ held: 'muted' })
  })
})

describe('rules at work', () => {
  const deckOf = (a: App) => { const board = a.deck.getState().pages[0]!; for (const [id, steps] of [['look', [{ type: 'theme', theme: 'fog' }]], ['site', [{ type: 'url', url: 'https://example.com' }]]] as const) { const act = { id, label: id, icon: 'zap', color: '#fff', steps: steps as never }; a.deck.setState((s) => ({ boards: { ...s.boards, [board]: { ...s.boards[board]!, slots: [...s.boards[board]!.slots, { kind: 'action' as const, id, action: act }] } } })); a.deck.getState().trust(act) } }
  it('offers a button that opens things when a webhook sets it off, and presses it when the clock does', async () => {
    const a = await app()
    deckOf(a)
    const opened = vi.spyOn(a.platform, 'openUrl').mockImplementation(() => {})
    a.rules.getState().put({ name: 'On fail', on: true, when: { type: 'signal', words: 'failed' }, then: [{ type: 'button', id: 'site' }] })
    a.rules.getState().put({ name: 'Noon', on: true, when: { type: 'time', at: 720, days: [] }, then: [{ type: 'button', id: 'site' }, { type: 'say', text: 'Lunch' }] })
    a.engine.lead()
    a.notify({ title: 'Build failed', source: 'Webhook' }); await tick(a)
    expect(opened).not.toHaveBeenCalled()
    const offer = a.alerts.getState().list[0]!
    expect(offer).toMatchObject({ source: 'Rules', button: 'site', rule: true }); expect(offer.own).toBeFalsy()
    a.deal.dealsFor(offer).find((x) => x.id === 'button')!.run(); await tick(a); expect(opened).toHaveBeenCalledTimes(1)
    vi.setSystemTime(at(12, 0)); await tick(a); await tick(a)
    expect(opened).toHaveBeenCalledTimes(2); expect(a.ui.getState().spoken?.text).toBe('Lunch')
  })
  it('stops two things that set each other off, and tells of a due date once', async () => {
    const a = await app()
    const id = a.rules.getState().put({ name: 'Loop', on: true, when: { type: 'focus', what: 'start' }, then: [{ type: 'notify', title: 'x', priority: 'low' }] })
    a.rules.getState().put({ name: 'Soon', on: true, when: { type: 'deadline', hours: 3 }, then: [{ type: 'notify', title: '{title} {left}', priority: 'high' }] })
    a.data.getState().addTask('Essay', at(13).getTime())
    a.engine.lead()
    for (let i = 0; i < 20; i++) a.data.getState().startTimer(5, 'work')
    await tick(a, 5000)
    expect(titles(a).filter((t) => t === 'x')).toHaveLength(6); expect(titles(a).filter((t) => t === 'Essay is in 2 hours')).toHaveLength(1); expect(a.rules.getState().ran[id]).toBeTruthy()
  })
})

describe('taking it all along', () => {
  it('carries rules, repeats and finished things, with rules switched off', async () => {
    const a = await app()
    a.data.getState().addReminder({ title: 'Rent', at: at(9, 0, 31).getTime(), priority: 'high', repeat: { every: 'month', n: 1, day: 31 } })
    a.data.setState({ doneLog: [{ id: 'z', kind: 'task', title: 'Old', at: 5 }], deadlines: [{ id: 'd', title: 'Lab', at: 9, createdAt: 1, doneAt: 8 }] })
    a.rules.getState().put({ name: 'R', on: true, when: { type: 'open' }, then: [{ type: 'say', text: 'Hi' }] })
    a.settings.getState().set({ keys: { signals: 'q' }, sources: { CI: { mute: true } } })
    const { file } = JSON.parse(JSON.stringify(a.io.buildExport(true)))
    a.data.setState({ reminders: [], doneLog: [], deadlines: [] }); a.settings.getState().set({ keys: {}, sources: {} })
    await a.io.applyImport(file)
    expect(a.data.getState()).toMatchObject({ reminders: [{ repeat: { every: 'month', n: 1, day: 31 } }], doneLog: [{ title: 'Old' }], deadlines: [{ doneAt: 8 }] })
    expect(a.settings.getState()).toMatchObject({ keys: { signals: 'q' }, sources: { CI: { mute: true } } }); expect(a.rules.getState().rules.map((r) => r.on)).toEqual([true, false])
  })
})
