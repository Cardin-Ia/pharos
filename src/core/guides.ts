interface Cell { i: string; x: number; y: number; w: number; h: number }
/** A line between grid steps. `at` counts steps, `end` says whether it is the far edge of a card. `from` and `to` are the cells it runs along. */
export interface Guide { along: 'x' | 'y'; at: number; end: boolean; from: number; to: number }

/** The edges a card shares with others while it is being moved or sized, one line each, as long as the cards it joins. */
export function guidesFor(all: readonly Cell[], id: string): Guide[] {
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
  return out
}
