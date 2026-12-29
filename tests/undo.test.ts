// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { activePage, ownPages, useLayout } from '../src/store/layout'
import { change, redo, refill, undo, useUndo } from '../src/store/undo'
import type { Part } from '../src/store/contents'
import { useUi } from '../src/store/ui'

const page = () => activePage(useLayout.getState())
const kinds = () => page().items.flatMap((x) => x.widgets.map((w) => w.type))
const clash = () => { const l = page().layouts.lg!; return l.some((a, i) => l.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)) }

it('takes back its own change and keeps what another window did since', () => {
  const l = useLayout.getState()
  const [one, two, three] = page().items
  const start = page().layouts.lg!.find((c) => c.i === one!.id)!
  change('Move', () => l.nudge(one!.id, 'lg', { y: 1 }))
  // Another window adds one and takes one away, neither of them through this window's steps.
  l.addWidget('github', { w: 4, h: 6 }); l.removeWidget(two!.id, two!.widgets[0]!.id)
  const moved = page().layouts.lg!.find((c) => c.i === one!.id)!
  undo()
  expect(page().layouts.lg!.find((c) => c.i === one!.id)).toMatchObject({ x: start.x, y: start.y }); expect(kinds()).toContain('github'); expect(page().items.some((x) => x.id === two!.id)).toBe(false); expect(clash()).toBe(false)
  redo()
  expect(page().layouts.lg!.find((c) => c.i === one!.id)).toMatchObject({ x: moved.x, y: moved.y }); expect(kinds()).toContain('github'); expect(page().items.some((x) => x.id === three!.id)).toBe(true); expect(clash()).toBe(false)
})
it('brings back what setup left out, on every page, in one step', () => {
  useUndo.setState({ past: [], next: [] })
  const all = () => JSON.stringify(useLayout.getState().profiles.map((p) => p.pages.map((g) => [g.items, g.layouts])))
  const before = all()
  change('Leave out', () => useLayout.getState().leaveOut(new Set(['weather', 'tokens'])), useLayout.getState().profiles.flatMap((p) => p.pages))
  expect(all()).not.toContain('"weather"'); expect(useUndo.getState().past).toHaveLength(1)
  undo(); expect(all()).toBe(before)
  redo(); expect(all()).not.toContain('"weather"')
})

/** What another window does goes past this window's list of steps. */
const elsewhere = (fn: () => void) => fn()
const only = (...types: string[]) => { const l = useLayout.getState(); l.addPage('Clean'); useUndo.setState({ past: [], next: [] }); return types.map((t) => l.addWidget(t, { w: 4, h: 4 })) }
const stacks = () => page().items.map((x) => x.widgets.map((w) => w.type))

it('leaves a widget where another window has stacked it', () => {
  const [a, b] = only('clock', 'weather')
  change('Add', () => useLayout.getState().addWidget('tasks', { w: 4, h: 4 }))
  elsewhere(() => useLayout.getState().stack(b!, a!))
  undo()
  expect(stacks()).toEqual([['clock', 'weather']]); expect(page().layouts.lg!.map((c) => c.i)).toEqual([a])
  redo(); expect(stacks()).toEqual([['clock', 'weather'], ['tasks']])
})
it('takes a stack apart again and keeps what else was put on it', () => {
  const [a, b, c] = only('clock', 'weather', 'tasks')
  change('Stack', () => useLayout.getState().stack(b!, a!))
  elsewhere(() => useLayout.getState().stack(c!, a!))
  undo()
  expect(stacks()).toEqual([['clock', 'tasks'], ['weather']]); expect(clash()).toBe(false)
})
it('leaves settings alone that it did not set, and a place somebody else chose', () => {
  const [a, b] = only('clock', 'weather')
  const w = () => page().items.find((x) => x.id === a)!.widgets[0]!
  change('Move', () => useLayout.getState().nudge(a!, 'lg', { y: 1 }))
  elsewhere(() => { useLayout.getState().setWidget(w().id, { title: 'Home' }); useLayout.getState().nudge(b!, 'lg', { h: 2 }) })
  undo()
  expect(w().set).toEqual({ title: 'Home' }); expect(page().layouts.lg!.find((c) => c.i === b)!.h).toBe(6); expect(clash()).toBe(false)
  change('Change', () => useLayout.getState().setWidget(w().id, { title: 'Away' })); undo()
  expect(w().set).toEqual({ title: 'Home' })
})
it('takes back only the fields it changed, in the settings and in the place of a widget', () => {
  const [a] = only('webpage')
  const it = () => page().items[0]!.widgets[0]!
  const at = () => page().layouts.lg!.find((c) => c.i === a)!
  useLayout.getState().setWidget(it().id, { url: 'https://a.example/', title: 'Old' })
  change('Change', () => useLayout.getState().setWidget(it().id, { title: 'New' }))
  elsewhere(() => useLayout.getState().setWidget(it().id, { url: 'https://b.example/' }))
  undo(); expect(it().set).toEqual({ url: 'https://b.example/', title: 'Old' })
  redo(); expect(it().set).toEqual({ url: 'https://b.example/', title: 'New' })
  const { w, h } = at()
  change('Resize', () => useLayout.getState().nudge(a!, 'lg', { w: 1 }))
  elsewhere(() => useLayout.getState().nudge(a!, 'lg', { h: 2 }))
  undo(); expect(at()).toMatchObject({ w, h: h + 2 })
})
it('never reaches a copy of the layout, also one from before copies had pages of their own', () => {
  const l = () => useLayout.getState()
  const first = l().active
  l().addProfile('Copy', true)
  const ids = l().profiles.flatMap((p) => p.pages.map((g) => g.id)); expect(new Set(ids).size).toBe(ids.length)
  useUndo.setState({ past: [], next: [] })
  const n = page().items.length
  change('Add', () => l().addWidget('notes', { w: 4, h: 4 })); expect(useUndo.getState().past).toHaveLength(1)
  l().setProfile(first); const own = page().items.length
  change('Add', () => l().addWidget('github', { w: 4, h: 4 })); undo(); expect(page().items).toHaveLength(own)
  undo(); expect(page().items).toHaveLength(n)

  const g = { id: 'g', name: 'Home', items: [], layouts: {} }
  const old = [{ id: 'one', name: '1', icon: '', pages: [g], page: 'g' }, { id: 'two', name: '2', icon: '', pages: [g, { ...g, id: 'h' }], page: 'g' }]
  const own2 = ownPages(old); expect(own2.map((p) => [p.page, ...p.pages.map((x) => x.id)])).toEqual([['g', 'g'], ['g-two', 'g-two', 'h']])
  expect(ownPages(old)).toEqual(own2); expect(ownPages(own2)).toEqual(own2)
})
it('keeps what another window set since in the same place, and says so when nothing is left to undo', () => {
  const [a, b, c] = only('webpage', 'clock', 'tasks')
  const it = () => page().items.find((x) => x.id === a)!.widgets[0]!
  const set = (patch: Record<string, string>) => useLayout.getState().setWidget(it().id, patch)
  set({ url: 'https://a.example/', title: 'Old' })
  change('Change', () => set({ url: 'https://b.example/', title: 'New' })); elsewhere(() => set({ url: 'https://c.example/' }))
  undo(); expect(it().set).toEqual({ url: 'https://c.example/', title: 'Old' }); expect(useUi.getState().toasts.at(-1)!.text).toBe('Undid: Change')
  redo(); expect(it().set).toEqual({ url: 'https://c.example/', title: 'New' })
  useUndo.setState({ past: [], next: [] })
  change('Change', () => set({ url: 'https://d.example/' })); elsewhere(() => set({ url: 'https://e.example/' }))
  undo(); expect(it().set!.url).toBe('https://e.example/'); expect(useUi.getState().toasts.at(-1)!.text).toMatch(/changed again since/); expect(useUndo.getState()).toMatchObject({ past: [], next: [] })
  // The same for where a widget is, which stack it is in, and whether a phone shows it.
  const at = () => page().layouts.lg!.find((x) => x.i === b)!.h
  change('Resize', () => useLayout.getState().nudge(b!, 'lg', { h: 2 })); elsewhere(() => useLayout.getState().nudge(b!, 'lg', { h: 3 })); const h = at(); undo(); expect(at()).toBe(h)
  change('Stack', () => useLayout.getState().stack(c!, a!)); const w = page().items.find((x) => x.id === a)!.widgets[1]!.id
  elsewhere(() => { useLayout.getState().unstack(a!, w); useLayout.getState().stack(page().items.at(-1)!.id, b!) }); undo(); expect(stacks()).toEqual([['webpage'], ['clock', 'tasks']])
  change('Hide', () => useLayout.getState().showOn(a!, 'wide')); elsewhere(() => useLayout.getState().showOn(a!, 'phone')); undo(); expect(page().items.find((x) => x.id === a)!.on).toBe('phone')
})
it('does the same in a mode, also for the order', () => {
  const p = (id: string, title?: string): Part => ({ id, type: 'clock', size: 'm', ...(title && { set: { title } }) })
  const order = (l: Part[]) => l.map((x) => x.id).join('')
  expect(refill({ place: 'island', was: [p('a', '1')], after: [p('a', '2')] }, [p('a', '3')])).toEqual([p('a', '3')])
  const move = { place: 'island' as const, was: [p('a'), p('b'), p('c')], after: [p('b'), p('a'), p('c')] }
  expect(order(refill(move, move.after))).toBe('abc'); expect(order(refill(move, [p('c'), p('b'), p('a')]))).toBe('cba')
})
