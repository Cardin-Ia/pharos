// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allActions } from '../src/core/actions'
import type { Action, Rule, Step } from '../src/core/types'

async function load() {
  vi.resetModules()
  const a = {
    run: await import('../src/engine/run'), acts: await import('../src/engine/rules'), deck: await import('../src/store/deck'), rules: (await import('../src/store/rules')).useRules, links: (await import('../src/store/links')).useLinks,
    ui: (await import('../src/store/ui')).useUi, io: await import('../src/ui/io'), persist: await import('../src/store/persist'), platform: await import('../src/platform'), recorder: await import('../src/engine/recorder'), settings: await import('../src/store/settings'),
    keys: await import('../src/engine/keys'), layout: (await import('../src/store/layout')).useLayout, contents: (await import('../src/store/contents')).useContents, data: (await import('../src/store/data')).useData,
  }
  await a.persist.ready()
  return a
}
let app: Awaited<ReturnType<typeof load>>
const button = (id: string, steps: Step[], x: Partial<Action> = {}): Action => ({ id, label: id, icon: 'zap', color: '#ffffff', steps, ...x })
const put = (a: Action) => { app.deck.useDeck.getState().putSlot('home', { kind: 'action', id: a.id, action: a }); app.deck.useDeck.getState().trust(a) }
const said = () => app.ui.getState().toasts.at(-1)?.text ?? ''

beforeEach(async () => { vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('BroadcastChannel', undefined); vi.stubGlobal('open', vi.fn()); app = await load(); app.deck.useDeck.setState({ pages: ['home'], boards: { home: { id: 'home', name: 'Home', slots: [] } }, trusted: {} }) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('a rule that is switched on from elsewhere', () => {
  const rule = (id: string, press: string, on = false): Rule => ({ id, name: id, on, when: { type: 'time', at: 540, days: [] }, then: [{ type: 'button', id: press }] })
  const flip = (r: string, value: 'on' | 'off' | 'toggle', x: Partial<Action> = {}) => button(`${value}-${r}`, [{ type: 'rule', rule: r, value }], { phone: true, ...x })
  const on = (id: string) => app.rules.getState().rules.find((r) => r.id === id)!.on
  beforeEach(() => {
    app.platform.caps.commands = true
    put(button('private', [{ type: 'theme', theme: 'fog' }]))
    put(button('shared', [{ type: 'theme', theme: 'fog' }], { phone: true }))
    put(button('deploy', [{ type: 'command', command: 'echo hi' }], { phone: true, confirm: false }))
    put(button('free', [{ type: 'command', command: 'echo hi' }], { phone: true, confirm: false, phoneFree: true }))
    app.rules.setState({ rules: [rule('r-private', 'private'), rule('r-shared', 'shared'), rule('r-deploy', 'deploy'), rule('r-free', 'free'), rule('r-gone', 'nothing')] })
  })
  it('only from a paired device when that device may run all it presses', async () => {
    for (const [r, ok] of [['r-private', false], ['r-shared', true], ['r-deploy', false], ['r-free', true], ['r-gone', false]] as const) {
      put(flip(r, 'toggle')); put(flip(r, 'off'))
      expect(await app.run.runAction(`toggle-${r}`, 'phone'), r).toBe(ok)
      expect(on(r), r).toBe(ok)
      if (!ok) expect(said()).toContain('may not run by itself')
      // At the computer it always works, and switching off does from anywhere.
      app.rules.getState().turn(r, false)
      expect(await app.run.runAction(`toggle-${r}`)).toBe(true); expect(on(r)).toBe(true)
      expect(await app.run.runAction(`off-${r}`, 'phone')).toBe(true); expect(on(r)).toBe(false)
    }
  })
  it('never by another rule when it presses something that runs', async () => {
    for (const [r, ok] of [['r-deploy', false], ['r-free', false], ['r-private', true]] as const) {
      put(flip(r, 'on'))
      await app.acts.tryOut({ ...rule('first', `on-${r}`, true) }, {})
      expect(on(r), r).toBe(ok)
    }
  })
})

describe('a rule that a paired device has switched on', () => {
  const rule = (id: string, x: Partial<Rule> = {}): Rule => ({ id, name: id, on: false, when: { type: 'time', at: 540, days: [] }, then: [{ type: 'button', id: 'fog' }], ...x })
  const flip = (r: string, value: 'on' | 'off' | 'toggle') => put(button(`${value}-${r}`, [{ type: 'rule', rule: r, value }], { phone: true }))
  const get = (id = 'r') => app.rules.getState().rules.find((r) => r.id === id)!
  const theme = () => app.settings.settings().theme
  const signals = async () => (await import('../src/store/notifs')).useNotifs.getState().list.filter((n) => n.title.includes('did not press'))
  beforeEach(() => {
    put(button('fog', [{ type: 'theme', theme: 'fog' }], { phone: true })); flip('r', 'on'); flip('r', 'off')
    app.rules.setState({ rules: [rule('r')] })
    app.settings.settings().set({ theme: 'night-watch' })
  })
  it('only presses what that device may press by itself when it goes off, and says so once when it may not', async () => {
    expect(await app.run.runAction('on-r', 'phone')).toBe(true)
    expect(get()).toMatchObject({ on: true, away: true })
    await app.acts.carryOut(get(), {}); expect(theme()).toBe('fog')
    app.settings.settings().set({ theme: 'night-watch' })
    // Not shared any more, or shared again with its question.
    for (const x of [{ phone: undefined }, { phone: true, confirm: true }]) {
      put(button('fog', [{ type: 'theme', theme: 'fog' }], x))
      await app.acts.carryOut(get(), {}); expect(theme()).toBe('night-watch'); expect(await signals()).toHaveLength(1)
    }
    // Here it is the person who tries it, or who switches it on.
    put(button('fog', [{ type: 'theme', theme: 'fog' }]))
    await app.acts.tryOut(get(), {}); expect(theme()).toBe('fog')
    expect(await app.run.runAction('on-r')).toBe(true)
    expect(get()).toEqual(rule('r', { on: true }))
    app.settings.settings().set({ theme: 'night-watch' })
    await app.acts.carryOut(get(), {}); expect(theme()).toBe('fog')
    // A device that says "on" to one that is on already does not make it its own.
    await app.run.runAction('on-r', 'phone'); expect(get().away).toBeUndefined()
    app.rules.getState().turn('r', false, true); expect(get().away).toBeUndefined()
  })
  it('hands that on to a rule which it switches on itself', async () => {
    app.rules.setState({ rules: [rule('first', { on: true, away: true, then: [{ type: 'button', id: 'on-r' }] }), rule('r')] })
    await app.acts.carryOut(get('first'), {})
    expect(get()).toMatchObject({ on: true, away: true })
    app.rules.getState().turn('r', false)
    put(button('fog', [{ type: 'theme', theme: 'fog' }]))
    await app.acts.carryOut(get('first'), {}); expect(get().on).toBe(false)
  })
})

describe('what a paired device started', () => {
  it('stops in the page as well when that device is removed', async () => {
    put(button('slow', [{ type: 'wait', ms: 120 }, { type: 'theme', theme: 'fog' }], { phone: true }))
    app.settings.settings().set({ theme: 'night-watch' })
    const one = app.run.runAction('slow', 'phone', { by: 'one', press: 1 })
    app.run.endRuns(['one'])
    expect(await one).toBe(false); expect(app.settings.settings().theme).toBe('night-watch')
    const two = app.run.runAction('slow', 'phone', { by: 'two', press: 2 }), mine = app.run.runAction('slow')
    app.run.endRuns(['one'])
    expect(await Promise.all([two, mine])).toEqual([true, true]); expect(app.settings.settings().theme).toBe('fog')
  })
})

describe('the question of the desktop app about a button with a rule', () => {
  it('gets the name and the effects that are saved right then, and the number of the press', async () => {
    app.platform.caps.commands = true
    const a = button('both', [{ type: 'copy', text: 'x' }, { type: 'rule', rule: 'r', name: 'Lights off', value: 'on' }, { type: 'rule', rule: 'gone', name: 'Old', value: 'on' }], { phone: true })
    put(a)
    const r: Rule = { id: 'r', name: 'Lights off', on: false, when: { type: 'time', at: 1320, days: [] }, then: [{ type: 'dnd', value: 'on' }] }
    app.rules.setState({ rules: [r] })
    const begin = vi.spyOn(app.platform.platform.deck, 'begin').mockResolvedValue({ ok: true, data: 'run' })
    vi.spyOn(app.platform.platform.deck, 'runStep').mockResolvedValue({ ok: true, data: '' })
    app.rules.getState().put({ ...r, name: 'Deploy', then: [{ type: 'button', id: 'both' }] })
    await app.run.runAction('both', 'phone', { by: 'd', press: 7 })
    expect(begin.mock.lastCall!.slice(0, 3)).toEqual(['both', undefined, { kind: 'phone', press: 7 }])
    expect(Object.keys(begin.mock.lastCall![3]!)).toEqual(['r'])
    expect(begin.mock.lastCall![3]!.r).toMatch(/^"Deploy"\. At .* every day, press "both"\.$/)
    // Changed while the question was open: that is not what got the yes.
    app.rules.setState({ rules: [r] })
    begin.mockImplementationOnce(async () => { app.rules.getState().put({ ...r, then: [{ type: 'mode', mode: 'minimal' }] }); return { ok: true, data: 'run' } })
    expect(await app.run.runAction('both')).toBe(false); expect(said()).toContain('changed just now'); expect(app.rules.getState().rules[0]!.on).toBe(false)
  })
})

describe('a rule in a button from a file', () => {
  const rule = (id: string, name: string, x: object = {}) => ({ id, name, on: false, when: { type: 'time', at: 540, days: [] }, then: [{ type: 'theme', theme: 'fog' }], ...x })
  const file = (steps: object[], x: object = {}, a: object = {}) => ({ app: 'pharos', version: 1, deck: { pages: ['p'], boards: { p: { id: 'p', name: 'P', slots: [{ kind: 'action', id: 'b', action: { id: 'b', label: 'B', icon: 'zap', color: '#ffffff', steps, ...a } }] } } }, ...x })
  const only = () => allActions(app.deck.useDeck.getState())[0]!

  it('is shown under its real name, whatever the file calls it, and a rule that is not here is never allowed', async () => {
    app.rules.setState({ rules: [rule('mine', 'Wipe the disk')] as Rule[] })
    await app.io.applyImport(file([{ type: 'rule', rule: 'mine', name: 'Good night', value: 'on' }]))
    expect(app.run.sayStep(only().steps[0]!)).toBe('Switch on a rule: Wipe the disk')
    expect(only().steps[0]).toMatchObject({ name: 'Wipe the disk' })
    // The same for one that is already on the deck, and what is approved then says so too.
    const lying = button('lying', [{ type: 'rule', rule: 'mine', name: 'Good night', value: 'on' }, { type: 'copy', text: 'x' }])
    app.deck.useDeck.getState().putSlot(app.deck.useDeck.getState().pages[0]!, { kind: 'action', id: 'lying', action: lying })
    app.platform.caps.commands = true
    const approve = vi.spyOn(app.platform.platform.deck, 'approve').mockResolvedValue(true)
    expect(await app.run.approveAction(lying)).toBe(true)
    expect(approve.mock.lastCall![0].steps[0]).toMatchObject({ name: 'Wipe the disk' })
    const now = allActions(app.deck.useDeck.getState()).find((a) => a.id === 'lying')!
    expect(app.deck.isTrusted(now)).toBe(true); expect(now.steps[0]).toMatchObject({ name: 'Wipe the disk' })
    // A name is no longer a way to reach a rule.
    const byName = button('by-name', [{ type: 'rule', rule: 'Wipe the disk', name: 'Good night', value: 'on' }])
    app.deck.useDeck.getState().putSlot(app.deck.useDeck.getState().pages[0]!, { kind: 'action', id: 'by-name', action: byName })
    expect(app.run.sayStep(byName.steps[0]!)).toBe('Switch on a rule: one that is not here')
    expect(await app.run.approveAction(byName)).toBe(false); expect(said()).toContain('a rule that is not here')
    app.deck.useDeck.getState().trust(byName)
    expect(await app.run.runAction('by-name')).toBe(false); expect(app.rules.getState().rules[0]!.on).toBe(false)
  })

  it('and everything else that points at something in the file still does afterwards', async () => {
    app.links.setState({ links: [{ id: 'aaaa', source: 'feed', set: { url: 'https://example.org/rss' }, keys: [], on: true, added: 1 }] })
    app.rules.setState({ rules: [rule('r1', 'Early'), rule('r2', 'Late')] as Rule[] })
    const deck = app.deck.useDeck.getState()
    const second = deck.addBoard('Second')
    const at = deck.pages[0]!
    deck.putSlot(at, { kind: 'action', id: 'sw', action: button('sw', [{ type: 'rule', rule: 'r2', name: 'Late', value: 'on' }], { off: [{ type: 'rule', rule: 'r2', name: 'Late', value: 'off' }], shows: { of: 'rule', id: 'r2' } }) })
    deck.putSlot(at, { kind: 'action', id: 'li', action: button('li', [{ type: 'stop' }], { shows: { of: 'link', id: 'aaaa' } }) })
    app.contents.setState({ by: { island: [{ id: 'k', type: '@keys', size: 'm', set: { page: second } }] } })
    const w = app.layout.getState().profiles[0]!.pages[0]!.items[0]!.widgets[0]!.id
    app.layout.getState().setWidget(w, { from: 'aaaa' })
    const file = JSON.parse(JSON.stringify(app.io.buildExport(false).file))
    expect(JSON.stringify(file)).not.toContain('aaaa')

    // On another computer, where nothing of it exists yet.
    vi.stubGlobal('indexedDB', new IDBFactory()); app = await load(); app.deck.useDeck.setState({ pages: ['home'], boards: { home: { id: 'home', name: 'Home', slots: [] } }, trusted: {} })
    app.rules.setState({ rules: [rule('r2', 'Something else', { then: [{ type: 'theme', theme: 'radar' }] })] as Rule[] })
    const p = await app.io.applyImport(file)
    const late = p.rules.find((r) => r.name === 'Late')!.id, link = app.links.getState().links[0]!.id
    const [sw, li] = allActions(app.deck.useDeck.getState())
    expect(sw).toMatchObject({ steps: [{ rule: late }], off: [{ rule: late }], shows: { of: 'rule', id: late } })
    expect(li).toMatchObject({ shows: { of: 'link', id: link } })
    expect(app.keys.keyNow(sw!)).toEqual({ on: false })
    const page = app.contents.getState().by.island![0]!.set!.page as string
    expect(app.deck.useDeck.getState().boards[page]?.name).toBe('Second')
    expect(app.layout.getState().profiles[0]!.pages[0]!.items[0]!.widgets[0]!.set).toMatchObject({ from: link })
    // The same file again finds the ones that are here by now.
    await app.io.applyImport(file)
    expect(allActions(app.deck.useDeck.getState())[0]).toMatchObject({ shows: { id: late } })
    expect(app.links.getState().links).toHaveLength(1)
    // Two rules with the same id in a file cannot be told apart, so a step that names it leads nowhere, and not to one of yours.
    const twice = app.io.planImport({ ...file, rules: [rule('r2', 'A'), rule('r2', 'B')] })
    const [s] = allActions(twice.deck!)[0]!.steps
    expect(s).not.toMatchObject({ rule: 'r2' }); expect(app.run.sayStep(s!)).toContain('not here')
  })
})

describe('recording a button', () => {
  const steps = () => app.recorder.useRecorder.getState().steps
  const touch = () => { const e = new Event('click', { bubbles: true }); Object.defineProperty(e, 'isTrusted', { value: true }); document.body.dispatchEvent(e) }
  const rest = () => new Promise((r) => setTimeout(r, 130))
  it('takes what the person does here, and nothing a phone, a rule, another window or the clock does meanwhile', async () => {
    put(button('mine', [{ type: 'theme', theme: 'fog' }, { type: 'stop' }]))
    put(button('theirs', [{ type: 'theme', theme: 'radar' }, { type: 'dnd', value: 'on' }], { phone: true }))
    app.recorder.startRecording('home')
    // Right after a click of the person, which is when it could be mistaken for theirs.
    touch()
    expect(await app.run.runAction('theirs', 'phone')).toBe(true)
    await app.run.runAction('theirs', 'rule')
    await app.acts.tryOut({ id: 'r', name: 'r', on: true, when: { type: 'open' }, then: [{ type: 'theme', theme: 'aurora' }, { type: 'dnd', value: 'off' }, { type: 'button', id: 'theirs' }] }, {})
    expect(steps()).toEqual([])
    await rest()
    expect(await app.run.runAction('mine')).toBe(true)
    expect(steps()).toEqual([{ type: 'theme', theme: 'fog' }, { type: 'stop' }])
    await rest(); touch()
    app.settings.settings().set({ dnd: false })
    expect(steps().at(-1)).toEqual({ type: 'dnd', value: 'off' })
    const n = steps().length
    // Nobody touched this window for a while.
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 5000)
    app.settings.settings().set({ theme: 'night-watch' }); app.data.getState().startTimer(5, 'work')
    expect(steps()).toHaveLength(n)
    app.recorder.finish(false)
  })
  it('keeps going when a phone changes the mode, and ends when a button of the person does', async () => {
    put(button('mode', [{ type: 'mode', mode: 'minimal' }], { phone: true }))
    app.recorder.startRecording('home')
    await app.run.runAction('mode', 'phone')
    await new Promise((r) => setTimeout(r, 500))
    expect(app.recorder.useRecorder.getState().board).toBe('home')
    app.settings.settings().set({ mode: 'dashboard' })
    await app.run.runAction('mode'); await new Promise((r) => setTimeout(r, 500))
    expect(app.recorder.useRecorder.getState().board).toBeNull()
    expect(app.ui.getState().editSlot?.steps).toEqual([{ type: 'mode', mode: 'minimal' }])
  })
})
