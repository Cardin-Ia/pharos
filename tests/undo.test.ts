// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { activePage, useLayout } from '../src/store/layout'
import { change, redo, undo, useUndo } from '../src/store/undo'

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
