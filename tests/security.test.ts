// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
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
  persist: await import('../src/store/persist'),
  engine: await import('../src/engine/index'),
  secrets: await import('../src/core/secrets'),
  actions: await import('../src/core/actions'),
})
type App = Awaited<ReturnType<typeof load>>
let app: App
let first: ReturnType<App['deck']['useDeck']['getState']>
const button = (id: string, steps: Action['steps'], x: Partial<Action> = {}): Action => ({ id, label: id, icon: 'zap', color: '#ffffff', steps, ...x })
const site = (id: string, x: Partial<Action> = {}) => button(id, [{ type: 'url', url: 'https://example.com/' }], x)
const put = (a: Action) => app.deck.useDeck.getState().putSlot('home', { kind: 'action', id: a.id, action: a })
const everything = () => JSON.stringify([app.settings.settings(), app.layout.useLayout.getState(), app.data.useData.getState(), app.deck.useDeck.getState()])
const answer = (yes: boolean) => vi.waitFor(() => { const a = app.ui.useUi.getState().ask; if (!a) throw new Error('no question yet'); a.done(yes) })

async function freshApp() {
  vi.resetModules()
  localStorage.clear()
  sessionStorage.clear()
  opened.mockClear()
  globalThis.indexedDB = new IDBFactory()
  return load()
}

// Let Vitest transform the cold module graph during collection. Each test still
// gets its own modules and database, with hydration inside the timed hook.
let initial: App | undefined = await freshApp()
beforeEach(async () => {
  app = initial ?? await freshApp()
  initial = undefined
  await app.persist.ready()
  first = app.deck.useDeck.getState()
  // The checks below put their own buttons on an empty deck.
  app.deck.useDeck.setState({ pages: ['home'], boards: { home: { id: 'home', name: 'Home', slots: [] } }, trusted: {} })
  await app.persist.settled()
})

describe('only buttons the person made can run', () => {
  it('restores desktop approvals only when the registry still agrees', async () => {
    const backup = await import('../src/store/backup')
    const { caps, platform } = app.platform
    caps.commands = true
    const buttons = ['gone', 'changed', 'kept'].map((id) => button(id, [{ type: 'command', command: 'echo hi' }]))
    for (const a of [...buttons, site('page')]) { put(a); app.deck.useDeck.getState().trust(a) }
    const old = (await backup.backupNow('hand'))!
    app.deck.useDeck.getState().removeSlot('home', 'gone')
    const approvals = vi.spyOn(platform.deck, 'approvals').mockResolvedValue({ changed: 'different', kept: app.actions.fingerprint(buttons[2]!) })
    await backup.restore(old.id)
    expect(allActions(app.deck.useDeck.getState()).filter(app.deck.isTrusted).map((a) => a.id)).toEqual(['kept', 'page'])
    expect((await app.persist.readSaved()).deck!.state).toEqual(expect.objectContaining({ trusted: app.deck.useDeck.getState().trusted }))
    approvals.mockRejectedValue(new Error('Unavailable'))
    await backup.restore(old.id)
    expect(allActions(app.deck.useDeck.getState()).filter(app.deck.isTrusted).map((a) => a.id)).toEqual(['page'])
    caps.commands = false
  })
  it('clears saved headers when a restore removes the last button using them', async () => {
    const backup = await import('../src/store/backup')
    app.data.useData.getState().addTask('before')
    const old = (await backup.backupNow('hand'))!
    put(button('later', [{ type: 'request', method: 'GET', url: 'https://example.com/', headers: 'Authorization: {{saved:later}}' }]))
    await app.persist.settled()
    const clear = vi.spyOn(app.platform.platform.secrets, 'clear')
    const write = IDBObjectStore.prototype.put
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...x: Parameters<typeof write>) {
      if (this.name === 'stores' && x[1] === 'deck') throw new Error('Write failed')
      return write.apply(this, x)
    })
    await expect(backup.restore(old.id)).rejects.toThrow('Write failed')
    full.mockRestore()
    expect(clear).not.toHaveBeenCalled()
    await backup.restore(old.id)
    expect(clear).toHaveBeenCalledExactlyOnceWith('deck.later')
  })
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
  it('asks for both halves of a switch when one of them must', async () => {
    const a = button('half', [{ type: 'url', url: 'https://example.com/' }], { shows: { of: 'last' }, confirm: false, off: [{ type: 'request', method: 'DELETE', url: 'https://example.com/' }] })
    await app.run.approveAction(a)
    put(a)
    const r = app.run.runAction('half')
    await answer(false)
    expect(await r).toBe(false)
    expect(opened).not.toHaveBeenCalled()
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
  it('points imported rules and their notifications at the new button', async () => {
    const rules = [{ name: 'Open', on: true, when: { type: 'open' }, then: [
      { type: 'button', id: 'd-github' }, { type: 'notify', title: 'Ready', button: 'd-github' },
    ] }]
    const { rules: [rule] } = await app.io.applyImport(file({ rules }))
    const [a] = allActions(app.deck.useDeck.getState())
    expect(a!.id).not.toBe('d-github')
    expect(rule).toMatchObject({ on: false, then: [{ type: 'button', id: a!.id }, { type: 'notify', button: a!.id }] })
    expect(app.deck.isTrusted(a!)).toBe(false)
    const { deck } = file()
    deck.boards.p.slots.push(...deck.boards.p.slots)
    const ambiguous = app.io.planImport({ app: 'pharos', deck, rules })
    expect(ambiguous.rules[0]?.on).toBe(false)
    expect(ambiguous.rules[0]?.then[0]).toEqual({ type: 'button', id: 'd-github' })
  })
  it('counts a completion once when a partial import brings cleared items back', async () => {
    const { doneTasks, doneDeadlines } = await import('../src/core/numbers')
    const data = app.data.useData
    const d = data.getState()
    d.toggleTask(d.addTask('Read'))
    const id = d.addDeadline({ title: 'Essay', at: Date.now() })
    d.toggleDeadline(id)
    const { tasks, deadlines } = data.getState()
    d.clearDone()
    d.removeDeadline(id)
    d.toggleTask(d.addTask('Other'))
    d.clearDone()
    const { doneLog } = data.getState()
    const older = { ...data.getState(), tasks, deadlines }
    expect(doneTasks(older)).toHaveLength(2)
    expect(doneDeadlines(older)).toHaveLength(1)
    await app.io.applyImport({ app: 'pharos', content: { tasks, deadlines } })
    expect(data.getState().doneLog.map((x) => x.title)).toEqual(['Other'])
    expect(doneTasks(data.getState())).toHaveLength(2)
    expect(doneDeadlines(data.getState())).toHaveLength(1)
    await app.io.applyImport({ app: 'pharos', content: { doneLog } })
    expect(data.getState().doneLog.map((x) => x.title)).toEqual(['Other'])
    await app.io.applyImport({ app: 'pharos', content: { tasks, deadlines, doneLog } })
    expect(data.getState().doneLog.map((x) => x.title)).toEqual(['Other'])
  })
  it('brings buttons in switched off, even when they reuse the id of a trusted one', async () => {
    const mine = site('d-github')
    await app.run.approveAction(mine)
    put(mine)
    expect((await app.io.applyImport(file())).replaces).toContain('deck')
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
    await app.io.applyImport(file({ trusted: { 'd-github': app.deck.useDeck.getState().trusted['d-github'] }, deck: { ...file().deck, trusted: { 'd-github': 'x' } } }))
    expect(app.deck.useDeck.getState().trusted).toEqual({})
  })
  it('refuses other files and survives nonsense', async () => {
    await expect(app.io.applyImport({})).rejects.toThrow()
    await expect(app.io.applyImport(null)).rejects.toThrow()
    for (const junk of [{ settings: 5 }, { themes: 'x' }, { layouts: { profiles: [null, 3] } }, { deck: { pages: [1], boards: { a: null } } }, { content: { tasks: [null, { id: 1 }] } }, { prices: [{ id: 'x' }] }]) {
      const before = everything()
      // Nothing usable inside: it says so in words a person can read, and changes nothing.
      await expect(app.io.applyImport({ app: 'pharos', ...junk }), JSON.stringify(junk)).rejects.toThrow('There is nothing in that file Pharos can use.')
      expect(everything()).toBe(before)
    }
    // The same nonsense next to something good does not stop the good part.
    await app.io.applyImport({ app: 'pharos', settings: { clock24: true, quiet: 5 }, themes: 'x', layouts: { profiles: [null, 3] }, deck: { pages: [1] }, content: { tasks: [null, { id: 1 }, { title: 'Real' }] } })
    expect(app.settings.settings().clock24).toBe(true)
    expect(app.data.useData.getState().tasks.map((t) => t.title)).toEqual(['Real'])
    expect(app.layout.activePage(app.layout.useLayout.getState()).items.length).toBeGreaterThan(0)
  })
  it('never turns off safety settings with the wrong kind of value', async () => {
    const before = app.settings.settings().quiet
    await app.io.applyImport({ app: 'pharos', settings: { clock24: true, quiet: 'off', budget: null, dnd: true, mode: 'tray', welcomed: false } })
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
  it('changes nothing until it is told to, and nothing at all when a part fails', async () => {
    const mine = button('mine', [{ type: 'request', method: 'GET', url: 'https://x.dev/', headers: 'Authorization: Bearer keepkeepkeep' }])
    await app.run.saveAction('home', null, mine)
    app.data.useData.getState().addTask('Old')
    await app.persist.settled()
    const [key] = app.secrets.savedKeys(allActions(app.deck.useDeck.getState())[0]!)
    expect(localStorage.getItem(`pharos:secret:${key}`)).toBe('Bearer keepkeepkeep')
    const { profiles, active } = app.layout.useLayout.getState()
    const p = app.io.planImport(file({ settings: { clock24: true }, layouts: { profiles, active }, content: { tasks: [{ title: 'New' }] } }))
    const before = everything()
    app.io.planImport(file({ settings: { clock24: true } }))
    expect(everything()).toBe(before)
    // The disk fills up at each of the four writes in turn.
    for (let at = 1; at <= 4; at++) {
      const put = IDBObjectStore.prototype.put
      let n = 0
      const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...x: Parameters<typeof put>) { if (++n === at) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, x) })
      await expect(app.io.commitImport(p), `write ${at}`).rejects.toThrow('Nothing was changed')
      full.mockRestore()
      expect(everything(), `write ${at}`).toBe(before)
      expect(localStorage.getItem(`pharos:secret:${key}`)).toBe('Bearer keepkeepkeep')
      // And the same after a restart.
      vi.resetModules()
      app = await load()
      await app.persist.ready()
      expect(everything(), `restart after write ${at}`).toBe(before)
    }
    await app.io.commitImport(p)
    expect(app.data.useData.getState().tasks.map((t) => t.title)).toEqual(['New'])
    // Only now that the new deck is saved does the old button's key go.
    expect(localStorage.getItem(`pharos:secret:${key}`)).toBeNull()
  })
  it('leaves lists alone that the file does not have', async () => {
    app.data.useData.getState().addNote('My own note')
    const p = await app.io.applyImport({ app: 'pharos', content: { tasks: [{ title: 'New' }], notes: [], reminders: 'x' } })
    expect(p.replaces).toEqual(['tasks'])
    expect(app.data.useData.getState().notes.map((n) => n.text)).toEqual(['My own note'])
  })
  it('refuses a file from a newer version', () => {
    expect(() => app.io.planImport(file({ version: 2 }))).toThrow(/newer version/)
  })
  it('a theme cannot take the place of a built-in one', () => {
    const [builtIn] = app.themes.THEMES
    const p = app.io.planImport({ app: 'pharos', settings: { clock24: true }, themes: [{ ...builtIn, name: 'Fake' }, { ...builtIn, id: 'my-own', name: 'Mine' }] })
    expect(p.themes.map((t) => t.name)).toEqual(['Mine'])
    expect(p.left).toEqual(['1 theme'])
  })
  it('gives entries that share an id ids of their own', () => {
    const p = app.io.planImport({ app: 'pharos', content: { tasks: [{ id: 'a', title: '1' }, { id: 'a', title: '2' }, { title: '' }], notes: [{ id: 'a', text: 'n' }] } })
    expect(new Set([...p.content!.tasks!, ...p.content!.notes!].map((x) => x.id)).size).toBe(3)
    expect(p.left).toEqual(['1 task, note or other entry'])
  })
  it('reads back its own export', async () => {
    app.deck.useDeck.getState().addStarters()
    app.data.useData.getState().addTask('Keep me')
    const { file: f, removed } = app.io.buildExport(true)
    expect(removed).toBe(0)
    const front = () => { const d = app.deck.useDeck.getState(); return d.boards[d.pages[0]!]!.slots.map((s) => (s.kind === 'action' ? s.action.label : s.label)) }
    const names = () => allActions(app.deck.useDeck.getState()).map((a) => a.label).sort()
    const before = [front(), names()]
    const p = await app.io.applyImport(JSON.parse(JSON.stringify(f)))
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
    await app.persist.settled()
    expect(app.data.useData.getState().tasks.map((t) => t.title)).toEqual(['Later'])
    expect(app.settings.settings().clock24).toBe(true)
    vi.resetModules()
    app = await load()
    await app.persist.ready()
    expect(app.data.useData.getState().tasks.map((t) => t.title)).toEqual(['Later'])
    expect(app.settings.settings().clock24).toBe(false)
    again.mockRestore()
  })
  it('tells every other tab to drop the keys it kept for itself', async () => {
    const other = new BroadcastChannel('pharos:windows')
    const again = vi.spyOn(location, 'reload').mockImplementation(() => {})
    sessionStorage.setItem('pharos:secret:github', 'S')
    sessionStorage.setItem('someone-else', 'x')
    other.postMessage({ erased: true })
    await vi.waitFor(() => expect(again).toHaveBeenCalled())
    expect(sessionStorage.getItem('pharos:secret:github')).toBeNull()
    expect(sessionStorage.getItem('someone-else')).toBe('x')
    other.close(); again.mockRestore()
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
  it('a new install comes with a few buttons that stay inside the app or open a website, and nothing else', () => {
    const all = allActions(first)
    expect(all.length).toBeGreaterThan(4)
    expect(new Set(all.flatMap((a) => a.steps.map((s) => s.type)))).toEqual(new Set(['timer', 'dnd', 'sound', 'url', 'theme', 'profile']))
    expect(all.filter((a) => app.actions.needsApproval(a) || first.trusted[a.id] !== app.actions.fingerprint(a) || a.phone)).toEqual([])
  })
  it('a deck that never had a button gets them once, and one with buttons or taken empty later is left alone', () => {
    const read = (version: number, state: unknown) => allActions({ pages: ['home'], boards: {}, ...app.deck.useDeck.entry.read({ version, state } as any) } as any).map((a) => a.id)
    const empty = { pages: ['home'], boards: { home: { id: 'home', name: 'Home', slots: [] } }, trusted: {} }
    expect(read(1, empty)).toContain('d-focus')
    expect(read(2, empty)).toEqual([])
    expect(read(1, { ...empty, boards: { home: { id: 'home', name: 'Home', slots: [{ kind: 'action', id: 'x', action: button('x', []) }] } } })).toEqual(['x'])
  })
})

describe('while a question is open', () => {
  it('deleting the button means a yes no longer counts', async () => {
    const sent = vi.fn(async () => new Response('{}'))
    vi.stubGlobal('fetch', sent)
    const a = button('post', [{ type: 'request', method: 'POST', url: 'https://x.dev/' }])
    await app.run.approveAction(a); put(a)
    const r = app.run.runAction('post')
    await vi.waitFor(() => { if (!app.ui.useUi.getState().ask) throw new Error('no question yet') })
    app.deck.useDeck.getState().removeSlot('home', 'post')
    await answer(true)
    expect(await r).toBe(false)
    expect(sent).not.toHaveBeenCalled()
    vi.unstubAllGlobals(); vi.stubGlobal('open', opened)
  })
  it('a hotkey only runs a button that has one', async () => {
    const a = site('plain')
    const b = site('quick', { hotkey: 'Alt+1' })
    for (const x of [a, b]) { await app.run.approveAction(x); put(x) }
    expect(await app.run.runAction('plain', 'hotkey')).toBe(false)
    expect(opened).not.toHaveBeenCalled()
    expect(await app.run.runAction('quick', 'hotkey')).toBe(true)
  })
})

describe('what asks first', () => {
  const asks = (s: Action['steps'][number], confirm?: boolean) => app.actions.mustConfirm({ steps: [s], confirm })
  it('anything that runs and cannot be read from its name', () => {
    for (const target of ['C:\\Tools\\cleanup.exe', 'C:\\x\\uninstall.exe', '/opt/x/deploy.sh', 'C:\\x\\go.bat']) expect(asks({ type: 'app', target }), target).toBe(true)
    for (const path of ['C:\\x\\cleanup.bat', 'C:\\x\\setup.exe', 'C:\\x\\Some App.lnk', '/Users/me/run.command', 'C:\\x\\fix.reg']) expect(asks({ type: 'file', path }), path).toBe(true)
    expect(asks({ type: 'app', target: 'notepad.exe', args: '/p notes.txt' })).toBe(true)
  })
  it('opening a program or a document does not', () => {
    for (const target of ['Spotify', 'C:\\Program Files\\Code\\Code.exe', '/Applications/Safari.app', 'notepad.exe']) expect(asks({ type: 'app', target }), target).toBe(false)
    for (const path of ['C:\\x\\thesis.docx', '/Users/me/notes.md', 'C:\\Users\\me\\Pictures']) expect(asks({ type: 'file', path }), path).toBe(false)
  })
  it('a step that is known to destroy something always does, even when told not to', () => {
    expect(asks({ type: 'command', command: 'rm -rf build' }, false)).toBe(true)
    expect(asks({ type: 'request', method: 'DELETE', url: 'https://x.dev/1' }, false)).toBe(true)
    expect(asks({ type: 'command', command: 'npm test' }, false)).toBe(false)
  })
  it('the review names everything a step does', () => {
    expect(app.actions.describeStep({ type: 'notify', title: 'Hi', body: 'All of this too' })).toContain('All of this too')
    expect(app.actions.describeStep({ type: 'command', command: 'ls', showOutput: true })).toContain('show what it prints')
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

describe('a button that was replaced', () => {
  it('its old version no longer runs, even though it had a yes', async () => {
    const old = button('x', [{ type: 'notify', title: 'old' }])
    await app.run.approveAction(old); put(old)
    const now = button('x', [{ type: 'notify', title: 'new' }])
    put(now)
    expect(app.deck.isTrusted(old)).toBe(false)
    expect(app.deck.isTrusted(now)).toBe(false)
  })
  it('saving puts the button and its yes in place together, or neither, and keeps no key behind', async () => {
    const mine = button('new', [{ type: 'request', method: 'GET', url: 'https://x.dev/', headers: 'Authorization: Bearer abcdefgh123' }])
    const keys = () => [...Object.keys(sessionStorage), ...Object.keys(localStorage)].filter((k) => k.startsWith('pharos:secret:deck.'))
    const orig = IDBObjectStore.prototype.put
    const full = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError') })
    expect(await app.run.saveAction('home', null, mine)).toBe(false)
    expect(allActions(app.deck.useDeck.getState())).toEqual([])
    expect(keys()).toEqual([])
    full.mockImplementation(orig as any); full.mockRestore()
    expect(await app.run.saveAction('home', null, mine)).toBe(true)
    const [a] = allActions(app.deck.useDeck.getState())
    expect(app.deck.isTrusted(a!)).toBe(true)
    expect(keys()).toHaveLength(1)
  })
})

describe('an export', () => {
  const steps = (...x: Action['steps']) => { put(button('b', x)); const { file: f, removed } = app.io.buildExport(true); return { text: JSON.stringify(f), removed } }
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
  it('leaves out keys in an address, in any private header, and passwords of several words', () => {
    const { text, removed } = steps(
      { type: 'request', method: 'POST', url: 'https://me:PASSONE@x.dev/hook/T0aB1cD2eF3gH4iJ5kL6mN?key=KEYTWO&page=2', headers: 'X-Private: PRIVTHREE\nContent-Type: application/json', body: '{"password":"PWFOUR two three"}' },
      { type: 'command', command: `tool --password "PWFIVE two three" --out "a b"; export TOKEN='PWSIX two'; curl -u me:PWSEVEN https://x.dev` },
      { type: 'notify', title: 'Hi', body: 'the password: PWEIGHT two three' },
    )
    expect(text).not.toMatch(/PASSONE|KEYTWO|PRIVTHREE|PWFOUR|PWFIVE|PWSIX|PWSEVEN|PWEIGHT|two three|T0aB1cD2/)
    expect(text).toContain('page=2')
    expect(text).toContain('application/json')
    expect(text).toContain('--out')
    // Three in the address, one header, one in the body, three in the command, one in the notification.
    expect(removed).toBe(9)
  })
  it('leaves ordinary buttons as they are', () => {
    const plain: Action['steps'] = [
      { type: 'url', url: 'https://docs.google.com/document/d/1aB2cD3eF4gH5iJ6kL7mN8oP9qR0sT/edit' }, { type: 'url', url: 'https://www.amazon.com/s?k=usb+cable' },
      { type: 'command', command: 'git checkout -b feature/new-token-tracker && npm run build' }, { type: 'notify', title: 'Stand up', body: 'It is 10:30' },
    ]
    const { text, removed } = steps(...plain)
    expect(removed).toBe(0)
    for (const s of plain) expect(text).toContain(JSON.stringify(Object.values(s)[1]).slice(1, -1))
  })
})

describe('what a file can and cannot bring', () => {
  const file = (action: object, x: object = {}) => ({ app: 'pharos', deck: { pages: ['p'], boards: { p: { id: 'p', name: 'P', slots: [{ kind: 'action', id: 'a', action }] } } }, ...x })
  it('a key written in a header is not taken over, and it says so', () => {
    const p = app.io.planImport(file(button('a', [{ type: 'request', method: 'GET', url: 'https://x.dev/', headers: 'Authorization: Bearer abcdefgh12345\nAccept: text/plain' }])))
    expect(JSON.stringify(p.deck)).not.toContain('abcdefgh')
    expect(JSON.stringify(p.deck)).toContain('text/plain')
    expect(p.left).toEqual(['1 private header value'])
  })
  it('an icon named after something every object has is swapped for a real one', () => {
    for (const icon of ['__proto__', 'constructor', 'toString']) expect(allActions(app.io.planImport(file(button('a', [], { icon }))).deck!)[0]!.icon).toBe('zap')
  })
  it('counts the pages that did not fit', () => {
    const boards = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [`p${i}`, { id: `p${i}`, name: `P${i}`, slots: [] }]))
    expect(app.io.planImport({ app: 'pharos', deck: { pages: Object.keys(boards), boards } }).left).toEqual(['1 deck page'])
  })
  it('names the themes and prices it takes the place of', () => {
    const [t] = app.themes.THEMES
    const price = { id: 'x-1', provider: 'claude', input: 1, output: 2, cacheRead: 0, cacheWriteShort: 1, cacheWriteLong: 1 }
    app.settings.useSettings.setState({ customThemes: [{ ...t!, id: 'mine', name: 'Mine' }], prices: [price as any] })
    expect(app.io.planImport({ app: 'pharos', themes: [{ ...t, id: 'mine', name: 'Theirs' }], prices: [{ ...price, input: 9 }] }).replaces).toEqual(['1 theme', '1 price'])
  })
})
