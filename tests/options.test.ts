// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { cleanKeys, taken } from '../src/core/keys'
import { cleanSettings, valuesOf } from '../src/core/options'
import { doneTasks } from '../src/core/numbers'
import { onTime } from '../src/core/rules'
import { useData } from '../src/store/data'
import { useRules } from '../src/store/rules'
import { planImport } from '../src/ui/io'
import { cleanProfiles, activePage, useLayout } from '../src/store/layout'
import { COMMON, OPTIONS, optionsFor } from '../src/widgets/options'

describe('settings of a widget', () => {
  it('fall back to how they are at first, whatever was saved', () => {
    expect(valuesOf(OPTIONS.weather, { hours: 99, days: 'x', other: 1 } as never)).toEqual({ hours: 24, days: 5 })
    expect(valuesOf(OPTIONS.tasks, { order: 'size', done: false })).toEqual({ order: 'mine', done: false, add: true })
    expect(valuesOf(COMMON, { accent: 'url(x)', title: 'x'.repeat(99) })).toMatchObject({ accent: '', title: 'x'.repeat(40) })
    expect(optionsFor('toString')).toBeTypeOf('object'); expect(valuesOf(OPTIONS.deck, { page: 'gone' }).page).toBe('')
  })
  it('come through a file as plain values only', () => {
    expect(cleanSettings({ a: 1, b: { c: 1 }, '__proto__x': 1, 'on click': 1, d: 'y', e: null, f: Infinity })).toEqual({ a: 1, d: 'y' }); expect(cleanSettings([1])).toBeUndefined()
    const got = cleanProfiles([{ id: 'p', name: 'P', icon: 'x', pages: [{ id: 'g', name: 'G', items: [{ id: 'i', active: 0, widgets: [{ id: 'w', type: 'clock', set: { seconds: true, x: [] } }, { id: 'v', type: 'tasks' }] }], layouts: {} }] }])!
    expect(got[0]!.pages[0]!.items[0]!.widgets).toEqual([{ id: 'w', type: 'clock', set: { seconds: true } }, { id: 'v', type: 'tasks' }])
  })
  it('are kept for one widget, and gone once all are as at first', () => {
    const l = useLayout.getState(); const w = activePage(l).items[0]!.widgets[0]!
    const now = () => activePage(useLayout.getState()).items[0]!.widgets[0]!
    l.setWidget(w.id, { seconds: true, title: 'Home' }); expect(now().set).toEqual({ seconds: true, title: 'Home' })
    l.setWidget(w.id, { seconds: undefined }); expect(now().set).toEqual({ title: 'Home' }); l.setWidget(w.id, { title: undefined }); expect(now()).not.toHaveProperty('set')
  })
})
describe('what the review of phase 1 found', () => {
  it('a source that has gone quiet stays picked, and does not become everything', () => {
    expect(valuesOf(OPTIONS.signals, { from: 'GitHub' })).toEqual({ from: 'GitHub' })
  })
  it('an old finished task without a date leaves the statistics whole when it is removed', () => {
    useData.setState({ tasks: [{ id: 't', title: 'Old', done: true, createdAt: 1 }], doneLog: [{ id: 'bad', kind: 'task', title: 'Bad' } as never] })
    useData.getState().removeTask('t'); expect(useData.getState().doneLog).toHaveLength(1); expect(doneTasks(useData.getState())).toEqual([])
  })
  it('a rule that is here already does not come in again, however it was written down', () => {
    const when = { type: 'signal' as const, words: 'x', source: 'CI' }
    useRules.setState({ rules: [{ id: 'r', name: 'A', on: true, when, then: [{ type: 'say', text: 'hi ' }] }] })
    const again = { name: 'A', when: { source: 'CI', words: 'x', type: 'signal' }, then: [{ type: 'say', text: 'hi' }] }
    expect(planImport({ app: 'pharos', rules: [again] }).rules).toEqual([]); expect(planImport({ app: 'pharos', rules: [{ ...again, name: 'B' }, { ...again, name: 'B' }] }).rules).toHaveLength(1)
  })
})
describe('keys', () => {
  it('leaves the ones of the browser alone', () => {
    for (const k of ['contextmenu', 'altgraph', 'printscreen', 'numlock', 'pause', 'mod+shift+z']) expect(taken(k), k).toBe(true)
    for (const k of ['f5', 'f11', 'f12', 'mod+1', 'mod+d', 'mod++', 'mod+-', 'mod+0', 'mod+shift+i', 'alt+arrowleft', 'alt+f4', 'mod+w', '1', 'escape']) expect([k, taken(k)]).toEqual([k, true])
    for (const k of ['k', 'mod+k', 'mod+e', 'shift+s', 'alt+k', '?', ',']) expect([k, taken(k)]).toEqual([k, false])
  })
  it('never takes one key for two things from a file, and lets two trade places', () => {
    expect(cleanKeys({ signals: 't' })).toEqual({}); expect(cleanKeys({ signals: 't', looks: 'n' })).toEqual({ signals: 't', looks: 'n' })
    const two = cleanKeys({ signals: 'x', edit: 'x' }); expect(Object.values(two)).toHaveLength(1)
  })
})
it('runs a rule of just before midnight when the computer wakes just after', () => {
  const t = { type: 'time' as const, at: 23 * 60 + 55, days: [] }
  expect(onTime(t, +new Date(2026, 11, 30, 0, 1))).toBe(true); expect(onTime(t, +new Date(2026, 11, 30, 0, 1), +new Date(2026, 11, 29, 23, 56))).toBe(false); expect(onTime(t, +new Date(2026, 11, 30, 0, 6))).toBe(false)
})
