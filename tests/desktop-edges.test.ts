// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allActions, describeStep, mustConfirm, needsDesktop } from '../src/core/actions'

// Separate queues and snapshots sharing one database. Delay cross-tab updates until an explicit ready().
async function tab() {
  vi.resetModules()
  const app = {
    data: (await import('../src/store/data')).useData,
    alerts: (await import('../src/store/notifs')).useNotifs,
    deck: await import('../src/store/deck'),
    ui: (await import('../src/store/ui')).useUi,
    persist: await import('../src/store/persist'),
    engine: await import('../src/engine'),
    run: (await import('../src/engine/run')).runAction,
    platform: (await import('../src/platform')).platform,
    io: await import('../src/ui/io'),
  }
  await app.persist.ready()
  return app
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('BroadcastChannel', undefined)
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'], now: new Date(2026, 11, 29, 12) })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('ready-made buttons', () => {
  it('all work in a browser', async () => {
    const { deck } = await tab()
    const all = allActions(deck.starterDeck())
    expect(all.length).toBeGreaterThan(8)
    expect(all.filter(needsDesktop).map((a) => a.label)).toEqual([])
  })
})

describe('reminder delivery', () => {
  it('checks newly scheduled reminders after a clock rollback and catches up only once after a jump', async () => {
    const a = await tab()
    const noon = Date.now()
    a.engine.lead()
    vi.setSystemTime(noon - 3600e3)
    a.data.getState().addReminder({ title: 'Call', at: Date.now() + 2000, priority: 'high' })
    await a.persist.settled()
    const tick = async () => { await vi.advanceTimersByTimeAsync(1000); await a.persist.settled() }
    await tick()
    expect(a.alerts.getState().list).toEqual([])
    await tick()
    expect(a.alerts.getState().list).toMatchObject([{ title: 'Call', ts: Date.now() }])
    a.data.getState().addReminder({ title: 'Lunch', at: noon, priority: 'normal' })
    vi.setSystemTime(noon + 3600e3)
    await tick()
    vi.setSystemTime(noon - 1000)
    await tick()
    vi.setSystemTime(noon + 7200e3)
    await tick()
    expect((await tab()).alerts.getState().list).toMatchObject([
      { title: 'Lunch', body: expect.stringContaining('Was due at') }, { title: 'Call' },
    ])
  })

  it('rolls back on a full second store and delivers once when two tabs retry the same alert', async () => {
    const a = await tab()
    a.data.getState().addReminder({ title: 'Call', at: Date.now(), priority: 'urgent' })
    await a.persist.settled()
    const put = IDBObjectStore.prototype.put
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (args[1] === 'notifs') throw new DOMException('full', 'QuotaExceededError')
      return put.apply(this, args)
    })
    a.engine.lead()
    await a.persist.settled()
    expect(a.ui.getState().toasts.at(-1)?.text).toContain('no room')
    const b = await tab()
    for (const w of [a, b]) {
      expect(w.data.getState().reminders[0]!.firedAt).toBeUndefined()
      expect(w.alerts.getState().list).toEqual([])
    }
    full.mockRestore()
    vi.setSystemTime(Date.now() + 1000)
    b.engine.lead()
    await vi.advanceTimersByTimeAsync(1000)
    await Promise.all([a.persist.settled(), b.persist.settled()])
    const saved = await tab()
    expect(saved.alerts.getState().list).toMatchObject([{ title: 'Call' }])
    expect(saved.data.getState().reminders[0]!.firedAt).toBe(saved.alerts.getState().list[0]!.ts)
  })
})

describe('queued edits in two tabs', () => {
  it('warns again about full storage after the clock moves back, without repeating every tick', async () => {
    const a = await tab()
    const full = new DOMException('full', 'QuotaExceededError')
    a.engine.trouble(full)
    vi.setSystemTime(Date.now() - 3600e3)
    a.engine.trouble(full)
    a.engine.trouble(full)
    expect(a.ui.getState().toasts.map(t => t.text)).toEqual([
      expect.stringContaining('no room'), expect.stringContaining('no room'),
    ])
  })

  it('preserves edits made after requesting a replacement even with an earlier save queued', async () => {
    const a = await tab()
    const b = await tab()
    a.data.getState().addTask('before')
    const importing = a.io.applyImport({ app: 'pharos', content: { tasks: [{ title: 'from backup' }] } })
    a.data.getState().addTask('after')
    b.data.getState().addNote('other tab')
    await Promise.all([importing, a.persist.settled(), b.persist.settled()])
    await Promise.all([a.persist.ready(), b.persist.ready()])
    for (const w of [a, b, await tab()]) {
      expect(w.data.getState().tasks.map(t => t.title)).toEqual(['after', 'from backup'])
      expect(w.data.getState().notes.map(n => n.text)).toEqual(['other tab'])
    }
  })

  it('replays an unsaved edit exactly once over a competing save after quota is freed', async () => {
    const a = await tab()
    const b = await tab()
    const failed = vi.fn()
    a.persist.onSaveFailed(failed)
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementationOnce(() => { throw new DOMException('full', 'QuotaExceededError') })
    const id = a.data.getState().addNote('draft')
    await a.persist.settled()
    expect(failed).toHaveBeenCalledWith(expect.objectContaining({ name: 'QuotaExceededError' }))
    b.data.getState().addNote('other tab')
    await b.persist.settled()
    await a.persist.ready()
    a.data.getState().editNote(id, { text: 'finished' })
    await a.persist.settled()
    expect((await tab()).data.getState().notes).toMatchObject([{ id, text: 'finished' }, { text: 'other tab' }])
  })
})

it('keeps a nested command using a trusted starter id disabled on desktop after import and reload', async () => {
  const a = await tab()
  a.deck.useDeck.getState().addStarters()
  await a.persist.settled()
  const { trusted } = a.deck.useDeck.getState()
  expect(trusted['d-focus']).toBeTruthy()
  const action = {
    id: 'd-focus', label: 'Focus 25', phone: true, hotkey: 'F8', confirm: false,
    steps: [{ type: 'timer', minutes: 25, command: 'extra' }, { type: 'command', command: 'echo review' }],
  }
  await a.io.applyImport({ app: 'pharos', deck: { trusted, pages: ['home'], boards: {
    home: { slots: [{ kind: 'folder', board: 'deep' }] },
    deep: { slots: [{ kind: 'action', id: 'd-focus', action }] },
  } } })
  const b = await tab()
  b.platform.caps.commands = true
  const approve = vi.spyOn(b.platform.deck, 'approve')
  const begin = vi.spyOn(b.platform.deck, 'begin')
  const step = vi.spyOn(b.platform.deck, 'runStep')
  const deck = b.deck.useDeck.getState()
  const [button] = allActions(deck)
  expect(deck.trusted).toEqual({})
  expect(button!.id).not.toBe(action.id)
  expect(button!.phone).toBeUndefined()
  expect(button!.hotkey).toBeUndefined()
  expect(button!.steps[0]).not.toHaveProperty('command')
  expect(button!.steps.map(describeStep)).toEqual(['Start a 25 minute timer', 'Run command: echo review'])
  expect(mustConfirm(button!)).toBe(true)
  expect(await b.run(action.id)).toBe(false)
  for (const source of ['phone', 'hotkey', 'palette', 'deck'] as const) expect(await b.run(button!.id, source)).toBe(false)
  expect(b.ui.getState().sheet).toBe('review')
  expect(b.data.getState().timer).toBeNull()
  expect(approve).not.toHaveBeenCalled()
  expect(begin).not.toHaveBeenCalled()
  expect(step).not.toHaveBeenCalled()
})
