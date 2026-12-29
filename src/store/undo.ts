import type { LayoutItem } from 'react-grid-layout'
import { create } from 'zustand'
import { firstFit } from '../core/grid'
import { partsOf, useContents, type Part, type Place } from './contents'
import { activePage, COLS, useLayout, type Bp, type Layouts, type Page } from './layout'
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
/** Takes one change to a mode back. Parts another window added, took away or set up since stay as they are there. */
export function refill({ was, after }: Fill, here: Part[]): Part[] {
  const by = (l: Part[]) => new Map(l.map((x) => [x.id, x]))
  const [old, left, now] = [by(was), by(after), by(here)]
  const out = was.filter((x) => now.has(x.id) || !left.has(x.id)).map((x) => { const [then, is] = [left.get(x.id), now.get(x.id)]; return is && same(then, x) ? is : x })
  // What is new since then goes where it stands now, behind the one before it.
  here.forEach((x, i) => { if (old.has(x.id) || left.has(x.id)) return; const before = out.findIndex((y) => y.id === here[i - 1]?.id); out.splice(before < 0 && i ? out.length : before + 1, 0, x) })
  return out
}

const inside = (p: Page) => new Map(p.items.flatMap((x) => x.widgets.map((w) => [w.id, x.id] as const)))
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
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
    // Not touched by the change: it stays where it is now, or gone. Taken away by somebody else since: it stays gone.
    const to = was === then ? is : then !== undefined && is === undefined ? undefined : was
    if (to !== undefined) home.set(id, to)
  }
  const widget = new Map([...page.items, ...here.items].flatMap((x) => x.widgets.map((w) => [w.id, w] as const)))
  const all = (p: Page) => new Map(p.items.flatMap((x) => x.widgets.map((w) => [w.id, w] as const)))
  const [oldW, leftW] = [all(page), all(after)]
  // `widget` has the newest settings. They only go back when the change was what set them.
  for (const [id, w] of oldW) if (!same(w.set, leftW.get(id)?.set) || !now.has(id)) widget.set(id, w)

  const boxes = [...page.items, ...here.items.filter((x) => !page.items.some((o) => o.id === x.id))]
  const order = [...old.keys(), ...now.keys()].filter((id, i, l) => l.indexOf(id) === i)
  const items = boxes.flatMap((x) => {
    const widgets = order.filter((id) => home.get(id) === x.id).map((id) => widget.get(id)!)
    if (!widgets.length) return []
    const is = here.items.find((o) => o.id === x.id)
    const front = widgets.findIndex((w) => w.id === (is ?? x).widgets[(is ?? x).active]?.id)
    // Shown on a phone or not: the same rule again.
    const [was, then] = [page, after].map((p) => p.items.find((o) => o.id === x.id)?.on)
    const { on: _, ...rest } = x
    const on = is && was === then ? is.on : was ?? (is && !page.items.some((o) => o.id === x.id) ? is.on : undefined)
    return [{ ...rest, ...(on && { on }), widgets, active: Math.max(0, front) }]
  })
  const layouts: Layouts = {}
  for (const bp of Object.keys({ ...page.layouts, ...here.layouts }) as Bp[]) {
    const mine: LayoutItem[] = [], theirs: LayoutItem[] = []
    for (const { id } of items) {
      const [was, then, is] = [at(page, bp, id), at(after, bp, id), at(here, bp, id)]
      // Somebody else moved it since, or put it there.
      if (is && (!was || (same(was, then) && !same(then, is)))) theirs.push(is)
      else if (was) mine.push(was)
    }
    const out = [...mine]
    for (const c of theirs) out.push(out.some((o) => hits(c, o)) ? { ...c, ...firstFit(out, c.w, c.h, COLS[bp]) } : c)
    layouts[bp] = out
  }
  return { ...page, name: here.name, items, layouts }
}

function go(from: 'past' | 'next', to: 'past' | 'next', say: string) {
  const s = useUndo.getState()
  const x = s[from].at(-1)
  if (!x) return
  useUndo.setState({ [from]: s[from].slice(0, -1) })
  if (x.fill) {
    const { place } = x.fill
    const here = partsOf(useContents.getState(), place)
    const back = refill(x.fill, here)
    useContents.getState().put(place, back)
    useUndo.setState((q) => ({ [to]: [...q[to], { what: x.what, pages: [], fill: { place, was: here, after: back } }] }))
    toast(`${say}: ${x.what}`)
    return
  }
  const steps = x.pages.flatMap((p) => { const here = find(p.page.id); return here ? [{ here, back: putBack(p, here) }] : [] })
  if (!steps.length) { toast('That page is gone, so there is nothing to put back.'); return }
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
