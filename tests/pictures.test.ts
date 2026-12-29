// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY } from '../src/core/things'
import { activePage, useLayout } from '../src/store/layout'
import { useThings } from '../src/store/things'
import { undo, useUndo, change } from '../src/store/undo'
import { usedPictures } from '../src/ui/picture'

const M = 60e3, H = 3600e3
/** A window of its own: the drawer is the same, and what it remembers is not. */
const another = async () => { vi.resetModules(); return import('../src/store/pictures') }
const put = async (id: string) => { const { keepInDrawer } = await another(); await keepInDrawer(`picture:${id}`, new Blob([id])) }
const there = async (id: string) => !!(await (await another()).getPicture(id))
beforeEach(async () => { const { keepInDrawer } = await another(); await keepInDrawer('loose', null); for (const id of ['a', 'b']) await keepInDrawer(`picture:${id}`, null); useThings.setState(EMPTY); useUndo.setState({ past: [], next: [] }) })

describe('pictures that nothing goes by', () => {
  it('go after a day, also the last one', async () => {
    await put('a')
    const { lookOver } = await another()
    const none = () => new Set<string>()
    expect(await lookOver(none, 0)).toBe(false); expect(await lookOver(none, 24 * H)).toBe(false); expect(await there('a')).toBe(true)
    expect(await lookOver(none, 25 * H)).toBe(true); expect(await there('a')).toBe(true)
    await lookOver(none, 25 * H + 5 * M); expect(await there('a')).toBe(false)
  })
  it('stay for as long as any window still has one in a step to undo', async () => {
    await put('a')
    const [one, two] = [await another(), await another()]
    for (let h = 0; h < 72; h++) { await one.lookOver(() => new Set(), h * H); await two.lookOver(() => new Set(['a']), h * H + M) }
    // The computer slept for two days, and the window that does not need it wakes first.
    expect(await one.lookOver(() => new Set(), 120 * H)).toBe(false); await two.lookOver(() => new Set(['a']), 120 * H + M); await one.lookOver(() => new Set(), 120 * H + 5 * M)
    expect(await there('a')).toBe(true)
    await one.lookOver(() => new Set(), 121 * H); expect(await one.lookOver(() => new Set(), 168 * H)).toBe(true); await two.lookOver(() => new Set(['a']), 168 * H + M); await one.lookOver(() => new Set(), 168 * H + 5 * M)
    expect(await there('a')).toBe(true)
  })
  it('cost nothing when there are none', async () => {
    const { lookOver } = await another(); await lookOver(() => new Set(), 0)
    const open = vi.spyOn(indexedDB, 'open'); await lookOver(() => new Set(), H); expect(open).not.toHaveBeenCalled(); open.mockRestore()
  })
  it('count as used behind a widget, in a frame, on the shelf and in steps to undo and redo', () => {
    const l = useLayout.getState(); const id = activePage(l).items[0]!.widgets[0]!.id
    useThings.setState({ photos: [{ id: 'p', frame: 'f', name: '' }, { id: 'p-2', frame: 'g', name: '', of: 'q' }], clips: [{ id: 'c', at: 1, kind: 'picture', name: '' }, { id: 't', at: 1, kind: 'text', text: '' }] })
    l.setWidget(id, { photo: 'a' }); change('Change', () => l.setWidget(id, { photo: 'b' }))
    for (const k of ['p', 'q', 'c', 'a', 'b']) expect(usedPictures().has(k), k).toBe(true)
    undo(); expect(usedPictures().has('b')).toBe(true); useUndo.setState({ past: [], next: [] }); expect(usedPictures().has('b')).toBe(false); expect(usedPictures().has('a')).toBe(true)
  })
})
