// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { allActions } from '../src/core/actions'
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
  themes: await import('../src/theme/themes'),
  platform: await import('../src/platform'),
})
type App = Awaited<ReturnType<typeof load>>
let app: App
const button = (id: string, steps: Action['steps'], x: Partial<Action> = {}): Action => ({ id, label: id, icon: 'zap', color: '#ffffff', steps, ...x })
const site = (id: string, x: Partial<Action> = {}) => button(id, [{ type: 'url', url: 'https://example.com/' }], x)
const put = (a: Action) => app.deck.useDeck.getState().putSlot('home', { kind: 'action', id: a.id, action: a })
const everything = () => JSON.stringify([app.settings.settings(), app.layout.useLayout.getState(), app.data.useData.getState(), app.deck.useDeck.getState()])
const answer = (yes: boolean) => vi.waitFor(() => { const a = app.ui.useUi.getState().ask; if (!a) throw new Error('no question yet'); a.done(yes) })

beforeEach(async () => {
  vi.resetModules()
  localStorage.clear()
  sessionStorage.clear()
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
    const mine = site('d-github')
    await app.run.approveAction(mine)
    put(mine)
    expect(app.io.applyImport(file()).replaces).toContain('deck')
    // The trusted button is gone, and the one from the file has a name of its own and no approval.
    expect(await app.run.runAction('d-github')).toBe(false)
    const [theirs] = allActions(app.deck.useDeck.getState())
    expect(theirs!.id).not.toBe('d-github')
    expect(await app.run.runAction(theirs!.id)).toBe(false)
    expect(app.ui.useUi.getState().sheet).toBe('review')
    expect(opened).not.toHaveBeenCalled()
  })
  it('cannot carry its own approvals', async () => {
    const mine = site('d-github')
    await app.run.approveAction(mine)
    put(mine)
    app.io.applyImport(file({ trusted: { 'd-github': app.deck.useDeck.getState().trusted['d-github'] }, deck: { ...file().deck, trusted: { 'd-github': 'x' } } }))
    expect(app.deck.useDeck.getState().trusted).toEqual({})
  })
  it('refuses other files and survives nonsense', () => {
    expect(() => app.io.applyImport({})).toThrow()
    expect(() => app.io.applyImport(null)).toThrow()
    for (const junk of [{ settings: 5 }, { themes: 'x' }, { layouts: { profiles: [null, 3] } }, { deck: { pages: [1], boards: { a: null } } }, { content: { tasks: [null, { id: 1 }] } }, { prices: [{ id: 'x' }] }]) {
      const before = everything()
      // Nothing usable inside: it says so in words a person can read, and changes nothing.
      expect(() => app.io.applyImport({ app: 'pharos', ...junk }), JSON.stringify(junk)).toThrow('There is nothing in that file Pharos can use.')
      expect(everything()).toBe(before)
    }
    // The same nonsense next to something good does not stop the good part.
    app.io.applyImport({ app: 'pharos', settings: { clock24: true, quiet: 5 }, themes: 'x', layouts: { profiles: [null, 3] }, deck: { pages: [1] }, content: { tasks: [null, { id: 1 }, { title: 'Real' }] } })
    expect(app.settings.settings().clock24).toBe(true)
    expect(app.data.useData.getState().tasks.map((t) => t.title)).toEqual(['Real'])
    expect(app.layout.activePage(app.layout.useLayout.getState()).items.length).toBeGreaterThan(0)
  })
  it('never turns off safety settings with the wrong kind of value', () => {
    const before = app.settings.settings().quiet
    app.io.applyImport({ app: 'pharos', settings: { clock24: true, quiet: 'off', budget: null, dnd: true, mode: 'tray', welcomed: false } })
    expect(app.settings.settings().clock24).toBe(true)
    expect(app.settings.settings().quiet).toEqual(before)
    expect(app.settings.settings().dnd).toBe(false)
    expect(app.settings.settings().mode).toBe('dashboard')
  })
  it('only takes settings that make sense, and says how many it left', () => {
    const p = app.io.planImport({ app: 'pharos', settings: { deckColumns: 5, eventLead: 9999, theme: 'no-such-theme', background: 'image', gradient: { from: 'red', to: '#000000', angle: 1 }, focus: { work: 0, short: 5, long: 15 } } })
    expect(p.settings).toEqual({ deckColumns: 5 })
    expect(p.left).toEqual(['5 settings'])
  })
  it('changes nothing until it is told to, and nothing at all when a part fails', () => {
    const p = app.io.planImport(file({ settings: { clock24: true }, content: { tasks: [{ title: 'New' }] } }))
    const before = everything()
    app.io.planImport(file({ settings: { clock24: true } }))
    expect(everything()).toBe(before)
    const real = app.deck.useDeck.getState().importDeck
    app.deck.useDeck.setState({ importDeck: () => { throw new Error('broken') } })
    expect(() => app.io.commitImport(p)).toThrow('Nothing was changed')
    app.deck.useDeck.setState({ importDeck: real })
    expect(everything()).toBe(before)
  })
  it('leaves lists alone that the file does not have', () => {
    app.data.useData.getState().addNote('My own note')
    const p = app.io.applyImport({ app: 'pharos', content: { tasks: [{ title: 'New' }], notes: [], reminders: 'x' } })
    expect(p.replaces).toEqual(['tasks'])
    expect(app.data.useData.getState().notes.map((n) => n.text)).toEqual(['My own note'])
  })
  it('refuses a file from a newer version', () => {
    expect(() => app.io.planImport(file({ version: 2 }))).toThrow(/newer version/)
  })
  it('a theme cannot take the place of a built-in one', () => {
    const [builtIn] = app.themes.THEMES
    const p = app.io.planImport({ app: 'pharos', settings: { clock24: true }, themes: [{ ...builtIn, name: 'Fake' }, { ...builtIn, id: 'my-own', name: 'Mine' }] })
    expect(p.settings.customThemes!.map((t) => t.name)).toEqual(['Mine'])
    expect(p.left).toEqual(['1 theme'])
  })
  it('gives entries that share an id ids of their own', () => {
    const p = app.io.planImport({ app: 'pharos', content: { tasks: [{ id: 'a', title: '1' }, { id: 'a', title: '2' }, { title: '' }], notes: [{ id: 'a', text: 'n' }] } })
    expect(new Set([...p.content!.tasks!, ...p.content!.notes!].map((x) => x.id)).size).toBe(3)
    expect(p.left).toEqual(['1 task, note or other entry'])
  })
  it('reads back its own export', () => {
    app.deck.useDeck.getState().addStarters()
    app.data.useData.getState().addTask('Keep me')
    const { file: f, removed } = app.io.buildExport(true)
    expect(removed).toBe(0)
    const front = () => { const d = app.deck.useDeck.getState(); return d.boards[d.pages[0]!]!.slots.map((s) => (s.kind === 'action' ? s.action.label : s.label)) }
    const names = () => allActions(app.deck.useDeck.getState()).map((a) => a.label).sort()
    const before = [front(), names()]
    const p = app.io.applyImport(JSON.parse(JSON.stringify(f)))
    expect(p.left).toEqual([])
    expect([front(), names()]).toEqual(before)
    expect(app.deck.useDeck.getState().trusted).toEqual({})
    expect(app.data.useData.getState().tasks.map((t) => t.title)).toEqual(['Keep me'])
  })
})

describe('erasing everything', () => {
  it('leaves nothing of Pharos behind and does not touch anything else', async () => {
    localStorage.setItem('someone-else', 'x')
    sessionStorage.setItem('pharos:secret:github', 'S')
    app.data.useData.getState().addTask('Gone')
    app.settings.settings().set({ clock24: true })
    const again = vi.spyOn(location, 'reload').mockImplementation(() => {})
    await app.io.eraseAll()
    expect(again).toHaveBeenCalled()
    expect([...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => k.startsWith('pharos'))).toEqual([])
    expect(localStorage.getItem('someone-else')).toBe('x')
    // A window that still has the old copy in memory must not write it back.
    app.data.useData.getState().addTask('Later')
    expect(app.data.useData.getState().tasks.map((t) => t.title)).toEqual(['Later'])
    again.mockRestore()
  })
})

describe('links in a signal', () => {
  it('only web links are kept', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'pharos://x']) {
      expect(app.notifs.notify({ title: 'x', source: 's', url })!.url, url).toBeUndefined()
    }
    expect(app.notifs.notify({ title: 'x', source: 's', url: 'https://x.dev/' })!.url).toBe('https://x.dev/')
  })
})

describe('changing a button while it is in use', () => {
  it('stops a running button when it is deleted', async () => {
    const a = button('slow', [{ type: 'url', url: 'https://example.com/1' }, { type: 'wait', ms: 30 }, { type: 'url', url: 'https://example.com/2' }])
    app.platform.caps.commands = true
    await app.run.approveAction(a)
    put(a)
    const r = app.run.runAction('slow')
    await vi.waitFor(() => expect(opened).toHaveBeenCalledOnce())
    app.deck.useDeck.getState().removeSlot('home', 'slow')
    expect(await r).toBe(false)
    expect(opened).toHaveBeenCalledOnce()
    app.platform.caps.commands = false
  })
  it('deleting a folder takes every button in it and their approvals', async () => {
    const d = () => app.deck.useDeck.getState()
    d().addStarters()
    expect(d().trusted['d-t1']).toBeTruthy()
    d().removeSlot('home', 'f-looks')
    expect(d().boards.looks).toBeUndefined()
    expect(d().trusted['d-t1']).toBeUndefined()
    expect(d().trusted['d-focus']).toBeTruthy()
  })
  it('a new install has no buttons that nobody asked for', () => {
    expect(allActions(app.deck.useDeck.getState())).toEqual([])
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
