// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const files = vi.hoisted(() => ({ ready: [] as (() => void)[] }))
vi.mock('../src/store/pictures', async (real) => ({ ...(await real<object>()), putPicture: () => new Promise<void>((ok) => files.ready.push(ok)) }))
vi.mock('../src/ui/kit', async (real) => ({ ...(await real<object>()), pickFile: async () => [new File(['x'], 'a.png', { type: 'image/png' })] }))
import { activePage, onPage, useLayout } from '../src/store/layout'
import { partsOf, useContents } from '../src/store/contents'
import { ui, useUi } from '../src/store/ui'
import { redo, undo, useUndo } from '../src/store/undo'
import { WidgetOptions } from '../src/ui/WidgetOptions'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
const l = () => useLayout.getState()
const first = l().profiles
const page = () => activePage(l())
const set = (id: string, on = page().id) => onPage(on).find((w) => w.id === id)?.set
const button = (name: string | RegExp) => [...document.querySelectorAll('button')].find((b) => (typeof name === 'string' ? b.textContent!.trim() === name || b.getAttribute('aria-label') === name : name.test(b.textContent!)))!
const press = (name: string | RegExp) => act(async () => { button(name).click() })
const type = (name: string, v: string) => act(async () => { const el = document.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) })
const land = () => act(async () => { for (const f of files.ready.splice(0)) f(); await new Promise((r) => setTimeout(r)) })
const open = (id: string, on: string | undefined = page().id) => act(async () => ui({ editWidget: on ? { page: on, id } : { id } }))
beforeEach(async () => {
  useLayout.setState({ profiles: first, active: first[0]!.id }); useUndo.setState({ past: [], next: [] }); files.ready.length = 0
  root = createRoot(document.body.appendChild(document.createElement('div'))); await act(async () => root.render(<WidgetOptions />))
})
afterEach(async () => { await act(async () => { ui({ editWidget: null }); root.unmount() }); document.body.innerHTML = '' })

it('one step holds only what was set in the dialog, not what went on elsewhere meanwhile', async () => {
  const [a, b] = page().items.map((x) => x.widgets[0]!.id)
  await open(a!); await type('Title', 'Mine')
  l().setWidget(b!, { title: 'Theirs' }); l().setWidget(a!, { accent: '#ff0000' }); l().addWidget('notes', { w: 3, h: 3 })
  const n = page().items.length
  await press('Done'); expect(useUndo.getState().past).toHaveLength(1)
  undo(); expect([set(a!), set(b!), page().items.length]).toEqual([{ accent: '#ff0000' }, { title: 'Theirs' }, n])
  redo(); expect(set(a!)).toEqual({ accent: '#ff0000', title: 'Mine' })
})
it('leaves no step when nothing was set in it, whatever else happened', async () => {
  await open(page().items[0]!.widgets[0]!.id); l().addWidget('notes', { w: 3, h: 3 }); await press('Done'); expect(useUndo.getState().past).toHaveLength(0)
})
it('does the same for a part of a mode', async () => {
  useContents.setState({ by: { island: [{ id: 'c1', type: 'clock', size: 'm' }, { id: 'c2', type: 'clock', size: 'm' }] } })
  const at = (id: string) => partsOf(useContents.getState(), 'island').find((x) => x.id === id)?.set
  await open('c1', ''); await type('Title', 'Mine'); useContents.getState().setPart('c2', { title: 'Theirs' }); await press('Done')
  undo(); expect([at('c1'), at('c2')]).toEqual([undefined, { title: 'Theirs' }]); useContents.setState({ by: {} })
})
it('one style for all stays on its own page and is all in one step, also in an older copy', async () => {
  // Such a copy has the same ids as what it was copied from.
  const mine = first[0]!.pages[0]!
  useLayout.setState({ profiles: [first[0]!, { ...first[0]!, id: 'copy', page: 'g', pages: [{ ...structuredClone(mine), id: 'g' }] }], active: 'copy' })
  l().addWidget('notes', { w: 3, h: 3 }); const own = page().items.at(-1)!.widgets[0]!.id
  l().setWidget(own, { photo: 'pic' })
  await open(mine.items[0]!.widgets[0]!.id); await press('Matcha'); await press('Use this style for every widget here')
  expect(onPage(mine.id).some((w) => w.set?.paint)).toBe(false); expect(onPage('g').every((w) => w.set?.paint)).toBe(true); expect(set(own)?.photo).toBeUndefined()
  await press('Done'); expect(useUndo.getState().past).toHaveLength(1)
  undo(); expect(onPage('g').some((w) => w.set?.paint)).toBe(false); expect(set(own)).toEqual({ photo: 'pic' })
})
it('a color that is chosen while a photo is still loading stays', async () => {
  const id = page().items[0]!.widgets[0]!.id
  await open(id); await press('Choose'); await press('Matcha'); await land()
  expect(set(id)?.photo).toBeUndefined(); expect(set(id)?.paint).toBeTruthy()
  // Also when it is the one it already had, and when it was chosen in another window.
  await press('Choose'); await press('Matcha'); await land(); expect(set(id)?.photo).toBeUndefined()
  await press('Choose'); l().setWidget(id, { paint: '#123456' }); await land(); expect(set(id)).toMatchObject({ paint: '#123456' }); expect(set(id)?.photo).toBeUndefined()
  await press('Choose'); await land(); expect(set(id)?.photo).toBeTruthy()
})
it('a photo that is still loading when the dialog closes stays out', async () => {
  const id = page().items[0]!.widgets[0]!.id
  await open(id); await press('Choose'); await press('Done'); expect(useUi.getState().editWidget).toBeNull(); await land()
  expect(set(id)?.photo).toBeUndefined(); expect(useUndo.getState().past).toHaveLength(0)
})
