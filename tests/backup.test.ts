// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** One window or tab: its own copy of every module, sharing storage with the others. */
const openWindow = async () => {
  vi.resetModules()
  const w = {
    data: (await import('../src/store/data')).useData,
    bulk: (await import('../src/store/data')).useBulk,
    deck: (await import('../src/store/deck')).useDeck,
    notifs: (await import('../src/store/notifs')).useNotifs,
    settings: (await import('../src/store/settings')).settings,
    layout: (await import('../src/store/layout')).useLayout,
    persist: await import('../src/store/persist'),
    backup: await import('../src/store/backup'),
    io: await import('../src/ui/io'),
  }
  await w.persist.ready()
  return w
}
type Win = Awaited<ReturnType<typeof openWindow>>
const calm = async (...ws: Win[]) => { for (let i = 0; i < 3; i++) { for (const w of ws) await w.persist.settled(); await new Promise((r) => setTimeout(r, 5)) } }
const titles = (w: Win) => w.data.getState().tasks.map((t) => t.title).sort()
const DAY = 86400e3
const noon = +new Date(2026, 11, 1, 12)

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); globalThis.indexedDB = new IDBFactory(); vi.useFakeTimers({ toFake: ['Date'], now: noon }) })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('making backups', () => {
  it('holds what was changed a moment ago, says what is in it, and leaves big files out', async () => {
    const a = await openWindow()
    expect(await a.backup.backupNow('hand')).toBeNull()
    a.bulk.setState({ icsFile: { name: 'x.ics', text: 'x'.repeat(50_000) } })
    a.data.getState().addTask('one'); a.data.getState().addNote('hello'); a.deck.getState().addStarters()
    const b = (await a.backup.backupNow('hand'))!
    expect(b).toMatchObject({ why: 'hand', at: noon, tasks: 1, notes: 1, layouts: a.layout.getState().profiles.length })
    expect(b.buttons).toBeGreaterThan(8)
    expect(b.size).toBeGreaterThan(100); expect(b.size).toBeLessThan(50_000)
    expect(await a.backup.backups()).toEqual([b])
  })
  it('keeps 7 daily ones, the last by hand and the last from before something was replaced', async () => {
    const a = await openWindow()
    a.data.getState().addTask('one')
    for (let i = 0; i < 10; i++) { await a.backup.backupNow('day'); vi.setSystemTime(Date.now() + DAY) }
    for (const why of ['hand', 'import', 'hand', 'restore'] as const) { await a.backup.backupNow(why); vi.setSystemTime(Date.now() + 1000) }
    const all = await a.backup.backups()
    expect(all.map((b) => b.why)).toEqual(['restore', 'hand', ...Array(7).fill('day')])
    expect(all.at(-1)!.at).toBe(noon + 3 * DAY)
    await a.backup.removeBackup(all[0]!.id)
    expect(await a.backup.backups()).toHaveLength(8)
  })
  it('makes one by itself at the start and again when the last is a day old', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: noon })
    const a = await openWindow()
    a.data.getState().addTask('one')
    a.backup.keepBackups(); a.backup.keepBackups()
    const have = async (n: number) => { await vi.waitFor(async () => expect(await a.backup.backups()).toHaveLength(n)); await calm(a); expect(await a.backup.backups()).toHaveLength(n) }
    await have(1)
    vi.advanceTimersByTime(23 * 3600e3); await have(1)
    vi.advanceTimersByTime(3600e3); await have(2)
    // The next start on the same day has nothing to do.
    const b = await openWindow()
    b.backup.keepBackups(); await calm(b); await have(2)
  })
  it('a full disk costs the oldest backup, never the last one, and never a change', async () => {
    const a = await openWindow()
    a.data.getState().addTask('one')
    for (let i = 0; i < 3; i++) { await a.backup.backupNow('day'); vi.setSystemTime(Date.now() + DAY) }
    const put = IDBObjectStore.prototype.put
    let room = 1
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...x) { if (this.name !== 'list' && room-- <= 0) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, x) })
    // Room for the change itself only after one old backup is gone.
    room = 0
    const told = vi.fn(); a.persist.onSaveFailed(told)
    const drop = IDBObjectStore.prototype.delete
    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(function (this: IDBObjectStore, x) { if (this.name === 'docs') room = 1; return drop.call(this, x) })
    a.data.getState().addTask('two')
    await calm(a)
    expect(told).not.toHaveBeenCalled()
    expect((await a.backup.backups()).map((b) => b.at)).toEqual([noon + 2 * DAY, noon + DAY])
    // Nothing helps any more: the change is reported as unsaved and the last backup is still there.
    vi.mocked(IDBObjectStore.prototype.delete).mockRestore(); room = 0
    a.data.getState().addTask('three')
    await calm(a)
    expect(told).toHaveBeenCalledOnce()
    expect((await a.backup.backups()).map((b) => b.at)).toEqual([noon + 2 * DAY])
    await expect(a.backup.backupNow('hand')).rejects.toThrow('full')
    expect(await a.backup.backups()).toHaveLength(1)
    vi.restoreAllMocks()
    expect(titles(await openWindow())).toEqual(['one', 'two'])
  })
})

describe('putting one back', () => {
  it('backs up what another window saves while an import is making its copy', async () => {
    const a = await openWindow()
    const b = await openWindow()
    a.data.getState().addTask('before')
    await calm(a, b)
    const put = IDBObjectStore.prototype.put
    let copies = 0
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'docs' && !copies++) b.data.getState().addTask('meanwhile')
      return put.apply(this, args)
    })
    const going = a.io.applyImport({ app: 'pharos', content: { tasks: [{ title: 'file' }] } })
    a.data.getState().addTask('after')
    await going
    await calm(a, b)
    expect(titles(a)).toEqual(['after', 'file'])
    const before = (await a.backup.backups()).filter((x) => x.why === 'import')
    expect(before).toHaveLength(1)
    expect(copies).toBe(2)
    await a.backup.restore(before[0]!.id)
    expect(titles(a)).toEqual(['before', 'meanwhile'])
  })
  it('keeps the next undelivered repeat only for the same schedule', async () => {
    const a = await openWindow()
    const { checkReminders } = await import('../src/engine')
    const at = noon + 65000
    for (const title of ['Same', 'Changed', 'Moved']) {
      a.data.getState().addReminder({ title, at, priority: 'normal', repeat: { every: 'day', n: 1 } })
    }
    const old = (await a.backup.backupNow('day'))!
    vi.setSystemTime(at + DAY)
    await checkReminders(Date.now())
    const [, changed, moved] = a.data.getState().reminders
    a.data.getState().editReminder(changed!.id, { repeat: { every: 'day', n: 2 } })
    a.data.getState().editReminder(moved!.id, { at: at + 2 * DAY + 3600e3 })
    await a.backup.restore(old.id)
    expect(a.data.getState().reminders.map((r) => [r.title, r.at])).toEqual([['Changed', at], ['Moved', at], ['Same', at + 2 * DAY]])
    await checkReminders(Date.now())
    expect(a.notifs.getState().list.map((n) => n.title).sort()).toEqual(['Changed', 'Moved'])
  })
  it('shows in every window, stays after a restart, and can be undone', async () => {
    const a = await openWindow()
    const b = await openWindow()
    a.data.getState().addTask('then'); a.settings().set({ name: 'Sam' })
    await calm(a, b)
    const old = (await a.backup.backupNow('day'))!
    a.data.getState().removeTask(a.data.getState().tasks[0]!.id)
    b.data.getState().addTask('now'); b.settings().set({ name: 'Alex' }); b.deck.getState().addStarters()
    await calm(a, b)
    await a.backup.restore(old.id)
    await calm(a, b)
    // The deck had never been changed when the backup was made, so it is empty again too.
    for (const w of [a, b, await openWindow()]) {
      expect(titles(w)).toEqual(['then'])
      expect(w.settings().name).toBe('Sam')
      expect(Object.keys(w.deck.getState().boards)).toEqual(Object.keys(w.deck.getInitialState().boards))
    }
    const [before] = (await a.backup.backups()).filter((x) => x.why === 'restore')
    await b.backup.restore(before!.id)
    await calm(a, b)
    for (const w of [a, b]) { expect(titles(w)).toEqual(['now']); expect(w.settings().name).toBe('Alex') }
  })
  it('a change still waiting is in the copy from before, and one made after lands on top', async () => {
    const a = await openWindow()
    a.data.getState().addTask('then')
    const old = (await a.backup.backupNow('hand'))!
    a.data.getState().addTask('just before')
    const going = a.backup.restore(old.id)
    a.data.getState().addTask('just after')
    await going
    await calm(a)
    expect(titles(a)).toEqual(['just after', 'then'])
    expect(titles(await openWindow())).toEqual(['just after', 'then'])
    const [before] = (await a.backup.backups()).filter((x) => x.why === 'restore')
    expect(before!.tasks).toBe(2)
  })
  it('sees what another window saves in the meantime before it replaces it', async () => {
    const a = await openWindow()
    const b = await openWindow()
    a.data.getState().addTask('then')
    await calm(a, b)
    const old = (await a.backup.backupNow('hand'))!
    let asked = 0
    await a.persist.replaceSaved(async (now) => {
      if (!asked++) { b.data.getState().addTask('from b'); await b.persist.settled() }
      else expect((now.data!.state as { tasks: unknown[] }).tasks).toHaveLength(2)
      return now
    })
    expect(asked).toBe(2)
    expect(await a.backup.backups()).toEqual([old])
  })
  it('does not ring again for what is over, or start the setup again', async () => {
    const a = await openWindow()
    a.data.getState().addReminder({ title: 'soon', at: noon + 3600e3, priority: 'high' })
    a.data.getState().addReminder({ title: 'far', at: noon + 30 * DAY, priority: 'high' })
    a.data.getState().startTimer(25, 'work')
    const old = (await a.backup.backupNow('day'))!
    vi.setSystemTime(noon + 2 * DAY)
    a.settings().set({ welcomed: true })
    a.notifs.getState().push({ title: 'x', source: 's', kind: 'info', priority: 'low', dedupeKey: 'once' })
    await a.backup.restore(old.id)
    expect(a.data.getState().timer).toBeNull()
    expect(a.data.getState().reminders.map((r) => !!r.firedAt)).toEqual([true, false])
    expect(a.notifs.getState().push({ title: 'x', source: 's', kind: 'info', priority: 'low', dedupeKey: 'once' })).toBeNull()
    expect(a.settings().welcomed).toBe(true)
  })
  it('changes nothing when there is no room to keep what is there now', async () => {
    const a = await openWindow()
    a.data.getState().addTask('then')
    const old = (await a.backup.backupNow('day'))!
    a.data.getState().addTask('now')
    await calm(a)
    const put = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...x) { if (this.name === 'docs') throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, x) })
    await expect(a.backup.restore(old.id)).rejects.toThrow('no room to keep a copy')
    vi.restoreAllMocks()
    expect(titles(await openWindow())).toEqual(['now', 'then'])
    expect(await a.backup.backups()).toEqual([old])
    await expect(a.backup.restore('nope')).rejects.toThrow('no longer there')
  })
})

describe('erasing everything', () => {
  it('takes the backups too', async () => {
    const a = await openWindow()
    a.data.getState().addTask('secret')
    await a.backup.backupNow('day')
    vi.spyOn(location, 'reload').mockImplementation(() => {})
    await a.io.eraseAll()
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain('pharos:backups')
    expect(await (await openWindow()).backup.backups()).toEqual([])
  })
  it('also one that another window is writing at that moment', async () => {
    const a = await openWindow()
    const b = await openWindow()
    a.data.getState().addTask('secret')
    await calm(a, b)
    vi.spyOn(location, 'reload').mockImplementation(() => {})
    const late = b.backup.backupNow('hand').catch(() => null)
    await a.persist.clearSaved()
    await late
    await calm(a)
    expect(await (await openWindow()).backup.backups()).toEqual([])
  })
})

it('a database from before there were backups opens as it is', async () => {
  await new Promise<void>((ok) => {
    const r = indexedDB.open('pharos:state', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('stores').put({ rev: 'old', version: 1, state: { tasks: [{ id: 'a', title: 'from 1.0', done: false, createdAt: 1 }] } }, 'data')
    r.onsuccess = () => { r.result.close(); ok() }
  })
  const a = await openWindow()
  expect(titles(a)).toEqual(['from 1.0'])
  expect(await a.backup.backupNow('day')).toMatchObject({ tasks: 1 })
})
