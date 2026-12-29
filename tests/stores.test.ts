// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** One window or tab: its own copy of every module, sharing storage with the others. */
const openWindow = async () => {
  vi.resetModules()
  return {
    data: (await import('../src/store/data')).useData,
    notifs: (await import('../src/store/notifs')).useNotifs,
    settings: (await import('../src/store/settings')).settings,
    persist: await import('../src/store/persist'),
    live: await import('../src/store/live'),
    feeds: await import('../src/engine/feeds'),
    engine: await import('../src/engine/index'),
    platform: (await import('../src/platform')).platform,
    ui: await import('../src/store/ui'),
  }
}
const titles = (w: Awaited<ReturnType<typeof openWindow>>) => w.data.getState().tasks.map((t) => t.title).sort()

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('two windows', () => {
  it('neither loses what the other saved', async () => {
    const a = await openWindow()
    const b = await openWindow()
    a.data.getState().addTask('from a')
    b.data.getState().addTask('from b')
    a.data.getState().addTask('from a again')
    expect(titles(a)).toEqual(['from a', 'from a again', 'from b'])
    expect(titles(await openWindow())).toEqual(titles(a))
  })
  it('setState also picks up the other window first', async () => {
    const a = await openWindow()
    const b = await openWindow()
    a.data.getState().addTask('from a')
    b.data.setState({ timer: null })
    expect(titles(b)).toEqual(['from a'])
  })
  it('hears about storage being cleared and starts over', async () => {
    const a = await openWindow()
    a.data.getState().addTask('old')
    localStorage.clear()
    window.dispatchEvent(new StorageEvent('storage', { key: null }))
    expect(titles(a)).toEqual([])
    expect(localStorage.getItem('pharos:data')).toBeNull()
  })
  it('says so when there is no room to save', async () => {
    const a = await openWindow()
    const told = vi.fn()
    a.persist.onSaveFailed(told)
    const room = localStorage
    vi.stubGlobal('localStorage', { getItem: (k: string) => room.getItem(k), setItem: () => { throw new DOMException('full', 'QuotaExceededError') }, removeItem: () => {} })
    a.data.getState().addTask('kept in memory')
    expect(told).toHaveBeenCalled()
    expect(titles(a)).toEqual(['kept in memory'])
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
  const item = (i: number) => ({ id: `n${i}`, title: `Item ${i}`, url: 'https://x.dev/' })
  it('takes stock first, then signals only what is new', async () => {
    const { engine } = await openWindow()
    const send = vi.fn(); const rest = vi.fn()
    engine.deliver('t', [item(1), item(2)], send, rest)
    expect(send).not.toHaveBeenCalled()
    engine.deliver('t', [item(3), item(2), item(1)], send, rest)
    expect(send.mock.calls.map(([x]) => x.id)).toEqual(['n3'])
  })
  it('sums up a burst without losing any of it', async () => {
    const { engine } = await openWindow()
    const send = vi.fn(); const rest = vi.fn()
    engine.deliver('t', [], send, rest)
    engine.deliver('t', Array.from({ length: 12 }, (_, i) => item(i)), send, rest)
    expect(send).toHaveBeenCalledTimes(4)
    expect(rest.mock.calls[0]![0]).toHaveLength(8)
  })
  it('tries again when handing one over failed', async () => {
    const { engine } = await openWindow()
    engine.deliver('t', [], vi.fn(), vi.fn())
    expect(() => engine.deliver('t', [item(1)], () => { throw new Error('x') }, vi.fn())).toThrow()
    const send = vi.fn()
    engine.deliver('t', [item(1)], send, vi.fn())
    expect(send).toHaveBeenCalledOnce()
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
    localStorage.setItem('pharos:data', JSON.stringify({ state: { tasks: [{ id: 'r', title: 'Real task', done: false, createdAt: 1 }] }, version: 1 }))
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
    expect(Object.keys(localStorage).filter((k) => !(k in real)).every((k) => k.startsWith('pharos-demo:'))).toBe(true)
  })
})
