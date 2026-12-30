// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { cleanContents, everyWidget, firstParts, partsOf, PLACES, setWidget, useContents, type Part, type Place } from '../src/store/contents'
import { activePage, useLayout } from '../src/store/layout'
import { changeMode, redo, undo, useUndo } from '../src/store/undo'

const here = (p: Place) => partsOf(useContents.getState(), p)
const types = (p: Place) => here(p).map((x) => x.type)
const part = (id: string, type: string, more: Partial<Part> = {}): Part => ({ id, type, size: 'm', ...more })
beforeEach(() => { useContents.setState({ by: {} }); useUndo.setState({ past: [], next: [] }) })

describe('what a mode holds', () => {
  it('is what it always was until somebody changes it, and each mode goes its own way', () => {
    expect(types('island')).toEqual(['@timer', '@sound', '@commands', '@dashboard', '@next', '@keys', '@signals'])
    expect(firstParts('dock', true).map((x) => x.type)).toEqual(['@clock', '@signals', '@timer', '@line', 'weather', 'today', 'media', '@line', '@keys'])
    const s = useContents.getState()
    s.add('island', part('w1', 'weather'))
    expect(types('island').at(-1)).toBe('weather')
    expect(Object.keys(useContents.getState().by)).toEqual(['island'])
    for (const p of PLACES) if (p !== 'island') expect(here(p)).toEqual(firstParts(p))
  })
  it('moves, sizes, sets up, takes out and starts over', () => {
    const s = useContents.getState()
    s.add('dock', part('w1', 'tasks')); s.move('dock', 'w1', here('dock')[0]!.id)
    expect(types('dock')[0]).toBe('tasks')
    s.resize('dock', 'w1', 'l'); setWidget('w1', { order: 'due' })
    expect(here('dock')[0]).toEqual({ id: 'w1', type: 'tasks', size: 'l', set: { order: 'due' } })
    setWidget('w1', { order: undefined }); expect(here('dock')[0]).not.toHaveProperty('set')
    // A part that comes with the mode can be set up as well.
    setWidget('dock-5', { count: 3 }); expect(here('dock').find((x) => x.type === '@keys')!.set).toEqual({ count: 3 })
    s.remove('dock', 'w1'); expect(types('dock')).not.toContain('tasks')
    s.put('dock', undefined); expect(useContents.getState().by).toEqual({})
  })
  it('has no second clock or timer, but as many widgets as wanted', () => {
    const s = useContents.getState()
    s.add('island', part('t', '@timer')); s.add('island', part('a', 'notes')); s.add('island', part('b', 'notes')); s.add('island', part('b', 'notes'))
    expect(types('island').filter((x) => x === '@timer')).toHaveLength(1); expect(types('island').filter((x) => x === 'notes')).toHaveLength(2)
  })
  it('counts a widget in a mode as a widget, so what it holds is not taken for left over', () => {
    useContents.getState().add('deck', part('mine', 'scratchpad'))
    const all = everyWidget().map((w) => w.id)
    expect(all).toContain('mine'); expect(all).toContain(activePage(useLayout.getState()).items[0]!.widgets[0]!.id); expect(all).not.toContain('deck-1')
  })
  it('sets up a widget on a page that is not the open one', () => {
    const away = useLayout.getState().profiles[1]!.pages[0]!.items[0]!.widgets[0]!.id
    setWidget(away, { seconds: true })
    expect(useLayout.getState().profiles[1]!.pages[0]!.items[0]!.widgets[0]!.set).toEqual({ seconds: true })
  })
})

describe('undo for a mode', () => {
  it('takes its own change back and keeps what another window did since', () => {
    const s = useContents.getState()
    changeMode('Remove Signals', 'island', () => s.remove('island', 'island-7'))
    s.add('island', part('theirs', 'notes')); s.remove('island', 'island-1'); setWidget('island-5', { count: 4 })
    undo()
    expect(types('island')).toContain('@signals'); expect(types('island')).toContain('notes'); expect(types('island')).not.toContain('@timer')
    expect(here('island').find((x) => x.id === 'island-5')!.set).toEqual({ count: 4 })
    redo()
    expect(types('island')).not.toContain('@signals'); expect(types('island')).toContain('notes')
  })
  it('goes field by field, and leaves the order alone when that is not what it changed', () => {
    const s = useContents.getState()
    s.put('dock', [{ ...part('web', 'webpage'), set: { url: 'https://a.example/', title: 'Old' } }, part('two', 'notes'), part('three', 'tasks')])
    changeMode('Resize Web player', 'dock', () => s.resize('dock', 'web', 'l'))
    setWidget('web', { url: 'https://b.example/' }); s.move('dock', 'three', 'web')
    undo()
    expect(here('dock').map((x) => x.id)).toEqual(['three', 'web', 'two'])
    expect(here('dock')[1]).toEqual({ ...part('web', 'webpage'), set: { url: 'https://b.example/', title: 'Old' } })
    changeMode('Change', 'dock', () => setWidget('web', { title: 'New', accent: '#ffffff' }))
    setWidget('web', { url: 'https://c.example/' }); s.resize('dock', 'web', 's')
    undo()
    expect(here('dock')[1]).toEqual({ ...part('web', 'webpage'), size: 's', set: { url: 'https://c.example/', title: 'Old' } })
    changeMode('Move', 'dock', () => s.move('dock', 'web', 'three')); undo()
    expect(here('dock').map((x) => x.id)).toEqual(['three', 'web', 'two'])
  })
})

describe('contents from a file', () => {
  let n = 0
  const id = () => `new-${++n}`
  it('keeps what can be used and counts the rest', () => {
    const got = cleanContents({
      island: [{ id: 'a', type: 'tasks', size: 'l', set: { order: 'due', bad: { a: 1 } } }, { id: 'a', type: 'notes', size: 'huge' }, { id: 'c', type: 'no-such' }, null, { type: '@deck' }, { id: 't', type: '@timer' }, { id: 'u', type: '@timer' }],
      dock: [], tray: [{ type: 'nope' }], nowhere: [{ type: 'tasks' }], deck: 'x',
    }, id)
    expect(got.by.island).toEqual([{ id: 'a', type: 'tasks', size: 'l', set: { order: 'due' } }, { id: 'new-1', type: 'notes', size: 'm' }, { id: 't', type: '@timer', size: 'm' }])
    expect(got.by.dock).toEqual([]); expect(got.by).not.toHaveProperty('tray'); expect(got.by).not.toHaveProperty('deck'); expect(got.lost).toBe(5)
  })
  it('survives nonsense', () => { for (const x of [null, 3, 'a', [], { island: 4 }]) expect(cleanContents(x, id).by).toEqual({}) })
})
