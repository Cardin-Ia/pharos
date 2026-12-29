// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { activePage, cleanProfiles, useLayout } from '../src/store/layout'
import { change, undo, useUndo } from '../src/store/undo'
import { shownOn } from '../src/phone/small'
import { wayTo } from '../src/phone/swipe'

const page = () => activePage(useLayout.getState())
const order = () => [...page().layouts.xs!].sort((a, b) => a.y - b.y || a.x - b.x).map((c) => c.i)
beforeEach(() => { useLayout.setState(useLayout.getInitialState(), true); useUndo.setState({ past: [], next: [] }) })

it('orders the phone alone, and puts two halves side by side', () => {
  const wide = structuredClone(page().layouts.lg)
  const ids = order().reverse()
  useLayout.getState().lineUp('xs', ids, { [ids[0]!]: { w: 2, h: 3 }, [ids[1]!]: { w: 2, h: 3 } })
  expect(order()).toEqual(ids)
  const at = (i: string) => page().layouts.xs!.find((c) => c.i === i)!
  expect([at(ids[0]!), at(ids[1]!)].map((c) => [c.x, c.y])).toEqual([[0, 0], [2, 0]])
  expect(page().layouts.lg).toEqual(wide)
})
it('takes a widget off the phone, keeps it on the wide screen, and can be undone', () => {
  const it0 = page().items[0]!
  change('Take off', () => useLayout.getState().showOn(it0.id, 'wide'))
  const now = () => page().items.find((i) => i.id === it0.id)!
  expect([shownOn(now(), true), shownOn(now(), false)]).toEqual([false, true])
  undo()
  expect('on' in now()).toBe(false)
  // A later choice made elsewhere outlives undoing something else.
  change('Move', () => useLayout.getState().lineUp('xs', order().reverse()))
  useLayout.getState().showOn(it0.id, 'wide')
  undo()
  expect(now().on).toBe('wide')
  expect(cleanProfiles(JSON.parse(JSON.stringify(useLayout.getState().profiles)))![0]!.pages[0]!.items[0]!.on).toBe('wide')
})
it('tells a flick from a wobble', () => {
  expect(wayTo(-150, 900, 390)).toBe(1)
  expect(wayTo(60, 90, 390)).toBe(-1)
  expect(wayTo(-60, 600, 390)).toBe(0)
  expect(wayTo(20, 10, 390)).toBe(0)
})
