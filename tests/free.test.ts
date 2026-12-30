// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { adjust, makeRoom, pixels, readPositions, remember } from '../src/core/free'
import { activePage, cleanProfiles, useLayout } from '../src/store/layout'
import { change, redo, undo } from '../src/store/undo'

const box = { i: 'one', x: 137, y: 23, w: 301, h: 147 }

it('keeps pixel offsets and scales horizontal edges only', () => {
  const pos = remember(box, 1200)
  expect(pixels(box, pos, 1200, 12, 62, 16)).toEqual(box)
  expect(pixels(box, pos, 2400, 12, 62, 16)).toEqual({ ...box, x: 274, w: 602 })
  expect(readPositions({ lg: pos, sm: { ...pos, right: 2 }, md: { ...pos, height: NaN }, xs: pos })).toEqual({ lg: pos })
  expect(readPositions({ lg: {} })).toBeUndefined()
})

it('bounds the widget and keeps the right edge fixed on a left resize', () => {
  expect(adjust(box, 'move', 1000, -80, 900)).toMatchObject({ x: 599, y: 0 })
  expect(adjust(box, 'sw', 13, 7, 900)).toMatchObject({ x: 150, w: 288, h: 154 })
  expect(adjust(box, 'se', 900, -900, 900)).toMatchObject({ w: 763, h: 60 })
})

it('moves overlapping neighbours down in order without filling gaps', () => {
  const second = { ...box, i: 'two', y: 200 }
  const third = { ...box, i: 'three', y: 360 }
  const side = { ...box, i: 'side', x: 438 }
  const moved = { ...box, y: 203 }
  expect(makeRoom([box, third, side, second], moved)).toEqual([moved, { ...third, y: 521 }, side, { ...second, y: 362 }])
})

it('keeps grid data intact across free edits, import, tidy, undo and redo', () => {
  const store = useLayout.getState()
  const page = () => activePage(useLayout.getState())
  const item = () => page().items[0]!
  const grid = JSON.stringify(page().layouts)
  expect(item()).not.toHaveProperty('free')
  const c = { ...box, i: item().id }
  store.placeFreely(page().id, 'lg', [c], 1200)
  store.placeFreely(page().id, 'md', [c], 900)
  const both = item().free
  expect(both).toEqual({ lg: remember(c, 1200), md: remember(c, 900) })
  const restored = cleanProfiles(JSON.parse(JSON.stringify(useLayout.getState().profiles)))
  expect(restored?.flatMap(p => p.pages).find(p => p.id === page().id)?.items[0]?.free).toEqual(both)
  change('Tidy up', () => store.tidy('lg', true))
  expect(item().free).toEqual({ md: both!.md })
  undo()
  expect(item().free).toEqual(both)
  redo()
  store.tidy('md', true)
  expect(item()).not.toHaveProperty('free')
  expect(JSON.stringify(page().layouts)).toBe(grid)
})
