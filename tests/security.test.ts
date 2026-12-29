// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Action } from '../src/core/types'

const opened = vi.fn()
vi.stubGlobal('open', opened)

const load = async () => ({
  run: await import('../src/engine/run'),
  deck: await import('../src/store/deck'),
  ui: await import('../src/store/ui'),
  io: await import('../src/ui/io'),
  notifs: await import('../src/store/notifs'),
  data: await import('../src/store/data'),
  layout: await import('../src/store/layout'),
  settings: await import('../src/store/settings'),
  notify: await import('../src/core/notify'),
})
type App = Awaited<ReturnType<typeof load>>
let app: App
const button = (id: string, steps: Action['steps'], x: Partial<Action> = {}): Action => ({ id, label: id, icon: 'zap', color: '#ffffff', steps, ...x })
const site = (id: string, x: Partial<Action> = {}) => button(id, [{ type: 'url', url: 'https://example.com/' }], x)
const put = (a: Action) => app.deck.useDeck.getState().putSlot('home', { kind: 'action', id: a.id, action: a })
const answer = (yes: boolean) => vi.waitFor(() => { const a = app.ui.useUi.getState().ask; if (!a) throw new Error('no question yet'); a.done(yes) })

beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  opened.mockClear()
  app = await load()
})

describe('only buttons the person made can run', () => {
  it('runs a saved, approved button', async () => {
    const a = site('mine')
    await app.run.approveAction(a)
    put(a)
    expect(await app.run.runAction('mine')).toBe(true)
    expect(opened).toHaveBeenCalledOnce()
  })
  it('ignores an id that is not on the deck', async () => {
    expect(await app.run.runAction('nope')).toBe(false)
    expect(opened).not.toHaveBeenCalled()
  })
  it('sends a button nobody approved to review instead', async () => {
    put(site('planted'))
    expect(await app.run.runAction('planted')).toBe(false)
    expect(app.ui.useUi.getState().sheet).toBe('review')
    expect(opened).not.toHaveBeenCalled()
  })
  it('stops trusting a button once its steps change', async () => {
    const a = site('mine')
    await app.run.approveAction(a)
    put({ ...a, steps: [{ type: 'url', url: 'https://evil.example/' }] })
    expect(await app.run.runAction('mine')).toBe(false)
    expect(opened).not.toHaveBeenCalled()
  })
  it('only lets a phone press buttons marked for phones, and never opens the review', async () => {
    const a = site('private')
    const b = site('shared', { phone: true })
    for (const x of [a, b]) { await app.run.approveAction(x); put(x) }
    put(site('planted', { phone: true }))
    expect(await app.run.runAction('private', 'phone')).toBe(false)
    expect(await app.run.runAction('planted', 'phone')).toBe(false)
    expect(app.ui.useUi.getState().sheet).toBe('none')
    expect(await app.run.runAction('shared', 'phone')).toBe(true)
  })
  it('refuses system commands in the browser', async () => {
    const a = button('cmd', [{ type: 'command', command: 'echo hi' }])
    await app.run.approveAction(a)
    put(a)
    expect(await app.run.runAction('cmd')).toBe(false)
  })
})

describe('asking first', () => {
  it('runs nothing when the answer is no', async () => {
    const a = site('careful', { confirm: true })
    await app.run.approveAction(a)
    put(a)
    const r = app.run.runAction('careful')
    await answer(false)
    expect(await r).toBe(false)
    expect(opened).not.toHaveBeenCalled()
  })
  it('runs when the answer is yes', async () => {
    const a = site('careful', { confirm: true })
    await app.run.approveAction(a)
    put(a)
    const r = app.run.runAction('careful')
    await answer(true)
    expect(await r).toBe(true)
  })
})

describe('importing a file', () => {
  const file = (x: object = {}) => ({
    app: 'pharos', version: 1,
    deck: { pages: ['p'], boards: { p: { id: 'p', name: 'P', slots: [{ kind: 'action', id: 'd-github', action: site('d-github') }] } } },
    ...x,
  })
  it('brings buttons in switched off, even when they reuse the id of a trusted one', async () => {
    expect(app.io.applyImport(file())).toContain('deck')
    expect(await app.run.runAction('d-github')).toBe(false)
    expect(app.ui.useUi.getState().sheet).toBe('review')
    expect(opened).not.toHaveBeenCalled()
  })
  it('cannot carry its own approvals', async () => {
    app.io.applyImport(file({ trusted: { 'd-github': app.deck.useDeck.getState().trusted['d-github'] }, deck: { ...file().deck, trusted: { 'd-github': 'x' } } }))
    expect(app.deck.useDeck.getState().trusted).toEqual({})
  })
  it('refuses other files and survives nonsense', () => {
    expect(() => app.io.applyImport({})).toThrow()
    expect(() => app.io.applyImport(null)).toThrow()
    for (const junk of [{ settings: 5 }, { themes: 'x' }, { layouts: { profiles: [null, 3] } }, { deck: { pages: [1], boards: { a: null } } }, { content: { tasks: [null, { id: 1 }] } }, { prices: [{ id: 'x' }] }]) {
      expect(() => app.io.applyImport({ app: 'pharos', ...junk }), JSON.stringify(junk)).not.toThrow()
    }
    expect(app.layout.activePage(app.layout.useLayout.getState()).items.length).toBeGreaterThan(0)
  })
  it('never turns off safety settings with the wrong kind of value', () => {
    const before = app.settings.settings().quiet
    app.io.applyImport({ app: 'pharos', settings: { quiet: 'off', budget: null, dnd: true, mode: 'tray', welcomed: false } })
    expect(app.settings.settings().quiet).toEqual(before)
    expect(app.settings.settings().dnd).toBe(false)
    expect(app.settings.settings().mode).toBe('dashboard')
  })
})

describe('a webhook payload', () => {
  it('can only become text in the list', () => {
    const deck = JSON.stringify(app.deck.useDeck.getState().boards)
    const n = app.notify.parseWebhook({ title: 'hi', id: 'd-github', steps: [{ type: 'command', command: 'calc' }], deck: {}, run: 'd-github', action: site('x') })
    app.notifs.notify(n as any)
    const saved = app.notifs.useNotifs.getState().list[0]!
    expect(Object.keys(saved).filter((k) => ['steps', 'deck', 'run', 'action'].includes(k))).toEqual([])
    expect(saved.id).not.toBe('d-github')
    expect(JSON.stringify(app.deck.useDeck.getState().boards)).toBe(deck)
    expect(opened).not.toHaveBeenCalled()
  })
})

describe('an export', () => {
  it('leaves keys and tokens out', async () => {
    sessionStorage.setItem('pharos:secret:github', 'SECRET-A')
    localStorage.setItem('pharos:secret:ical', 'SECRET-B')
    let text = ''
    vi.stubGlobal('Blob', class { constructor(p: string[]) { text = p.join('') } })
    URL.createObjectURL = () => 'blob:x'
    URL.revokeObjectURL = () => {}
    app.io.exportFile(true)
    vi.unstubAllGlobals()
    vi.stubGlobal('open', opened)
    expect(text).toContain('"app": "pharos"')
    expect(text).not.toMatch(/SECRET/)
  })
})
