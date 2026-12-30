interface Cell { i: string; x: number; y: number; w: number; h: number }
/** A line between grid steps. `at` counts steps, `end` says whether it is the far edge of a card. `from` and `to` are the cells it runs along. `mid` goes through the middle of cards, and `page` through the middle of the page. */
export interface Guide { along: 'x' | 'y'; at: number; end: boolean; from: number; to: number; mid?: true; page?: true }

/** The edges and middles a card shares with others while it is being moved or sized, one line each, as long as the cards it joins. With `cols` also the middle of the page. */
export function guidesFor(all: readonly Cell[], id: string, cols = 0): Guide[] {
  const me = all.find((c) => c.i === id)
  if (!me) return []
  const out: Guide[] = []
  const add = (along: 'x' | 'y', end: boolean, at: number, same: readonly Cell[]) => {
    if (!same.length) return
    const [near, long] = along === 'x' ? (['y', 'h'] as const) : (['x', 'w'] as const)
    const cards = [me, ...same]
    out.push({ along, end, at, from: Math.min(...cards.map((c) => c[near])), to: Math.max(...cards.map((c) => c[near] + c[long])) })
  }
  const rest = all.filter((c) => c.i !== id)
  add('x', false, me.x, rest.filter((c) => c.x === me.x))
  add('x', true, me.x + me.w, rest.filter((c) => c.x + c.w === me.x + me.w))
  add('y', false, me.y, rest.filter((c) => c.y === me.y))
  add('y', true, me.y + me.h, rest.filter((c) => c.y + c.h === me.y + me.h))
  // Cards that share both edges share the middle as well, and need no third line for it.
  const middle = (along: 'x' | 'y') => {
    const [a, long, near, far] = along === 'x' ? (['x', 'w', 'y', 'h'] as const) : (['y', 'h', 'x', 'w'] as const)
    const page = along === 'x' && me.w < cols && me.x * 2 + me.w === cols
    const same = rest.filter((c) => c[a] * 2 + c[long] === me[a] * 2 + me[long] && c[long] !== me[long])
    if (!page && !same.length) return
    const cards = page ? all : [me, ...same]
    out.push({ along, end: false, at: me[a] + me[long] / 2, from: page ? 0 : Math.min(...cards.map((c) => c[near])), to: Math.max(...cards.map((c) => c[near] + c[far])), mid: true, ...(page && { page: true as const }) })
  }
  middle('x'); middle('y')
  return out
}
/** Inside the first distance a held card sits on the line, up to the second it is drawn toward it, and past that it is free. It never jumps. */
const HOLD = 5, REACH = 16
export function pulled(at: number, to: number | null): number {
  const off = to === null ? Infinity : at - to, far = Math.abs(off)
  return far >= REACH ? at : far <= HOLD ? to! : to! + Math.sign(off) * (far - HOLD) * REACH / (REACH - HOLD)
}
