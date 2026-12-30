// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** One window or tab: its own copy of every module, sharing storage with the others. */
const openWindow = async () => {
  vi.resetModules()
  const w = {
    data: (await import('../src/store/data')).useData,
    notifs: (await import('../src/store/notifs')).useNotifs,
    settings: (await import('../src/store/settings')).settings,
    persist: await import('../src/store/persist'),
    live: await import('../src/store/live'),
    feeds: await import('../src/engine/feeds'),
    player: await import('../src/engine/player'),
    engine: { ...(await import('../src/engine/index')), ...(await import('../src/engine/deliver')) },
    platform: (await import('../src/platform')).platform,
    ui: await import('../src/store/ui'),
    run: await import('../src/engine/run'),
  }
  await w.persist.ready()
  return w
}
type Win = Awaited<ReturnType<typeof openWindow>>
/** Until every change made in these windows is on disk and has reached the others. */
const calm = async (...ws: Win[]) => { for (let i = 0; i < 3; i++) { for (const w of ws) await w.persist.settled(); await new Promise((r) => setTimeout(r, 5)) } }
const titles = (w: Awaited<ReturnType<typeof openWindow>>) => w.data.getState().tasks.map((t) => t.title).sort()

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); globalThis.indexedDB = new IDBFactory() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('erasing and saving at the same time', () => {
  it('a window with changes still waiting writes none of them back', async () => {
    const a = await openWindow()
    const b = await openWindow()
    const again = vi.spyOn(location, 'reload').mockImplementation(() => {})
    b.data.getState().addTask('old')
    await calm(a, b)
    // Neither has heard from the other: one erases while the other still has something to save.
    const gone = a.persist.clearSaved()
    b.data.getState().addTask('back from the dead')
    await gone
    await calm(b)
    expect(again).toHaveBeenCalled()
    expect(titles(await openWindow())).toEqual([])
  })
})

describe('changes made while something bigger is being saved', () => {
  it('land on top of it instead of getting lost', async () => {
    const a = await openWindow()
    a.data.getState().addTask('before')
    const big = a.persist.transact([a.data], (d) => [[{ tasks: [...d.tasks, { id: 'x', title: 'from the file', done: false, createdAt: 1 }] }], null])
    a.data.getState().addTask('typed meanwhile')
    await big
    await calm(a)
    expect(titles(a)).toEqual(['before', 'from the file', 'typed meanwhile'])
    expect(titles(await openWindow())).toEqual(titles(a))
  })
  it('replacing the list keeps what was typed after', async () => {
    const a = await openWindow()
    a.data.getState().addTask('before')
    await calm(a)
    const big = a.persist.transact([a.data], () => [[{ tasks: [] }], null])
    a.data.getState().addTask('after')
    await big
    await calm(a)
    expect(titles(await openWindow())).toEqual(['after'])
  })
  it('a theme or price added in another window survives bringing in a copy', async () => {
    const a = await openWindow()
    const { planImport, commitImport } = await import('../src/ui/io')
    const { THEMES } = await import('../src/theme/themes')
    const plan = planImport({ app: 'pharos', themes: [{ ...THEMES[0], id: 'mine-1', name: 'From the file' }] })
    const b = await openWindow()
    b.settings().set({ customThemes: [{ ...THEMES[0]!, id: 'mine-2', name: 'Made meanwhile' }] })
    await calm(b)
    await commitImport(plan)
    await calm(a, b)
    expect((await openWindow()).settings().customThemes.map((t) => t.name).sort()).toEqual(['From the file', 'Made meanwhile'])
  })
  it('a fault in something that reacts to a save does not hold up the next one', async () => {
    const a = await openWindow()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const off = a.data.subscribe(() => { throw new Error('listener') })
    await a.persist.transact([a.data], () => [[{ focusLog: [{ at: 1, minutes: 5 }] }], null])
    off()
    a.data.getState().addTask('still works')
    await calm(a)
    expect(titles(await openWindow())).toEqual(['still works'])
  })
})

describe('two windows at the same layout, deck and timer', () => {
  const both = async () => {
    const a = await openWindow()
    const la = (await import('../src/store/layout')).useLayout, da = (await import('../src/store/deck')).useDeck
    await calm(a)
    const b = await openWindow()
    const lb = (await import('../src/store/layout')).useLayout, db = (await import('../src/store/deck')).useDeck
    return { a, b, la, lb, da, db }
  }
  it('moving a card keeps the place of one the other window just added', async () => {
    const { a, b, la, lb } = await both()
    const page = la.getState().profiles.find((p) => p.id === la.getState().active)!.pages[0]!
    const stale = page.layouts.lg!.map((c) => ({ ...c }))
    lb.getState().addWidget('notes', { w: 4, h: 4 })
    la.getState().setLayouts(page.id, { lg: stale })
    await calm(a, b)
    const now = la.getState().profiles.flatMap((p) => p.pages).find((p) => p.id === page.id)!
    expect(now.items).toHaveLength(page.items.length + 1)
    expect(now.layouts.lg!.map((c) => c.i).sort()).toEqual(now.items.map((x) => x.id).sort())
  })
  it('taking the same widget out twice does not take its neighbour', async () => {
    const { a, b, la, lb } = await both()
    const page = () => la.getState().profiles.find((p) => p.id === la.getState().active)!.pages[0]!
    const [one, two] = page().items
    la.getState().stack(one!.id, two!.id)
    await calm(a, b)
    const it2 = page().items.find((x) => x.widgets.length > 1)!
    const w = it2.widgets[0]!.id
    la.getState().removeWidget(it2.id, w)
    lb.getState().removeWidget(it2.id, w)
    await calm(a, b)
    expect(page().items.find((x) => x.id === it2.id)!.widgets).toHaveLength(it2.widgets.length - 1)
  })
  it('a button goes next to the one it was dropped on, whatever the other window did', async () => {
    const { a, b, da, db } = await both()
    da.setState({ pages: ['home'], boards: { home: { id: 'home', name: 'Home', slots: [] } }, trusted: {} })
    const board = da.getState().pages[0]!
    const mk = (id: string) => ({ kind: 'action' as const, id, action: { id, label: id, icon: 'zap', color: 0, steps: [] } as any })
    for (const id of ['a', 'b', 'c', 'd']) da.getState().putSlot(board, mk(id))
    await calm(a, b)
    db.getState().removeSlot(board, 'a')
    da.getState().moveSlot(board, 1, 2)
    await calm(a, b)
    expect(da.getState().boards[board]!.slots.map((s) => s.id)).toEqual(['c', 'b', 'd'])
  })
  it('pausing or stopping an old timer leaves the new one alone', async () => {
    const { a, b } = await both()
    a.data.getState().startTimer(25)
    await calm(a, b)
    b.data.getState().startTimer(5, 'work', 'new')
    a.data.getState().stopTimer()
    await calm(a, b)
    // Whichever was saved first, the only timer that may be gone is the old one.
    expect(a.data.getState().timer?.label).toBe('new')
  })
})

describe('two windows', () => {
  it('neither loses what the other saved', async () => {
    const a = await openWindow()
    const b = await openWindow()
    // All in one go, so neither has heard of the other's change when it makes its own.
    a.data.getState().addTask('from a')
    b.data.getState().addTask('from b')
    a.data.getState().addTask('from a again')
    await calm(a, b)
    expect(titles(a)).toEqual(['from a', 'from a again', 'from b'])
    expect(titles(b)).toEqual(titles(a))
    expect(titles(await openWindow())).toEqual(titles(a))
  })
  it('changes to the same thing both stay, whichever is saved first', async () => {
    const a = await openWindow()
    a.data.getState().addNote('one')
    a.data.getState().addDeadline({ title: 'Essay', at: 1e12 })
    await calm(a)
    const b = await openWindow()
    const d = a.data.getState()
    a.data.getState().editNote(d.notes[0]!.id, { tint: 4 })
    b.data.getState().editNote(d.notes[0]!.id, { text: 'one, longer' })
    b.data.getState().editDeadline(d.deadlines[0]!.id, { at: 2e12 })
    a.data.getState().addDeadline({ title: 'Lab', at: 1.5e12 })
    await calm(a, b)
    for (const w of [a, b]) {
      expect(w.data.getState().notes).toMatchObject([{ text: 'one, longer', tint: 4 }])
      expect(w.data.getState().deadlines.map((x) => x.title)).toEqual(['Lab', 'Essay'])
    }
  })
  it('keep the ids they showed first, so an edit made straight away still finds its item', async () => {
    const a = await openWindow()
    const b = await openWindow()
    b.data.getState().addTask('from b')
    a.data.getState().addTask('from a')
    const id = a.data.getState().tasks[0]!.id
    a.data.getState().toggleTask(id)
    await calm(a, b)
    expect(b.data.getState().tasks.find((t) => t.id === id)).toMatchObject({ title: 'from a', done: true })
  })
  it('setState also builds on what the other window saved', async () => {
    const a = await openWindow()
    const b = await openWindow()
    a.data.getState().addTask('from a')
    b.data.setState({ timer: null })
    await calm(a, b)
    expect(titles(b)).toEqual(['from a'])
  })
  it('a change made before anything was read lands on top of it', async () => {
    const a = await openWindow()
    a.data.getState().addTask('old')
    await calm(a)
    vi.resetModules()
    const late = (await import('../src/store/data')).useData
    late.getState().addTask('early bird')
    const persist = await import('../src/store/persist')
    await persist.ready(); await persist.settled()
    expect(late.getState().tasks.map((t) => t.title)).toEqual(['early bird', 'old'])
  })
  it('says so when there is no room to save, keeps the change, and saves it once there is', async () => {
    const a = await openWindow()
    const told = vi.fn()
    a.persist.onSaveFailed(told)
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    a.data.getState().addTask('kept in memory')
    await a.persist.settled()
    expect(told.mock.calls[0]![0].name).toBe('QuotaExceededError')
    expect(titles(a)).toEqual(['kept in memory'])
    expect(titles(await openWindow())).toEqual([])
    full.mockRestore()
    a.data.getState().addTask('next')
    await calm(a)
    expect(titles(await openWindow())).toEqual(['kept in memory', 'next'])
  })
  it('a window that has not heard about a new timer does not end it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 29, 12) })
    const lead = await openWindow()
    lead.data.getState().startTimer(5, 'work', 'old')
    await calm(lead)
    // Cut off from the news, as a window is for the moment before the message reaches it.
    const deaf = await openWindow()
    vi.setSystemTime(Date.now() + 6 * 60e3)
    const quiet = vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(() => {})
    deaf.data.getState().startTimer(25, 'work', 'new')
    await deaf.persist.settled()
    expect(lead.data.getState().timer!.label).toBe('old')
    await lead.engine.checkTimer(Date.now())
    await lead.persist.settled()
    for (const w of [lead, await openWindow()]) {
      expect(w.data.getState().timer).toMatchObject({ label: 'new', total: 25 * 60e3 })
      expect(w.data.getState().focusLog).toEqual([])
      expect(w.notifs.getState().list).toEqual([])
    }
    quiet.mockRestore()
  })
  it('ending a timer, logging it and announcing it happen together or not at all', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 29, 12) })
    const w = await openWindow()
    w.data.getState().startTimer(5, 'work', 'essay')
    await calm(w)
    vi.setSystemTime(Date.now() + 6 * 60e3)
    let n = 0
    const put = IDBObjectStore.prototype.put
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...x: Parameters<typeof put>) { if (++n === 2) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, x) })
    await expect(w.engine.checkTimer(Date.now())).rejects.toThrow()
    full.mockRestore()
    for (const x of [w, await openWindow()]) expect([x.data.getState().timer?.label, x.data.getState().focusLog.length, x.notifs.getState().list.length]).toEqual(['essay', 0, 0])
    await w.engine.checkTimer(Date.now())
    const again = await openWindow()
    expect([again.data.getState().timer, again.data.getState().focusLog.length, again.notifs.getState().list.map((x) => x.title)]).toEqual([null, 1, ['Focus block done']])
  })
})

describe('one-time alerts', () => {
  it('never come back after they were dismissed and history was cleared', async () => {
    const { notifs } = await openWindow()
    const n = { title: 'Due', source: 'Deadlines', kind: 'deadline', priority: 'high', dedupeKey: 'dl:1' } as const
    const s = () => notifs.getState()
    const first = s().push(n)!
    s().dismiss([first.id]); s().clearHistory()
    expect(s().list).toEqual([])
    expect(s().push(n)).toBeNull()
  })
  it('still hold after hundreds of newer ones', async () => {
    const { notifs } = await openWindow()
    const push = (k: string) => notifs.getState().push({ title: k, source: 's', kind: 'info', priority: 'normal', dedupeKey: k })
    push('first')
    for (let i = 0; i < 420; i++) push(`k${i}`)
    expect(notifs.getState().list).toHaveLength(400)
    expect(push('first')).toBeNull()
  })
  it('a budget alert goes out once however much mail comes in after it', async () => {
    const { notifs } = await openWindow()
    const push = (k: string) => notifs.getState().push({ title: k, source: 's', kind: 'money', priority: 'normal', dedupeKey: k })
    push('budget:month:2026-12-01:100:80')
    const now = Date.now()
    notifs.setState((s) => ({ sent: { ...Object.fromEntries(Array.from({ length: 6000 }, (_, i) => [`mail:m${i}`, now])), ...s.sent } }))
    push('mail:new')
    expect(Object.keys(notifs.getState().sent).length).toBeLessThan(3100)
    expect(push('budget:month:2026-12-01:100:80')).toBeNull()
  })
  it('one put off until later is still there after hundreds of newer ones', async () => {
    const { notifs } = await openWindow()
    const push = (k: string) => notifs.getState().push({ title: k, source: 's', kind: 'info', priority: 'normal' })!
    const kept = push('call back')
    notifs.getState().snooze(kept.id, Date.now() + 1000)
    for (let i = 0; i < 420; i++) push(`k${i}`)
    notifs.getState().wake(Date.now() + 2000)
    expect(notifs.getState().list.filter((n) => n.title === 'call back' && !n.snoozedUntil)).toHaveLength(1)
  })
  it('a script can use its own key again once the last one was dismissed', async () => {
    const { notifs } = await openWindow()
    const push = () => notifs.getState().push({ title: 'Build', source: 'ci', kind: 'info', priority: 'normal', dedupeKey: 'hook:ci:build' })
    const first = push()!
    expect(push()).toBeNull()
    notifs.getState().dismiss([first.id])
    expect(push()).not.toBeNull()
  })
})

describe('new things from an account', () => {
  const item = (i: number) => ({ id: `n${i}`, title: `Item ${i}` })
  const send = (w: Win, items: { id: string; title: string }[]) => w.engine.deliver('t', items,
    (x) => ({ title: x.title, source: 's', kind: 'code', priority: 'normal', dedupeKey: `gh:${x.id}` }), (more) => ({ title: `${more.length} more`, source: 's', kind: 'code', priority: 'normal' }))
  const got = (w: Win) => w.notifs.getState().list.map((n) => n.title)
  it('takes stock first, then signals only what is new', async () => {
    const w = await openWindow()
    await send(w, [item(1), item(2)])
    expect(got(w)).toEqual([])
    await send(w, [item(3), item(2), item(1)])
    expect(got(w)).toEqual(['Item 3'])
  })
  it('sums up a burst without losing any of it', async () => {
    const w = await openWindow()
    await send(w, [])
    await send(w, Array.from({ length: 12 }, (_, i) => item(i)))
    expect(got(w)).toEqual(['8 more', 'Item 3', 'Item 2', 'Item 1', 'Item 0'])
  })
  it('tries again when it could not be saved, even after a restart', async () => {
    const w = await openWindow()
    await send(w, [])
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    await expect(send(w, [item(1)])).rejects.toThrow()
    full.mockRestore()
    expect(got(w)).toEqual([])
    const later = await openWindow()
    await send(later, [item(1)])
    expect(got(later)).toEqual(['Item 1'])
  })
})

describe('how long is left', () => {
  it('says the real time, not the size of the step', async () => {
    const { engine } = await openWindow()
    const now = new Date(2026, 11, 29, 20, 0).getTime()
    const at = (min: number) => engine.dueWords(now + min * 60e3, now)
    expect([at(0), at(1), at(2), at(60), at(300)]).toEqual(['is due now', 'is in 1 minute', 'is in 2 minutes', 'is in 60 minutes', 'is in 5 hours'])
    expect(at(20 * 60)).toBe('is tomorrow')
  })
})

describe('feeds', () => {
  const later = <T,>() => { let ok!: (v: T) => void; const p = new Promise<T>((r) => { ok = r }); return { p, ok } }
  it('an answer that arrives after disconnecting is thrown away', async () => {
    const w = await openWindow()
    w.settings().set({ githubUser: 'octo' })
    const slow = later<any>()
    vi.spyOn(w.platform, 'github').mockReturnValueOnce(slow.p)
    const first = w.feeds.refresh('github', true)
    w.settings().set({ githubUser: '' })
    await w.feeds.reload('github')
    slow.ok({ ok: true, data: { login: 'octo' } })
    await first
    expect(w.live.useLive.getState().github.data).toBeNull()
  })
  it('disconnecting in one window clears it in the others too, late answers included', async () => {
    const a = await openWindow()
    a.settings().set({ githubUser: 'octo' })
    await calm(a)
    const b = await openWindow()
    const slow = later<any>()
    vi.spyOn(a.platform, 'github').mockReturnValueOnce(slow.p)
    const first = a.feeds.refresh('github', true)
    b.settings().set({ githubUser: '' })
    await b.feeds.reload('github')
    await calm(a, b)
    slow.ok({ ok: true, data: { login: 'octo' } })
    await first
    expect(a.live.useLive.getState().github.data).toBeNull()
  })
  const song = (playing: boolean) => ({ ok: true as const, data: { title: 'One', artist: 'Band', app: 'Player', playing } })
  /** A window that can see the player, as in the desktop app. */
  const withPlayer = async () => {
    const w = await openWindow()
    w.platform.caps.nowPlaying = true
    const media = () => w.live.useLive.getState().media
    return { w, media, read: vi.spyOn(w.platform.media, 'read'), send: vi.spyOn(w.platform.media, 'send') }
  }
  it('an answer from before "pause" that arrives late does not bring the pause button back', async () => {
    const { w, media, read, send } = await withPlayer()
    const slow = later<any>()
    read.mockResolvedValueOnce(song(true)).mockReturnValueOnce(slow.p).mockResolvedValue(song(false))
    await w.feeds.refresh('media', true)
    const old = w.feeds.refresh('media', true)
    send.mockResolvedValue(undefined)
    await w.player.controlsFor().press('toggle')
    expect(media().data?.playing).toBe(false)
    slow.ok(song(true))
    await old
    expect(media().data?.playing).toBe(false)
  })
  it('a change made in the player itself shows at the next look, and no look is skipped', async () => {
    const { w, media, read } = await withPlayer()
    vi.useFakeTimers()
    read.mockImplementation(async () => { await new Promise((r) => setTimeout(r, 80)); return song(read.mock.calls.length < 2) })
    const first = w.feeds.refresh('media')
    await vi.advanceTimersByTimeAsync(100); await first
    expect(media().data?.playing).toBe(true)
    await vi.advanceTimersByTimeAsync(2900)
    void w.feeds.refresh('media')
    await vi.advanceTimersByTimeAsync(100)
    expect(read).toHaveBeenCalledTimes(2)
    expect(media().data?.playing).toBe(false)
  })
  it('a feed this version cannot load comes to rest instead of loading forever', async () => {
    const w = await openWindow()
    await w.feeds.refresh('mail')
    expect(w.live.useLive.getState().mail).toMatchObject({ busy: false, error: '' })
    expect(w.live.useLive.getState().mail.at).toBeGreaterThan(0)
  })
  it('a failed refresh keeps the last copy and the time it was good', async () => {
    const w = await openWindow()
    w.settings().set({ githubUser: 'octo' })
    const gh = vi.spyOn(w.platform, 'github')
    gh.mockResolvedValueOnce({ ok: true, data: { login: 'octo' } as any })
    await w.feeds.refresh('github', true)
    const good = w.live.useLive.getState().github.okAt
    gh.mockResolvedValueOnce({ ok: false, error: 'GitHub answered 500.' })
    await w.feeds.refresh('github', true)
    const f = w.live.useLive.getState().github
    expect([f.data?.login, f.error, f.okAt]).toEqual(['octo', 'GitHub answered 500.', good])
  })
})

describe('demo mode', () => {
  it('touches no site, no key and no real data', async () => {
    const real0 = await openWindow()
    real0.data.getState().addTask('Real task')
    await calm(real0)
    localStorage.setItem('pharos:secret:github', 'REAL-KEY')
    localStorage.setItem('pharos:demo', '1')
    const real = Object.fromEntries(Object.entries(localStorage))
    const went = vi.fn(async () => new Response('{}')); const opened = vi.fn()
    vi.stubGlobal('fetch', went); vi.stubGlobal('open', opened)
    const w = await openWindow()
    expect(titles(w)).toEqual([])
    w.data.getState().addTask('Pretend')
    w.platform.openUrl('https://github.com/')
    await w.platform.request({ type: 'request', method: 'POST', url: 'https://x.dev/', body: '' })
    expect((await w.platform.github('octo')).ok).toBe(false)
    expect((await w.platform.secrets.set('github', 'NEW')).ok).toBe(false)
    await w.platform.secrets.clear('github')
    expect((await w.platform.secrets.present()).github).toBe(false)
    expect(went).not.toHaveBeenCalled()
    expect(opened).not.toHaveBeenCalled()
    for (const [k, v] of Object.entries(real)) expect(localStorage.getItem(k), k).toBe(v)
    await calm(w)
    localStorage.removeItem('pharos:demo')
    expect(titles(await openWindow())).toEqual(['Real task'])
    localStorage.setItem('pharos:demo', '1')
    expect(Object.keys(localStorage).filter((k) => !(k in real)).every((k) => k.startsWith('pharos-demo:'))).toBe(true)
  })
})

describe('demo mode', () => {
  it('fills itself in, keeps to its own storage, and leaves nothing behind', async () => {
    vi.spyOn(location, 'reload').mockImplementation(() => {})
    const real = await openWindow()
    real.data.getState().addTask('really mine')
    await calm(real)
    localStorage.setItem('pharos:demo', '1')
    const demo = await openWindow()
    await (await import('../src/engine/demo')).seedDemo()
    demo.data.getState().addTask('only a demo')
    await calm(demo)
    expect(titles(demo)).toContain('only a demo')
    expect(titles(demo).length).toBeGreaterThan(1)
    expect(titles(demo)).not.toContain('really mine')
    const storage = await import('../src/platform/storage')
    await storage.setDemo(false)
    const after = await openWindow()
    expect(titles(after)).toEqual(['really mine'])
    localStorage.setItem('pharos:demo', '1')
    expect(titles(await openWindow())).not.toContain('only a demo')
  })
})
