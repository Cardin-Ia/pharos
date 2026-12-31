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
  // One number for each row, with a bit for each column that is taken.
  const rows = new Int32Array(bottomOf(all) + h + 1)
  for (const c of all) for (let y = Math.max(0, c.y), bits = ((1 << c.w) - 1) << c.x; y < c.y + c.h; y++) rows[y]! |= bits
  for (let y = 0; ; y++) {
    let taken = 0
    for (let k = y; k < y + h && k < rows.length; k++) taken |= rows[k]!
    for (let x = 0, bits = (1 << w) - 1; x + w <= cols; x++, bits <<= 1) if (!(taken & bits)) return { x, y }
  }
}

/** Where the lowest card begins. The space next to that one is the end of the page. */
const lastTop = (all: Cell[]) => all.reduce((m, c) => Math.max(m, c.y), 0)
/** Empty cells that have a card below them, and those above where the last card begins: a column that stays empty is a gap too. */
export function gaps(all: Cell[], cols: number): number {
  const rows = bottomOf(all)
  const full = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false))
  for (const c of all) for (let y = c.y; y < c.y + c.h; y++) for (let x = c.x; x < Math.min(cols, c.x + c.w); x++) full[y]![x] = true
  let n = 0
  const last = lastTop(all)
  const below = new Array<boolean>(cols).fill(false)
  for (let y = rows - 1; y >= 0; y--) for (let x = 0; x < cols; x++) { if (full[y]![x]) below[x] = true; else if (below[x] || y < last) n++ }
  return n
}

/** One way to seat everyone when `me` sits at a given place: the rest stays put, slips into the space `me` left, or moves down. */
function seat(rest: Cell[], me: Cell, from: Cell, fill: boolean): Cell[] {
  const placed: Cell[] = [me]
  const still = rest.filter((c) => !hit(c, me))
  const placedIds = new Set<string>()
  const inHole = (c: Cell, all: Cell[]) => {
    let best: Cell | null = null
    for (let x = from.x; x + c.w <= from.x + from.w; x++) for (let y = from.y; y + c.h <= from.y + Math.max(from.h, c.h); y++) {
      const at = { ...c, x, y }
      if (clear(at, all) && (!best || Math.abs(x - c.x) + Math.abs(y - c.y) < Math.abs(best.x - c.x) + Math.abs(best.y - c.y))) best = at
    }
    return best
  }
  for (const c of [...rest].sort(reading)) {
    placedIds.add(c.i)
    if (clear(c, placed)) { placed.push(c); continue }
    const at = c.w <= from.w && inHole(c, [...placed, ...still.filter(o => !placedIds.has(o.i))])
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
/** What an empty cell in the middle of the page costs, next to moving a card about. A hole is worse than two cards that move, and with one that is resized there is no pointer to stay close to. */
const HOLE = { move: 1.2, size: 4 }

/**
 * Lets cards change places, sideways too, until no hole is left that one of them could close. The page is a row of cards
 * dropped in from below, one after another, each at its own column. So a new place in the row is a new page, and working
 * one out takes no more than adding up. The card `id` is wanted at `to`, and may be `slack` columns off.
 */
function close(all: Cell[], id: string, to: { x: number; y: number }, slack: number, hole: number, start: Map<string, Cell>, cols: number): { all: Cell[]; cost: number } {
  // Kept as plain numbers by card, because this runs for every place a card is dragged over.
  const n = all.length, row = Int32Array.from([...all.keys()].sort((a, b) => reading(all[a]!, all[b]!)))
  const W = Int32Array.from(all, (c) => c.w), H = Int32Array.from(all, (c) => c.h), X = Int32Array.from(all, (c) => c.x)
  const FX = Int32Array.from(all, (c) => start.get(c.i)!.x), FY = Int32Array.from(all, (c) => start.get(c.i)!.y)
  const me = all.findIndex((c) => c.i === id)
  /** Drops one card onto the page, and says what that costs. */
  let at = 0
  const drop = (tops: Int32Array, c: number, x: number) => {
    const end = x + W[c]!
    let y = 0, sum = 0
    for (let k = x; k < end; k++) { const v = tops[k]!; sum += v; if (v > y) y = v }
    const cost = (y * W[c]! - sum) * hole, floor = y + H[c]!
    at = y
    for (let k = x; k < end; k++) tops[k] = floor
    // Being pushed down, away from the pointer, is a little worse than rising, which every card does. While it is resized its corner stays.
    if (c === me) return cost + Math.abs(x - to.x) * 0.9 + Math.abs(y - to.y) * (!slack ? 50 : y > to.y ? 2 : 1.6)
    const d = Math.abs(x - FX[c]!) + Math.abs(y - FY[c]!)
    return d ? cost + 0.6 + d * 0.22 : cost
  }
  /** What is still open above where the last card begins, once all of them are down. */
  const open = (tops: Int32Array, last: number) => { let n = 0; for (let k = 0; k < cols; k++) if (tops[k]! < last) n += last - tops[k]!; return n * hole }
  const tops = new Int32Array(cols), after = new Int32Array(cols)
  // Prefixes are shared by every horizontal position of the card being tried.
  const heights = Array.from({ length: n }, () => new Int32Array(cols))
  const costs = new Float64Array(n), depths = new Int32Array(n)
  let best = 0, low = 0
  for (const c of row) { best += drop(tops, c, X[c]!); low = Math.max(low, at) }
  best += open(tops, low)
  for (let pass = 0, better = true; better && pass < 4; pass++) {
    better = false
    for (const c of row.slice().reverse()) {
      const k = row.indexOf(c), w = W[c]!
      // Only columns that line up with somebody, or with the side of the page, can close anything.
      const xs = new Set([X[c]!])
      const line = (e: number) => { for (const x of [e, e - w]) if (x >= 0 && x + w <= cols && (c !== me || Math.abs(x - to.x) <= slack)) xs.add(x) }
      line(0); line(cols); line(to.x)
      for (let o = 0; o < n; o++) if (o !== c) { line(X[o]!); line(X[o]! + W[o]!) }
      row.copyWithin(k, k + 1)
      let nextX = X[c]!, nextAt = k
      for (let q = 1; q < n; q++) {
        const prior = row[q - 1]!, h = heights[q]!
        h.set(heights[q - 1]!)
        costs[q] = costs[q - 1]! + drop(h, prior, X[prior]!)
        depths[q] = Math.max(depths[q - 1]!, at)
      }
      for (const x of xs) {
        for (let to = 0; to < n && costs[to]! < best; to++) {
          // Passing a card in disjoint columns changes neither landing height
          // nor cost. Keep the first of those equivalent insertion points.
          const previous = row[to - 1]
          if (previous !== undefined && (X[previous]! >= x + w || x >= X[previous]! + W[previous]!)) continue
          after.set(heights[to]!)
          let v = costs[to]! + drop(after, c, x), last = Math.max(depths[to]!, at)
          for (let q = to; q < n - 1 && v < best; q++) { v += drop(after, row[q]!, X[row[q]!]!); if (at > last) last = at }
          if (v < best) v += open(after, last)
          if (v < best - 1e-9) { best = v; nextX = x; nextAt = to; better = true }
        }
      }
      row.copyWithin(nextAt + 1, nextAt, n - 1)
      row[nextAt] = c; X[c] = nextX
    }
  }
  tops.fill(0)
  return { cost: best, all: Array.from(row, (k) => { const c = { ...all[k]!, x: X[k]! }, y = Math.max(...tops.subarray(c.x, c.x + c.w)); tops.fill(y + c.h, c.x, c.x + c.w); return { ...c, y } }) }
}

/** Fits all the others around one card, from the top down, leaving as few cells empty as it can. */
function puzzle(me: Cell, others: Cell[], cols: number): Cell[] {
  const tops = new Array<number>(cols).fill(0), left = [...others], out: Cell[] = []
  let waiting = true
  const put = (c: Cell, x: number) => { const y = Math.max(...tops.slice(x, x + c.w)); tops.fill(y + c.h, x, x + c.w); out.push({ ...c, x, y }) }
  while (left.length || waiting) {
    const y = Math.min(...tops), x = tops.indexOf(y)
    let end = x
    while (end < cols && tops[end] === y) end++
    if (waiting && (y >= me.y || !left.length)) { put(me, me.x); waiting = false; continue }
    // One that leaves nothing beside it is best, then the widest. Those that were higher up come first.
    const fits = left.filter((c) => c.w <= end - x)
    const rest = (c: Cell) => { const r = end - x - c.w; return r === 0 ? 0 : left.some((o) => o !== c && o.w <= r) ? 1 : 2 + r }
    const next = fits.reduce<Cell | null>((a, c) => (!a || rest(c) < rest(a) ? c : a), null)
    if (next) { left.splice(left.indexOf(next), 1); put(next, x) } else if (end - x === cols) { const c = left.shift()!; put({ ...c, w: Math.min(cols, c.w) }, 0) } else tops.fill(Math.min(x ? tops[x - 1]! : Infinity, end < cols ? tops[end]! : Infinity), x, end)
  }
  return out
}

/**
 * The whole page when one card is taken to a new place or size. It always starts from how things stood when the card
 * was picked up, so passing over others leaves no trace, and going back puts everything back.
 *
 * It looks at a few places close to the pointer, such as in line with a neighbour, and takes the one that asks the
 * least of everybody: near the pointer, few others moved. Then the others close up, so that no hole is left behind.
 */
export function reflow<T extends Cell>(start: T[], id: string, to: { x: number; y: number; w?: number; h?: number }, cols: number): T[] {
  const from = start.find((c) => c.i === id)
  if (!from) return start
  const w = Math.min(cols, Math.max(1, to.w ?? from.w))
  const h = Math.max(1, to.h ?? from.h)
  const x = Math.min(cols - w, Math.max(0, to.x))
  const y = Math.max(0, to.y)
  const sized = w !== from.w || h !== from.h
  if (x === from.x && y === from.y && !sized) return start.map((c) => ({ ...c }))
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
  const was = new Map<string, Cell>(start.map((c) => [c.i, c]))
  const hole = sized ? HOLE.size : HOLE.move
  const low = Math.min(y, bottomOf(rest))
  const tries: { all: Cell[]; cost: number }[] = []
  const attempt = (all: Cell[]) => {
    const end = all.find((c) => c.i === id)!
    const moved = rest.reduce((n, c) => { const d = gone(c, all.find((o) => o.i === c.i)!); return n + (d ? 0.6 + d * 0.22 : 0) }, 0)
    tries.push({ all, cost: Math.abs(end.x - x) * 0.9 + Math.abs(end.y - low) * 1.6 + moved + gaps(all, cols) * hole })
  }
  const inOrder = [...rest].sort(reading)
  for (const me of seats.values()) {
    attempt(seat(rest, me, from, false))
    if (!sized) attempt(seat(rest, me, from, true))
    if (start.length > 24 && (me.x !== x || me.y !== y)) continue
    // Everybody lines up again around the card, in the order they were in.
    const fresh: Cell[] = [{ ...me, y: Math.min(me.y, low) }]
    for (const c of inOrder) fresh.push({ ...c, ...(clear(c, fresh) ? {} : firstFit(fresh, c.w, c.h, cols)) })
    attempt(rise(fresh))
  }
  // Or its whole row changes places with the row it is taken to.
  if (!sized && y !== from.y && Math.abs(x - from.x) <= Math.max(2, w / 2)) {
    const mine = (c: Cell) => c.i === id || (c.y >= from.y && c.y < from.y + from.h)
    const rank = (c: Cell) => (y > from.y ? (mine(c) ? 2 : c.y <= y ? 1 : 3) : mine(c) ? 1 : c.y + c.h <= y ? 0 : 2)
    const row = [...rest, { ...from, i: id }].sort((a, b) => rank(a) - rank(b) || reading(a, b))
    const tops = new Array<number>(cols).fill(0)
    attempt(row.map((c) => { const top = Math.max(...tops.slice(c.x, c.x + c.w)); tops.fill(top + c.h, c.x, c.x + c.w); return { ...c, y: top } }))
  }
  if (!sized) {
    // Its row comes along when it goes to the other side as well, and lines up beside it.
    const at: Cell = { i: id, w, h, x, y: low }
    const row = inOrder.filter((c) => c.y < from.y + from.h && c.y + c.h > from.y)
    for (const order of [[...row, ...inOrder.filter((c) => !row.includes(c))], inOrder]) {
      const out: Cell[] = [at]
      for (const c of order) out.push({ ...c, ...firstFit(out, c.w, c.h, cols) })
      attempt(rise(out))
    }
    // Or everybody is fitted around it like a puzzle: the lowest opening gets the card that fills it best.
    attempt(puzzle(at, inOrder, cols))
  }
  // Closing up is looked at from the best ways to begin.
  let best: { all: Cell[]; cost: number } | null = null
  const slack = sized ? 0 : Math.max(2, w / 2)
  for (const t of tries.sort((a, b) => a.cost - b.cost).slice(0, start.length > 24 ? 1 : 4)) {
    const done = close(t.all, id, { x, y: low }, slack, hole, was, cols)
    if (!best || done.cost < best.cost - 1e-9) best = done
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
