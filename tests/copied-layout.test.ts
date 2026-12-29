// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { EMPTY } from '../src/core/things'
import { activePage, activeProfile, cleanProfiles, useLayout, type Page } from '../src/store/layout'
import { useThings } from '../src/store/things'
import { applyImport, buildExport } from '../src/ui/io'

const l = () => useLayout.getState()
const first = l().profiles
const ids = (pages: Page[]) => pages.flatMap((p) => [p.id, ...p.items.flatMap((i) => [i.id, ...i.widgets.map((w) => w.id)])])
/** What there is and where, without the ids. */
const looks = (p: Page) => Object.fromEntries(Object.entries(p.layouts).map(([bp, c]) => [bp, c!.map(({ i, x, y, w, h }) => [p.items.find((o) => o.id === i)!.widgets.map((o) => [o.type, o.set]), x, y, w, h])]))
/** A copy as it was made before widgets in one had ids of their own. */
const oldCopy = () => useLayout.setState((s) => ({ profiles: [...s.profiles, { ...structuredClone(s.profiles[0]!), id: 'copy', page: `${s.profiles[0]!.page}-copy`, pages: structuredClone(s.profiles[0]!.pages).map((p) => ({ ...p, id: `${p.id}-copy` })) }] }))
beforeEach(() => { useLayout.setState({ profiles: first, active: first[0]!.id }); useThings.setState(EMPTY) })

it('a copy has the same widgets at the same places and shares no id with what it was copied from', () => {
  const was = activeProfile(l())
  l().addProfile('Copy', true)
  const is = activeProfile(l())
  expect(is.pages.map(looks)).toEqual(was.pages.map(looks))
  expect(ids(is.pages).filter((id) => ids(was.pages).includes(id))).toEqual([])
})
it('a copied widget brings a copy of what it holds', () => {
  l().addWidget('sticky', { w: 3, h: 3 }); l().addWidget('photos', { w: 3, h: 3 })
  const [note, frame] = activePage(l()).items.slice(-2).map((x) => x.widgets[0]!.id)
  useThings.setState({ papers: [{ id: note!, kind: 'sticky', text: 'Milk', tint: 2, updatedAt: 1 }], photos: [{ id: 'pic', frame: frame!, name: 'Sea' }] })
  l().addProfile('Copy', true)
  const [note2, frame2] = activePage(l()).items.slice(-2).map((x) => x.widgets[0]!.id)
  expect(useThings.getState().papers).toMatchObject([{ id: note }, { id: note2, text: 'Milk', tint: 2 }])
  expect(useThings.getState().photos).toMatchObject([{ id: 'pic', frame }, { frame: frame2, name: 'Sea', of: 'pic' }])
  expect(new Set(useThings.getState().photos.map((p) => p.id)).size).toBe(2)
})
it('an older copy comes out of a file with every widget where it was, and with what it held', async () => {
  l().addWidget('sticky', { w: 7, h: 6 }); l().setWidget(activePage(l()).items.at(-1)!.widgets[0]!.id, { title: 'Shopping' })
  const note = activePage(l()).items.at(-1)!.widgets[0]!.id
  useThings.setState({ papers: [{ id: note, kind: 'sticky', text: 'Milk', tint: 0, updatedAt: 1 }] })
  oldCopy()
  const was = l().profiles.map((p) => p.pages.map(looks))
  await applyImport(JSON.parse(JSON.stringify(buildExport(true).file)))
  expect(l().profiles.map((p) => p.pages.map(looks))).toEqual(was)
  const all = l().profiles.flatMap((p) => ids(p.pages)); expect(new Set(all).size).toBe(all.length)
  const notes = l().profiles.flatMap((p) => p.pages).flatMap((p) => p.items).flatMap((i) => i.widgets).filter((w) => w.type === 'sticky').map((w) => w.id)
  expect(notes).toHaveLength(2); expect(notes.map((id) => useThings.getState().papers.find((p) => p.id === id))).toMatchObject([{ text: 'Milk' }, { text: 'Milk' }])
})
it('opens on the same page when the page itself had to have another id', () => {
  const g = (id: string) => ({ id, name: id, items: [], layouts: {} })
  const p = cleanProfiles([{ id: 'a', pages: [g('x'), g('y')], page: 'y' }, { id: 'b', pages: [g('x'), g('y')], page: 'y' }])!
  expect(p.map((q) => q.pages.find((x) => x.id === q.page)!.name)).toEqual(['y', 'y'])
})
it('settings go to the widget on the page that was named, and nowhere when it is not there', () => {
  oldCopy()
  const [mine, copy] = [l().profiles[0]!.pages[0]!, l().profiles.at(-1)!.pages[0]!]
  const id = mine.items[0]!.widgets[0]!.id
  const set = (page: string) => l().profiles.flatMap((p) => p.pages).find((p) => p.id === page)!.items[0]!.widgets[0]!.set
  l().setWidget(id, { title: 'Copy' }, copy.id); expect([set(mine.id), set(copy.id)]).toEqual([undefined, { title: 'Copy' }])
  l().setWidget(id, { title: 'None' }, 'gone'); expect([set(mine.id), set(copy.id)]).toEqual([undefined, { title: 'Copy' }])
})

it('makes an import leave the keys out and say so', async () => {
  const { planImport } = await import('../src/ui/io')
  const p = planImport({ app: 'pharos', version: 1, settings: { clock24: true, keys: { today: 'a+' } } })
  expect(p.settings).toEqual({ clock24: true }); expect(p.left).toContain('1 setting')
})
