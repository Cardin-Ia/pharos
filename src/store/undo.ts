import { create } from 'zustand'
import { activePage, useLayout, type Page } from './layout'
import { toast } from './ui'

/** Steps back through changes to where widgets are. It lasts until the app closes. */
interface Past { what: string; page: Page }
export const useUndo = create<{ past: Past[]; next: Past[] }>(() => ({ past: [], next: [] }))
const MOST = 40

const now = () => activePage(useLayout.getState())
/** Runs a change to the page and remembers how it was before, unless nothing came of it. */
export function change(what: string, fn: () => void, before = now()) {
  fn()
  const after = useLayout.getState().profiles.flatMap((p) => p.pages).find((p) => p.id === before.id)
  if (!after || JSON.stringify([after.items, after.layouts]) === JSON.stringify([before.items, before.layouts])) return
  useUndo.setState((s) => ({ past: [...s.past, { what, page: before }].slice(-MOST), next: [] }))
}

function go(from: 'past' | 'next', to: 'past' | 'next', say: string) {
  const s = useUndo.getState()
  const x = s[from].at(-1)
  if (!x) return
  const l = useLayout.getState()
  const owner = l.profiles.find((p) => p.pages.some((g) => g.id === x.page.id))
  useUndo.setState({ [from]: s[from].slice(0, -1) })
  if (!owner) { toast('That page is gone, so there is nothing to put back.'); return }
  // Shows what is being put back, rather than changing something out of sight.
  if (l.active !== owner.id) l.setProfile(owner.id)
  if (owner.page !== x.page.id) l.setPage(x.page.id)
  const was = now()
  l.putPage({ ...x.page, name: was.name })
  useUndo.setState((q) => ({ [to]: [...q[to], { what: x.what, page: was }] }))
  toast(`${say}: ${x.what}`)
}
export const undo = () => go('past', 'next', 'Undid')
export const redo = () => go('next', 'past', 'Redid')
