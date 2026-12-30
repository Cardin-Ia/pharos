import type { LayoutItem } from 'react-grid-layout'
import { create } from 'zustand'
import { firstFit } from '../core/grid'
import type { Value } from '../core/options'
import { partsOf, patched, useContents, type Part, type Place } from './contents'
import { activePage, COLS, useLayout, type Bp, type Layouts, type Page, type WidgetRef } from './layout'
import { toast } from './ui'

/** Steps back through changes to where widgets are. It lasts until the app closes. */
interface Step { /** How it was. */ page: Page; /** What the change left behind, to tell it from what other windows did since. */ after: Page }
/** The same for the contents of a mode. */
interface Fill { place: Place; was: Part[]; after: Part[] }
interface Past { what: string; pages: Step[]; fill?: Fill }
export const useUndo = create<{ past: Past[]; next: Past[] }>(() => ({ past: [], next: [] }))
const MOST = 40

const now = () => activePage(useLayout.getState())
const find = (id: string) => useLayout.getState().profiles.flatMap((p) => p.pages).find((p) => p.id === id)
/** Runs a change and remembers how the pages were before, unless nothing came of it. */
export function change(what: string, fn: () => void, before: Page | Page[] = now()) {
  fn()
  const pages = [before].flat().flatMap((page) => { const after = find(page.id); return after && JSON.stringify([after.items, after.layouts]) !== JSON.stringify([page.items, page.layouts]) ? [{ page, after }] : [] })
  if (pages.length) useUndo.setState((s) => ({ past: [...s.past, { what, pages }].slice(-MOST), next: [] }))
}

/** The same for what is in a mode. */
export function changeMode(what: string, place: Place, fn: () => void, was = partsOf(useContents.getState(), place)) {
  fn()
  const after = partsOf(useContents.getState(), place)
  if (!same(was, after)) useUndo.setState((s) => ({ past: [...s.past, { what, pages: [], fill: { place, was, after } }].slice(-MOST), next: [] }))
}

type Patch = Record<string, Value | undefined>
/** What a dialog that stays open for a while has set, by widget: how each setting was, and what the dialog left there. */
export type Own = Map<string, { was: Patch; now: Patch }>
/** Notes what a dialog is about to set on a widget that has `set` right now. */
export function touch(own: Own, id: string, set: WidgetRef['set'], patch: Patch) {
  const { was, now } = own.get(id) ?? { was: {}, now: {} }
  // Somebody else changed it since this dialog last did, so from here on that is what it goes back to.
  for (const [k, v] of Object.entries(patch)) { if (!Object.hasOwn(now, k) || now[k] !== set?.[k]) was[k] = set?.[k]; now[k] = v }
  own.set(id, { was, now })
}
/** Makes one step out of that, with nothing in it that was done elsewhere meanwhile. */
export function changeSets(what: string, own: Own, on: { page: string } | { place: Place }) {
  const as = <W extends WidgetRef>(side: 'was' | 'now') => (w: W) => { const o = own.get(w.id); return o ? patched(w, o[side]) : w }
  const step = (s: Omit<Past, 'what'>) => useUndo.setState((q) => ({ past: [...q.past, { what, ...s }].slice(-MOST), next: [] }))
  if ('place' in on) {
    const here = partsOf(useContents.getState(), on.place)
    const [was, after] = [here.map(as('was')), here.map(as('now'))]
    if (!sets(was, after)) step({ pages: [], fill: { place: on.place, was, after } })
    return
  }
  const here = find(on.page)
  if (!here) return
  const [page, after] = (['was', 'now'] as const).map((side) => ({ ...here, items: here.items.map((x) => ({ ...x, widgets: x.widgets.map(as(side)) })) })) as [Page, Page]
  if (!sets(page.items.flatMap((x) => x.widgets), after.items.flatMap((x) => x.widgets))) step({ pages: [{ page, after }] })
}

/** Field by field: what still is as the change left it goes back to how it was, and the rest is as it is now. */
function blend<T extends object>(was: T | undefined, then: T | undefined, is: T | undefined): T {
  const [a, b, c] = [was, then, is].map((x) => (x ?? {}) as Record<string, unknown>) as [Record<string, unknown>, Record<string, unknown>, Record<string, unknown>]
  return Object.fromEntries([...new Set([...Object.keys(c), ...Object.keys(a)])].map((k) => [k, !same(a[k], b[k]) && same(c[k], b[k]) ? a[k] : c[k]] as const).filter(([, v]) => v !== undefined)) as T
}
/** A widget or part that is still there, with its settings one by one as well. */
function backTo<W extends WidgetRef>(was: W, then: W, is: W): W {
  const { set: _, ...rest } = blend(was, then, is)
  const set = blend(was.set, then.set, is.set)
  return { ...rest, ...(Object.keys(set).length && { set }) } as W
}
/** Takes one change to a mode back. Parts another window added, took away or set up since stay as they are there. */
export function refill({ was, after }: Fill, here: Part[]): Part[] {
  const by = (l: Part[]) => new Map(l.map((x) => [x.id, x]))
  const [old, left, now] = [by(was), by(after), by(here)]
  const back = (x: Part) => { const [then, is] = [left.get(x.id), now.get(x.id)]; return is && then ? backTo(x, then, is) : x }
  const both = (l: Part[], ...of: Map<string, Part>[]) => l.flatMap((x) => (of.every((m) => m.has(x.id)) ? x.id : []))
  // The order only goes back when it was this change that made it another one, and nobody has made yet another since.
  if (same(both(was, left), both(after, old)) || !same(both(after, now), both(here, left))) {
    const out = here.flatMap((x) => (old.has(x.id) ? back(old.get(x.id)!) : left.has(x.id) ? [] : x))
    was.forEach((x, i) => { if (left.has(x.id) || now.has(x.id)) return; const before = out.findIndex((y) => y.id === was[i - 1]?.id); out.splice(before < 0 && i ? out.length : before + 1, 0, x) })
    return out
  }
  const out = was.filter((x) => now.has(x.id) || !left.has(x.id)).map(back)
  // What is new since then goes where it stands now, behind the one before it.
  here.forEach((x, i) => { if (old.has(x.id) || left.has(x.id)) return; const before = out.findIndex((y) => y.id === here[i - 1]?.id); out.splice(before < 0 && i ? out.length : before + 1, 0, x) })
  return out
}

const SPOT = ['x', 'y', 'w', 'h'] as const
type Spot = Pick<LayoutItem, (typeof SPOT)[number]>
const inside = (p: Page) => new Map(p.items.flatMap((x) => x.widgets.map((w) => [w.id, x.id] as const)))
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const plain = (w: WidgetRef) => [w.id, w.type, (w as Part).size, Object.entries(w.set ?? {}).sort()]
const sets = (a: WidgetRef[], b: WidgetRef[]) => same(a.map(plain), b.map(plain))
/** The same page, in whatever order things are listed. */
const alike = (a: Page, b: Page) => { const [x, y] = [a, b].map((p) => [p.items.map((i) => [i.id, i.on, i.active, i.widgets.map(plain), i.free]).sort(), Object.entries(p.layouts).map(([bp, l]) => [bp, l.map((c) => [c.i, c.x, c.y, c.w, c.h]).sort()]).sort()]); return same(x, y) }
const at = (p: Page, bp: Bp, id: string) => p.layouts[bp]?.find((c) => c.i === id)
const hits = (a: LayoutItem, b: LayoutItem) => a.i !== b.i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

/**
 * Takes one change back and leaves everything else as it is now. It goes widget by widget: what the change moved, added
 * or took away goes back, and what another window did since, like stacking, moving or setting up a widget, stays.
 */
export function putBack({ page, after }: Step, here: Page): Page {
  const [old, left, now] = [inside(page), inside(after), inside(here)]
  const home = new Map<string, string>()
  for (const id of new Set([...old.keys(), ...now.keys()])) {
    const [was, then, is] = [old.get(id), left.get(id), now.get(id)]
    // It goes back when it still is where the change left it. Moved, brought back or taken away by somebody else since: it stays that way.
    const to = is === then ? was : is
    if (to !== undefined) home.set(id, to)
  }
  const widget = new Map([...page.items, ...here.items].flatMap((x) => x.widgets.map((w) => [w.id, w] as const)))
  const all = (p: Page) => new Map(p.items.flatMap((x) => x.widgets.map((w) => [w.id, w] as const)))
  const [oldW, leftW] = [all(page), all(after)]
  // `widget` has the newest settings. They only go back when the change was what set them.
  for (const [id, w] of oldW) { const then = leftW.get(id); if (!now.has(id)) widget.set(id, w); else if (then && !same(w.set, then.set)) widget.set(id, backTo(w, then, widget.get(id)!)) }

  const boxes = [...page.items, ...here.items.filter((x) => !page.items.some((o) => o.id === x.id))]
  const order = [...old.keys(), ...now.keys()].filter((id, i, l) => l.indexOf(id) === i)
  const items = boxes.flatMap((x) => {
    const widgets = order.filter((id) => home.get(id) === x.id).map((id) => widget.get(id)!)
    if (!widgets.length) return []
    const is = here.items.find((o) => o.id === x.id)
    const front = widgets.findIndex((w) => w.id === (is ?? x).widgets[(is ?? x).active]?.id)
    // Shown on a phone or not: the same rule again.
    const [was, then] = [page, after].map((p) => p.items.find((o) => o.id === x.id)?.on)
    const { on: _, free: previous, ...rest } = x
    const free = is ? blend(previous, after.items.find(o => o.id === x.id)?.free, is.free) : previous
    const on = !is ? was : was !== then && is.on === then ? was : is.on
    return [{ ...rest, ...(free && Object.keys(free).length && { free }), ...(on && { on }), widgets, active: Math.max(0, front) }]
  })
  const layouts: Layouts = {}
  for (const bp of Object.keys({ ...page.layouts, ...here.layouts }) as Bp[]) {
    const mine: LayoutItem[] = [], theirs: LayoutItem[] = []
    for (const { id } of items) {
      const [was, then, is] = [at(page, bp, id), at(after, bp, id), at(here, bp, id)]
      // Somebody else moved it since, or put it there.
      if (is && (!was || !then || (same(was, then) && !same(then, is)))) theirs.push(is)
      // Both changed it: sized in one window and moved in the other, say.
      else if (is && was && !same(then, is)) { const [a, b, c] = [was, then!, is].map(({ x, y, w, h }) => ({ x, y, w, h })) as [Spot, Spot, Spot]; const both = { ...is, ...blend(a, b, c) }; (SPOT.every((k) => both[k] === was[k]) ? mine : theirs).push(both) }
      else if (was) mine.push(was)
    }
    const out = [...mine]
    for (const c of theirs) out.push(out.some((o) => hits(c, o)) ? { ...c, ...firstFit(out, c.w, c.h, COLS[bp]) } : c)
    layouts[bp] = out
  }
  return { ...page, name: here.name, items, layouts }
}

const NEWER = 'That was changed again since, so it stays as it is now.'
function go(from: 'past' | 'next', to: 'past' | 'next', say: string) {
  const s = useUndo.getState()
  const x = s[from].at(-1)
  if (!x) return
  useUndo.setState({ [from]: s[from].slice(0, -1) })
  if (x.fill) {
    const { place } = x.fill
    const here = partsOf(useContents.getState(), place)
    const back = refill(x.fill, here)
    if (sets(here, back)) { toast(NEWER); return }
    useContents.getState().put(place, back)
    useUndo.setState((q) => ({ [to]: [...q[to], { what: x.what, pages: [], fill: { place, was: here, after: back } }] }))
    toast(`${say}: ${x.what}`)
    return
  }
  const steps = x.pages.flatMap((p) => { const here = find(p.page.id); return here ? [{ here, back: putBack(p, here) }] : [] })
  if (!steps.length) { toast('That page is gone, so there is nothing to put back.'); return }
  if (steps.every((p) => alike(p.here, p.back))) { toast(NEWER); return }
  const l = useLayout.getState()
  // Shows what is being put back, rather than changing something out of sight.
  if (!steps.some((p) => p.here.id === now().id)) {
    const id = steps[0]!.here.id
    const owner = l.profiles.find((p) => p.pages.some((g) => g.id === id))!
    if (l.active !== owner.id) l.setProfile(owner.id)
    if (owner.page !== id) l.setPage(id)
  }
  for (const p of steps) l.putPage(p.back)
  useUndo.setState((q) => ({ [to]: [...q[to], { what: x.what, pages: steps.map((p) => ({ page: p.here, after: p.back })) }] }))
  toast(`${say}: ${x.what}`)
}
export const undo = () => go('past', 'next', 'Undid')
export const redo = () => go('next', 'past', 'Redid')
