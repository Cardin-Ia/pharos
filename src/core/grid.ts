/** Where a card sits, in columns and rows. */
export interface Cell { i: string; x: number; y: number; w: number; h: number }

const hit = (a: Cell, b: Cell) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const clear = (c: Cell, all: Cell[]) => !all.some((o) => o.i !== c.i && hit(c, o))
const reading = (a: Cell, b: Cell) => a.y - b.y || a.x - b.x
export const bottomOf = (all: Cell[]) => all.reduce((m, c) => Math.max(m, c.y + c.h), 0)

/** Lets every card rise until something is above it. */
export function rise<T extends Cell>(all: T[]): T[] {
  const done: T[] = []
  for (const c of [...all].sort(reading)) {
    let y = c.y
    while (y > 0 && clear({ ...c, y: y - 1 }, done)) y--
    // Two cards may have been saved on top of each other. The later one goes below.
    while (!clear({ ...c, y }, done)) y++
    done.push({ ...c, y })
  }
  return all.map((c) => done.find((d) => d.i === c.i)!)
}

/** The highest free place that fits, furthest left. */
export function firstFit(all: Cell[], w: number, h: number, cols: number): { x: number; y: number } {
  for (let y = 0; ; y++) for (let x = 0; x + w <= cols; x++) if (clear({ i: '', x, y, w, h }, all)) return { x, y }
}

/** Empty cells that have a card below them or beside them on the right: the gaps an eye notices. */
export function gaps(all: Cell[], cols: number): number {
  const rows = bottomOf(all)
  const full = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false))
  for (const c of all) for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < Math.min(cols, c.x + c.w); x++) full[y]![x] = true
  let n = 0
  const below = new Array<boolean>(cols).fill(false)
  for (let y = rows - 1; y >= 0; y--) for (let x = 0; x < cols; x++) { if (full[y]![x]) below[x] = true; else if (below[x]) n++ }
  return n
}

/** One way to seat everyone when `me` sits at a given place: the rest stays put, slips into the space `me` left, or moves down. */
function seat(rest: Cell[], me: Cell, from: Cell, fill: boolean): Cell[] {
  const placed: Cell[] = [me]
  const still = rest.filter((c) => !hit(c, me))
  const inHole = (c: Cell, all: Cell[]) => {
    let best: Cell | null = null
    for (let x = from.x; x + c.w <= from.x + from.w; x++) for (let y = from.y; y + c.h <= from.y + Math.max(from.h, c.h); y++) {
      const at = { ...c, x, y }
      if (clear(at, all) && (!best || Math.abs(x - c.x) + Math.abs(y - c.y) < Math.abs(best.x - c.x) + Math.abs(best.y - c.y))) best = at
    }
    return best
  }
  for (const c of [...rest].sort(reading)) {
    if (clear(c, placed)) { placed.push(c); continue }
    const waiting = still.filter((o) => o.i !== c.i && !placed.some((p) => p.i === o.i))
    const at = inHole(c, [...placed, ...waiting])
    if (at) { placed.push(at); continue }
    let y = c.y
    while (!clear({ ...c, y }, placed)) y++
    placed.push({ ...c, y })
  }
  let out = rise(placed)
  // The next card below that fits the space `me` left moves up into it, and the one after that into the space it left.
  let hole = from
  for (let n = 0; fill && n < 3; n++) {
    const next = out.filter((c) => c.i !== me.i && c.y >= hole.y + 1 && c.w <= hole.w && c.w * 2 > hole.w).sort(reading)
      .map((c) => ({ c, to: spot(c, hole, out) })).find((x) => x.to)
    if (!next) break
    out = rise(out.map((c) => (c.i === next.c.i ? next.to! : c)))
    hole = next.c
  }
  return out
}
function spot(c: Cell, hole: Cell, all: Cell[]): Cell | null {
  for (let x = hole.x; x + c.w <= hole.x + hole.w; x++) { const at = { ...c, x, y: hole.y }; if (clear(at, all)) return at }
  return null
}

const gone = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y)

/**
 * The whole page when one card is taken to a new place or size. It always starts from how things stood when the card
 * was picked up, so passing over others leaves no trace, and going back puts everything back.
 *
 * It looks at a few places close to the pointer, such as in line with a neighbour, and takes the one that asks the
 * least of everybody: near the pointer, few others moved, no holes.
 */
export function reflow<T extends Cell>(start: T[], id: string, to: { x: number; y: number; w?: number; h?: number }, cols: number): T[] {
  const from = start.find((c) => c.i === id)
  if (!from) return start
  const w = Math.min(cols, Math.max(1, to.w ?? from.w))
  const h = Math.max(1, to.h ?? from.h)
  const x = Math.min(cols - w, Math.max(0, to.x))
  const y = Math.max(0, to.y)
  const sized = w !== from.w || h !== from.h
  const same = x === from.x && y === from.y && !sized
  const rest = start.filter((c) => c.i !== id)
  const seats = new Map<string, Cell>()
  const offer = (px: number, py: number) => {
    const at = { i: id, w, h, x: Math.min(cols - w, Math.max(0, px)), y: Math.max(0, py) }
    if (Math.abs(at.x - x) <= Math.max(2, w / 2) && Math.abs(at.y - y) <= Math.max(2, h / 2)) seats.set(`${at.x},${at.y}`, at)
  }
  offer(x, y)
  // Resizing keeps the corner that is not being pulled where it is.
  if (!sized) {
    const xs = new Set([x, from.x])
    const ys = new Set([y, from.y])
    for (const c of rest) {
      if (c.y > y + h + 2 || c.y + c.h < y - 2) continue
      for (const v of [c.x, c.x + c.w, c.x - w, c.x + c.w - w]) xs.add(v)
      for (const v of [c.y, c.y + c.h]) ys.add(v)
    }
    for (const px of xs) for (const py of ys) offer(px, py)
  }
  let best: { all: Cell[]; cost: number } | null = null
  for (const me of same ? [{ ...from, i: id }] : seats.values()) for (const fill of sized ? [false] : [false, true]) {
    const all = seat(rest, me, from, fill)
    const end = all.find((c) => c.i === id)!
    const moved = rest.reduce((n, c) => { const d = gone(c, all.find((o) => o.i === c.i)!); return n + (d ? 0.6 + d * 0.22 : 0) }, 0)
    // Where the pointer is counts most, and where the card ends up after rising counts nearly as much.
    const cost = gone(me, { ...me, x, y }) * 0.9 + Math.max(0, me.y - end.y) * 0.15 + moved + gaps(all, cols) * 0.14
    if (!best || cost < best.cost - 1e-9) best = { all, cost }
  }
  return start.map((c) => ({ ...c, ...best!.all.find((o) => o.i === c.i)! }))
}

/** Closes gaps: cards move up into free space, and grow, to twice their width at most, where a row has room left. Never worse than it was. */
export function tidy<T extends Cell>(all: T[], cols: number): T[] {
  const pack = (order: Cell[]) => {
    const done: Cell[] = []
    for (const c of order) { const w = Math.min(cols, c.w); done.push({ ...c, w, ...firstFit(done, w, c.h, cols) }) }
    return rise(done)
  }
  const grow = (out: Cell[]) => {
    for (const c of [...out].sort(reading)) {
      const me = out.find((o) => o.i === c.i)!
      const most = c.w * 2
      while (me.x + me.w < cols && me.w < most && clear({ ...me, w: me.w + 1 }, out)) me.w++
    }
    return out
  }
  const inOrder = [...all].sort(reading)
  const tries = [pack(inOrder), pack([...inOrder].sort((a, b) => b.h - a.h)), rise(all.map((c) => ({ ...c })))].map(grow)
  const out = tries.reduce((a, b) => (gaps(b, cols) < gaps(a, cols) ? b : a))
  return all.map((c) => ({ ...c, ...out.find((o) => o.i === c.i)! }))
}

/** What the arrow keys do: the first step in that direction that changes something. */
export function step<T extends Cell>(all: T[], id: string, dx: number, dy: number, cols: number): T[] {
  const me = all.find((c) => c.i === id)
  if (!me) return all
  for (let n = 1; n <= (dx ? cols : bottomOf(all)); n++) {
    const next = reflow(all, id, { x: me.x + dx * n, y: me.y + dy * n }, cols)
    const at = next.find((c) => c.i === id)!
    if ((at.x - me.x) * dx > 0 || (at.y - me.y) * dy > 0) return next
  }
  return all
}
