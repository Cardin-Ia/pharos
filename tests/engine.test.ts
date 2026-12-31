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
    persist: await import('../src/store/persist'), engine: await import('../src/engine'), run: await import('../src/engine/run'), acts: await import('../src/engine/rules'), platform: (await import('../src/platform')).platform, sound: await import('../src/core/sound'), io: await import('../src/ui/io'), deal: await import('../src/ui/deal'),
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
    expect(a.alerts.getState().list).toMatchObject([{ title: 'Essay is in 2 hours', own: true, about: { kind: 'task', id: essay } }])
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

describe('reminders that come late', () => {
  it('says closed only when it was, and "was due" once the time has passed', async () => {
    const a = await app()
    const d = a.data.getState()
    const essay = d.addDeadline({ title: 'Essay', at: at(9, 0, 27).getTime() })
    d.addReminder({ title: 'Essay', at: at(8, 0, 27).getTime(), priority: 'high', before: { kind: 'deadline', id: essay, ms: 3600e3 } })
    a.engine.lead(); await tick(a)
    const n = a.alerts.getState().list.find((x) => x.source === 'Reminders')!
    expect(n.title).toMatch(/^Essay was due /); expect(n.body).toMatch(/while Pharos was closed or asleep/)
    // Moved closer by hand while Pharos is open: nobody was away.
    const lab = d.addDeadline({ title: 'Lab', at: at(20).getTime() })
    d.addReminder({ title: 'Lab', at: at(18).getTime(), priority: 'high', before: { kind: 'deadline', id: lab, ms: 2 * 3600e3 } })
    await tick(a, 2000); d.editDeadline(lab, { at: at(12, 30).getTime() }); await tick(a, 2000)
    const m = a.alerts.getState().list.find((x) => x.source === 'Reminders' && x.title.startsWith('Lab'))!
    expect(m.title).toBe('Lab is in 2 hours'); expect(m.body).toBeUndefined()
  })
  it('still rings when the task was done at the time and is opened again', async () => {
    const a = await app()
    a.engine.lead()
    const d = a.data.getState()
    const id = d.addTask('Essay', at(20).getTime())
    d.addReminder({ title: 'Essay', at: at(18).getTime(), priority: 'high', before: { kind: 'task', id, ms: 2 * 3600e3 } })
    d.toggleTask(id); vi.setSystemTime(at(18)); await tick(a, 3000); expect(titles(a)).toEqual([])
    d.toggleTask(id); await tick(a, 2000); expect(titles(a)).toEqual(['Essay is in 2 hours'])
  })
  it('shows what came in before the page was there, for a moment', async () => {
    const a = await app()
    const { onArrival } = await import('../src/store/notifs')
    a.notify({ title: 'Missed', source: 'Reminders', own: true })
    const got: string[] = []
    onArrival((n) => got.push(n.title)); expect(got).toEqual([])
    onArrival((n) => got.push(n.title), true); expect(got).toEqual(['Missed'])
    vi.setSystemTime(at(11, 1)); onArrival((n) => got.push(`${n.title} late`), true); expect(got).toEqual(['Missed'])
  })
})

describe('one signal for one thing', () => {
  it('rings once when a reminder is set for the moment it is due, by the name it has now', async () => {
    const a = await app()
    a.engine.lead()
    const d = a.data.getState()
    const visit = d.addTask('Visit', at(12).getTime()), lab = d.addDeadline({ title: 'Lab', at: at(13).getTime() })
    d.addReminder({ title: 'Visit', at: at(12).getTime(), priority: 'high', before: { kind: 'task', id: visit, ms: 0 } })
    d.addReminder({ title: 'Lab', at: at(12).getTime(), priority: 'high', before: { kind: 'deadline', id: lab, ms: 3600e3 } })
    d.editTask(visit, { title: 'Dentist' })
    await tick(a); a.alerts.setState({ list: [] })
    vi.setSystemTime(at(12)); await tick(a); await tick(a, 3000)
    expect(titles(a).sort()).toEqual(['Dentist is due now', 'Lab is in 60 minutes'].sort())
  })
  it('puts cleared signals back as they were, and forgets only the history it is told to', async () => {
    const a = await app()
    const s = () => a.alerts.getState()
    for (const x of ['one', 'two', 'three']) a.notify({ title: x, source: x })
    s().read([s().list[0]!.id])
    const was = s().list
    s().dismiss(was.map((n) => n.id)); s().putBack(was); expect(s().list).toEqual(was)
    s().dismiss(was.map((n) => n.id)); s().clearHistory([was[1]!.id]); expect(titles(a)).toEqual(['three', 'one'])
  })
  it('does not open a task again from a signal that is still up', async () => {
    const a = await app()
    const id = a.data.getState().addTask('Essay', at(12).getTime())
    a.notify({ title: 'Essay', source: 'Tasks', about: { kind: 'task', id } })
    const done = a.deal.dealsFor(a.alerts.getState().list[0]!)[0]!
    a.data.getState().toggleTask(id); done.run()
    expect(a.data.getState().tasks[0]!.done).toBe(true); expect(a.deal.dealsFor(a.alerts.getState().list[0]!).map((x) => x.id)).not.toContain('done')
  })
})

describe('rules at work', () => {
  it('brings a buddy and existing widgets out with a layout without changing the pages or the hide switch', async () => {
    const a = await app()
    const open = vi.fn(async () => {})
    a.platform.pop = { open, close: vi.fn() }
    const { profiles } = a.layout.getState()
    const page = profiles[0]!.pages[0]!
    const widgets = page.items.slice(0, 2).map(i => i.widgets[0]!.id + '@' + page.id)
    const { buddy, roam, set } = a.settings.getState()
    set({ roam: { ...roam, hidden: true } })
    await a.acts.tryOut({ id: 'app', name: 'Work', on: true, when: { type: 'app', app: 'Editor', what: 'front' },
      then: [{ type: 'profile', profile: profiles[1]!.id }, { type: 'buddy', id: 'wisp' },
        ...widgets.map(id => ({ type: 'widget' as const, id })), { type: 'widget', id: 'gone@page' }] }, {})
    expect(a.layout.getState().active).toBe(profiles[1]!.id)
    expect(a.layout.getState().profiles).toEqual(profiles)
    expect(a.settings.getState().buddy).toEqual({ ...buddy, on: true, id: 'wisp' })
    expect(a.settings.getState().roam.hidden).toBe(true)
    expect(open).toHaveBeenCalledTimes(2)
    for (const id of widgets) expect(open).toHaveBeenCalledWith('w:' + id, expect.objectContaining({ inactive: true }))
  })
  it('runs once when two tabs see at the same moment that it is time', async () => {
    const one = await app()
    one.rules.getState().put({ name: 'Noon', on: true, when: { type: 'time', at: 720, days: [] }, then: [{ type: 'notify', title: 'Lunch', priority: 'normal' }] })
    one.data.getState().addDeadline({ title: 'Lab', at: at(14).getTime() })
    one.rules.getState().put({ name: 'Close', on: true, when: { type: 'deadline', hours: 3 }, then: [{ type: 'notify', title: '{title} is close', priority: 'normal' }] })
    await one.persist.settled()
    const two = await app()
    expect(two.rules.getState().rules).toHaveLength(2)
    vi.setSystemTime(at(12))
    // Neither has heard from the other yet.
    for (let i = 0; i < 2; i++) { one.acts.checkRules(Date.now()); two.acts.checkRules(Date.now()) }
    for (const a of [one, two, one]) await a.persist.settled()
    expect([...titles(one), ...titles(two)].filter((t) => t === 'Lunch')).toHaveLength(1)
    expect([...titles(one), ...titles(two)].filter((t) => t === 'Lab is close')).toHaveLength(1)
  })
  it('does not hear its own button, and that button waits during quiet hours like the rest', async () => {
    const a = await app()
    const board = a.deck.getState().pages[0]!
    const act = { id: 'tell', label: 'tell', icon: 'zap', color: '#fff', steps: [{ type: 'notify' as const, title: 'ping again' }] }
    a.deck.setState((s) => { const b = s.boards[board]!; return { boards: { ...s.boards, [board]: { ...b, slots: [...b.slots, { kind: 'action' as const, id: 'tell', action: act }] } } } }); a.deck.getState().trust(act)
    a.rules.getState().put({ name: 'Ping', on: true, when: { type: 'signal', words: 'ping' }, then: [{ type: 'button', id: 'tell' }] })
    a.settings.getState().set({ dnd: true })
    a.engine.lead()
    a.notify({ title: 'ping', source: 'Webhook' }); await tick(a); await tick(a)
    expect(titles(a)).toEqual(['ping again', 'ping']); expect(a.alerts.getState().list[0]).toMatchObject({ source: 'Deck', rule: true, held: 'dnd' })
    expect(a.alerts.getState().list[0]!.reason).toContain('Ping')
    const history = (await import('../src/store/activity')).useActivity.getState().entries
    expect(history.map((x) => [x.what, x.result])).toEqual([['Rule · Ping', 'Completed'], ['Button · tell', 'Completed']])
    // Pressed by hand it is the person's own and comes through.
    a.rules.setState({ rules: [] }); await a.run.runAction('tell'); expect(a.alerts.getState().list[0]).toMatchObject({ own: true }); expect(a.alerts.getState().list[0]!.held).toBeUndefined()
  })
  it('tells the desktop side about the buttons before anything can press one, and sends an unread button to be looked at', async () => {
    const a = await app()
    deckOf(a)
    const order: string[] = []
    vi.spyOn(a.platform.deck, 'sync').mockImplementation(() => { order.push('sync') })
    vi.spyOn(a.platform, 'openUrl').mockImplementation(() => { order.push('open') })
    a.rules.getState().put({ name: 'Start', on: true, when: { type: 'open' }, then: [{ type: 'button', id: 'site' }] })
    a.engine.lead(); await tick(a)
    expect(order[0]).toBe('sync'); expect(order).toContain('open')
    a.deck.getState().untrust('site')
    a.rules.getState().put({ name: 'Fail', on: true, when: { type: 'signal', words: 'failed' }, then: [{ type: 'button', id: 'site' }] })
    a.notify({ title: 'failed', source: 'Webhook' }); await tick(a)
    const n = a.alerts.getState().list[0]!
    expect(n.title).toBe('Fail: look at "site" before it can run'); a.deal.dealsFor(n)[0]!.run(); expect(a.ui.getState().sheet).toBe('review')
  })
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
    expect(opened).toHaveBeenCalledTimes(2); expect(a.ui.getState().spoken.at(-1)?.text).toBe('Lunch')
  })
  it('never lets a webhook, a phone or a file reach a button through a second rule', async () => {
    const a = await app()
    deckOf(a)
    const board = a.deck.getState().pages[0]!
    const act = { id: 'go', label: 'go', icon: 'zap', color: '#fff', phone: true, steps: [{ type: 'timer' as const, minutes: 25 }] }
    a.deck.setState((s) => { const b = s.boards[board]!; return { boards: { ...s.boards, [board]: { ...b, slots: [...b.slots, { kind: 'action' as const, id: 'go', action: act }] } } } }); a.deck.getState().trust(act)
    const opened = vi.spyOn(a.platform, 'openUrl').mockImplementation(() => {})
    const put = a.rules.getState().put
    put({ name: 'Ping', on: true, when: { type: 'signal', words: 'ping' }, then: [{ type: 'button', id: 'go' }] })
    put({ name: 'Start', on: true, when: { type: 'focus', what: 'start' }, then: [{ type: 'button', id: 'site' }] })
    put({ name: 'End', on: true, when: { type: 'focus', what: 'end' }, then: [{ type: 'button', id: 'site' }] })
    put({ name: 'Done', on: true, when: { type: 'task' }, then: [{ type: 'button', id: 'site' }] })
    const id = a.data.getState().addTask('Mine')
    a.engine.lead()
    a.notify({ title: 'ping', source: 'Webhook' }); await tick(a); expect(a.data.getState().timer).toBeTruthy()
    a.data.getState().stopTimer(); await a.run.runAction('go', 'phone'); await tick(a)
    const offers = () => a.alerts.getState().list.filter((n) => n.button === 'site').length
    const so = offers()
    // A file with things that end in the future.
    const { file } = JSON.parse(JSON.stringify(a.io.buildExport(true)))
    const later = Date.now() + 86400e3
    await a.io.applyImport({ ...file, content: { ...file.content, tasks: [{ id, title: 'Mine', done: true, createdAt: 1, doneAt: later }], focusLog: [{ at: later, minutes: 25 }] } }); await tick(a)
    expect(offers()).toBe(so); expect(opened).not.toHaveBeenCalled()
  })
  it('takes planned focus blocks along in a file', async () => {
    const a = await app(); const { usePlans } = await import('../src/today/plan')
    usePlans.setState({ plans: [{ id: 'p', at: Date.now() + 3600e3, minutes: 50, label: 'Thesis', task: 't' }] })
    const { file } = JSON.parse(JSON.stringify(a.io.buildExport(true))); const was = usePlans.getState().plans
    expect(JSON.parse(JSON.stringify(a.io.buildExport(false))).file.content).toBeUndefined()
    usePlans.setState({ plans: [] })
    const p = await a.io.applyImport({ ...file, content: { ...file.content, plans: [...file.content.plans, { at: 'x', minutes: 5 }, { at: 1, minutes: 99999 }] } })
    expect(p.has).toContain('1 planned focus block'); expect(usePlans.getState().plans).toEqual(was)
  })
  it('says so when a layout or look is gone, and always lets you try', async () => {
    const a = await app()
    const id = a.rules.getState().put({ name: 'R', on: true, when: { type: 'open' }, then: [{ type: 'profile', profile: 'nope' }, { type: 'theme', theme: 'nope' }] })
    const r = a.rules.getState().rules.find((x) => x.id === id)!
    await a.acts.tryOut(r, {}); expect(titles(a)).toEqual(['The rule "R" has lost its look', 'The rule "R" has lost its layout'])
    vi.setSystemTime(Date.now() + 5); await a.acts.tryOut(r, {}); expect(titles(a)).toHaveLength(4)
    const hi = { ...r, id: 'h', then: [{ type: 'notify' as const, title: 'Hi', priority: 'normal' as const }] }
    for (let i = 0; i < 9; i++) await a.acts.tryOut(hi, {}); expect(titles(a).filter((t) => t === 'Hi')).toHaveLength(9)
  })
  it('does not fire again for a signal that comes back, or for a time that was over when it was switched on', async () => {
    const a = await app()
    const put = a.rules.getState().put
    put({ name: 'Any', on: true, when: { type: 'signal', words: 'mail' }, then: [{ type: 'say', text: 'Mail' }] })
    const old = put({ name: 'Late', on: false, when: { type: 'time', at: 11 * 60 - 5, days: [] }, then: [{ type: 'say', text: 'Late' }] })
    a.engine.lead()
    a.notify({ title: 'mail', source: 'Webhook' }); await tick(a); expect(a.ui.getState().spoken.at(-1)?.n).toBe(1)
    a.alerts.getState().snooze(a.alerts.getState().list[0]!.id, Date.now() + 5000); await tick(a, 8000)
    expect(a.alerts.getState().list[0]).toMatchObject({ woken: true }); a.rules.getState().turn(old, true); await tick(a, 3000)
    expect(a.ui.getState().spoken.at(-1)?.n).toBe(1)
  })
  it('notices the end of a block when the log is full', async () => {
    const a = await app()
    a.data.setState({ focusLog: Array.from({ length: 10_000 }, (_, i) => ({ at: i + 1, minutes: 25 })) })
    a.rules.getState().put({ name: 'End', on: true, when: { type: 'focus', what: 'end' }, then: [{ type: 'say', text: 'Rest' }] })
    a.engine.lead(); a.data.getState().startTimer(1, 'work'); await tick(a, 1000); vi.setSystemTime(at(11, 2)); await tick(a, 2000)
    expect(a.data.getState().focusLog).toHaveLength(10_000); expect(a.ui.getState().spoken.at(-1)?.text).toBe('Rest')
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
    a.data.setState({ reminders: [], doneLog: [], deadlines: [] }); a.settings.getState().set({ keys: {}, sources: {} }); a.rules.setState({ rules: [] })
    await a.io.applyImport(file)
    expect(a.data.getState()).toMatchObject({ reminders: [{ repeat: { every: 'month', n: 1, day: 31 } }], doneLog: [{ title: 'Old' }], deadlines: [{ doneAt: 8 }] })
    expect(a.settings.getState()).toMatchObject({ keys: { signals: 'q' }, sources: { CI: { mute: true } } }); expect(a.rules.getState().rules.map((r) => r.on)).toEqual([false])
    // Bringing in the same file again adds nothing.
    await a.io.applyImport(file); expect(a.rules.getState().rules).toHaveLength(1)
  })
})

it('sums up only unread signals held by this focus block', async () => {
  const a = await app()
  a.data.getState().startTimer(10, 'work')
  const item = a.notify({ source: 'Inbox', title: 'Reply' })!
  expect(item.held).toBe('focus')
  const read = a.notify({ source: 'GitHub', title: 'Build' })!
  a.alerts.getState().read([read.id])
  expect(a.notify({ source: 'Reminders', title: 'Tea', own: true })!.held).toBeUndefined()
  await a.persist.settled()
  await a.engine.checkTimer(+at(11, 10))
  const list = a.alerts.getState().list
  expect(list[0]!.body).toContain('Held during focus: 1 from Inbox.')
  expect(list.find((n) => n.id === item.id)?.told).toBe(true)
})

it('repeats only by choice, with increasing intervals and a hard stop', async () => {
  const a = await app()
  a.engine.lead()
  const item = a.notify({ title: 'Due', source: 'Test', priority: 'urgent' })!
  const count = () => a.alerts.getState().list.find((n) => n.id === item.id)?.repeats
  vi.setSystemTime(at(11, 5)); await tick(a)
  expect(count()).toBeUndefined()
  a.settings.getState().set({ repeatUrgent: true })
  await tick(a)
  expect(count()).toBe(1)
  vi.setSystemTime(at(11, 14)); await tick(a)
  expect(count()).toBe(1)
  vi.setSystemTime(at(11, 16)); await tick(a)
  expect(count()).toBe(2)
  vi.setSystemTime(at(11, 37)); await tick(a)
  expect(count()).toBe(3)
  vi.setSystemTime(at(11, 58)); await tick(a)
  expect(count()).toBe(3)
  expect(titles(a)).toEqual(['Due'])
})
