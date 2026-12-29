import type { LayoutItem } from 'react-grid-layout'
import { create } from 'zustand'
import { firstFit } from '../core/grid'
import { activePage, COLS, useLayout, type Bp, type Layouts, type Page } from './layout'
import { toast } from './ui'

/** Steps back through changes to where widgets are. It lasts until the app closes. */
interface Step { /** How it was. */ page: Page; /** What the change left behind, to tell it from what other windows did since. */ after: Page }
interface Past { what: string; pages: Step[] }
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

/** The page as it was, still with what another window put on it since, and without what it took away. */
export function putBack({ page, after }: Step, here: Page): Page {
  const ids = (p: Page) => new Set(p.items.map((x) => x.id))
  const [mine, now, old] = [ids(after), ids(here), ids(page)]
  const items = page.items.filter((x) => now.has(x.id) || !mine.has(x.id))
  const seen = new Set(items.flatMap((x) => x.widgets.map((w) => w.id)))
  const theirs = here.items.filter((x) => !mine.has(x.id) && !old.has(x.id) && !x.widgets.some((w) => seen.has(w.id)))
  const stay = ids({ ...page, items })
  const layouts: Layouts = {}
  for (const bp of Object.keys({ ...page.layouts, ...here.layouts }) as Bp[]) {
    const out: LayoutItem[] = (page.layouts[bp] ?? []).filter((c) => stay.has(c.i))
    for (const t of theirs) { const c = here.layouts[bp]?.find((q) => q.i === t.id); if (c) out.push({ ...c, ...firstFit(out, c.w, c.h, COLS[bp]) }) }
    layouts[bp] = out
  }
  return { ...page, name: here.name, items: [...items, ...theirs], layouts }
}

function go(from: 'past' | 'next', to: 'past' | 'next', say: string) {
  const s = useUndo.getState()
  const x = s[from].at(-1)
  if (!x) return
  useUndo.setState({ [from]: s[from].slice(0, -1) })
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
