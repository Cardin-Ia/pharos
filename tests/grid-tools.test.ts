// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { guidesFor, pulled } from '../src/core/guides'
import { activePage, useLayout } from '../src/store/layout'
import { useThings } from '../src/store/things'
import { change, undo } from '../src/store/undo'

it('draws a line where edges meet, as long as the cards it joins', () => {
  const all = [{ i: 'a', x: 0, y: 0, w: 4, h: 3 }, { i: 'b', x: 0, y: 3, w: 6, h: 2 }, { i: 'c', x: 8, y: 0, w: 4, h: 5 }]
  expect(guidesFor(all, 'a')).toEqual([{ along: 'x', end: false, at: 0, from: 0, to: 5 }, { along: 'y', end: false, at: 0, from: 0, to: 12 }])
  expect(guidesFor(all, 'gone')).toEqual([])
})
it('draws a line through the middle of cards of another size, and through the middle of the page', () => {
  const all = [{ i: 'a', x: 4, y: 0, w: 4, h: 3 }, { i: 'b', x: 3, y: 3, w: 6, h: 2 }]
  expect(guidesFor(all, 'a')).toEqual([{ along: 'x', end: false, at: 6, from: 0, to: 5, mid: true }])
  expect(guidesFor(all.slice(0, 1), 'a', 12)).toEqual([{ along: 'x', end: false, at: 6, from: 0, to: 3, mid: true, page: true }])
  expect(guidesFor([{ i: 'a', x: 0, y: 0, w: 12, h: 3 }], 'a', 12)).toEqual([])
})
it('draws a held card to a line without a jump, and lets go of it', () => {
  expect([pulled(104, 100), pulled(96, 100), pulled(116, 100), pulled(80, 100), pulled(104, null)]).toEqual([100, 100, 116, 80, 104])
  for (let at = 80; at < 120; at++) { const step = pulled(at + 1, 100) - pulled(at, 100); expect(step).toBeGreaterThanOrEqual(0); expect(step).toBeLessThan(2) }
})
it('copies a widget with its settings and what it holds, and takes several away as one step', () => {
  const s = useLayout.getState()
  const id = s.addWidget('checklist', { w: 4, h: 4 })
  const w = activePage(useLayout.getState()).items.find((i) => i.id === id)!.widgets[0]!
  s.setWidget(w.id, { title: 'Packing' })
  useThings.setState({ papers: [{ id: w.id, text: 'socks', items: [] } as never] })
  const two = s.duplicate(id)!
  const page = activePage(useLayout.getState())
  const copy = page.items.find((i) => i.id === two)!.widgets[0]!
  expect(copy).toMatchObject({ type: 'checklist', set: { title: 'Packing' } }); expect(copy.id).not.toBe(w.id)
  expect(useThings.getState().papers.map((p) => p.id)).toEqual([w.id, copy.id])
  for (const l of Object.values(page.layouts)) expect(new Set(l!.map((c) => c.i)).size).toBe(page.items.length)
  change('Remove 2 widgets', () => s.removeItems([id, two]))
  expect(activePage(useLayout.getState()).items.some((i) => i.id === id || i.id === two)).toBe(false)
  undo()
  expect(activePage(useLayout.getState()).items.filter((i) => i.id === id || i.id === two)).toHaveLength(2)
})
