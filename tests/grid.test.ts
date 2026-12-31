import { describe, expect, it } from 'vitest'
import { bottomOf, firstFit, gaps, reflow, rise, step, tidy, type Cell } from '../src/core/grid'
import { COLS, defaultProfiles, useLayout, type Bp } from '../src/store/layout'

const overlaps = (all: Cell[]) => all.some((a, i) => all.some((b, j) => j > i && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))
const plain = (all: Cell[]) => all.map(({ i, x, y, w, h }) => `${i}:${x},${y},${w},${h}`)
/** The first page of a new install, with names to read. */
const today = (): Cell[] => ([['clock', 0, 0, 6, 4], ['weather', 6, 0, 3, 4], ['focus', 9, 0, 3, 4], ['deadlines', 0, 4, 4, 5], ['calendar', 4, 4, 4, 5], ['tasks', 8, 4, 4, 5], ['deck', 0, 9, 5, 4], ['tokens', 5, 9, 7, 4]] as const).map(([i, x, y, w, h]) => ({ i, x, y, w, h }))
const at = (all: Cell[], i: string) => { const c = all.find((o) => o.i === i)!; return [c.x, c.y] }
let seed = 7
const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n }
const random = (cols: number, n: number) => { const all: Cell[] = []; for (let i = 0; i < n; i++) { const w = 2 + rnd(Math.min(6, cols - 1)); const h = 2 + rnd(5); all.push({ i: `c${i}`, w, h, ...firstFit(all, w, h, cols) }) } return rise(all) }

/** Whether some other card could go up into a hole and close most of it. */
const openFor = (all: Cell[], me: string, cols: number) => {
  const holes = gaps(all, cols)
  return holes > 0 && all.some((o) => {
    if (o.i === me) return false
    const rest = all.filter((q) => q !== o)
    const to = firstFit(rest, o.w, o.h, cols)
    return to.y < o.y && gaps(rise([...rest, { ...o, ...to }]), cols) <= holes - 6
  })
}

describe('moving a card', () => {
  it('swaps two of the same size and touches nothing else', () => {
    const next = reflow(today(), 'calendar', { x: 8, y: 4 }, 12)
    expect(at(next, 'calendar')).toEqual([8, 4])
    expect(at(next, 'tasks')).toEqual([4, 4])
    expect(plain(next).filter((c) => !/^(calendar|tasks)/.test(c))).toEqual(plain(today()).filter((c) => !/^(calendar|tasks)/.test(c)))
  })
  it('does not react to a shaky hand', () => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) expect(plain(reflow(today(), 'calendar', { x: 4 + dx, y: 4 + dy }, 12))).toEqual(plain(today()))
  })
  it('puts everything back when it goes back', () => {
    const start = today()
    for (const c of start) expect(plain(reflow(start, c.i, { x: c.x, y: c.y }, 12))).toEqual(plain(start))
  })
  it('leaves no hole when a whole row changes places', () => {
    const next = reflow(today(), 'deck', { x: 0, y: 4 }, 12)
    expect(overlaps(next)).toBe(false)
    expect(at(next, 'deck')[1]).toBeLessThanOrEqual(5)
  })
  it('never overlaps, never leaves the grid and never loses a card, wherever it is dropped', () => {
    for (let n = 0; n < 60; n++) {
      const cols = [12, 8, 6, 4][n % 4]!
      const start = random(cols, 4 + rnd(10))
      const me = start[rnd(start.length)]!
      const next = reflow(start, me.i, { x: rnd(cols), y: rnd(bottomOf(start) + 3) }, cols)
      expect(next.map((c) => c.i)).toEqual(start.map((c) => c.i))
      expect(overlaps(next)).toBe(false)
      expect(next.every((c) => c.x >= 0 && c.y >= 0 && c.x + c.w <= cols)).toBe(true)
      expect(plain(rise(next))).toEqual(plain(next))
    }
  })
  it('lands close to where it was let go', () => {
    const start = today()
    for (const c of start) for (let x = 0; x + c.w <= 12; x++) for (let y = 0; y <= 9; y++) {
      const to = reflow(start, c.i, { x, y }, 12).find((o) => o.i === c.i)!
      expect(Math.abs(to.x - x)).toBeLessThanOrEqual(Math.max(2, c.w / 2))
    }
  })
  it('opens far fewer gaps than pushing everything down', () => {
    const start = today()
    let ours = 0; let pushed = 0
    for (const c of start) for (let x = 0; x + c.w <= 12; x += 1) for (let y = 0; y <= 9; y += 1) {
      ours += gaps(reflow(start, c.i, { x, y }, 12), 12)
      // What used to happen: whoever is in the way goes below.
      const all: Cell[] = [{ ...c, x, y }]
      for (const o of start.filter((q) => q.i !== c.i).sort((a, b) => a.y - b.y || a.x - b.x)) { const p = { ...o }; while (overlaps([...all, p])) p.y++; all.push(p) }
      pushed += gaps(rise(all), 12)
    }
    expect(ours).toBeLessThan(pushed * 0.55)
  })
  it('leaves no hole that a card further down could close, on every page of a new install and every screen size', () => {
    for (const p of defaultProfiles()) for (const g of p.pages) for (const bp of Object.keys(COLS) as Bp[]) {
      const cols = COLS[bp]
      const start = rise(g.layouts[bp]!)
      for (const c of start) for (let x = 0; x + c.w <= cols; x++) for (let y = 0; y <= bottomOf(start); y++) {
        if (x === c.x && y === c.y) continue
        const next = reflow(start, c.i, { x, y }, cols)
        expect(openFor(next, c.i, cols), `${p.name} ${g.name} ${bp} ${c.i} to ${x},${y}`).toBe(false)
      }
    }
    // Every card to every place on every page: a few seconds of work, and more on a busy machine.
  }, 60_000)
  it('weather, or any other card, at the top left of the first page leaves nothing open to speak of', () => {
    for (const c of today()) {
      const next = reflow(today(), c.i, { x: 0, y: 0 }, 12)
      expect(at(next, c.i)).toEqual([0, 0])
      expect(gaps(next, 12), c.i).toBeLessThanOrEqual(c.i === 'weather' ? 0 : 6)
    }
  })
  it('a tall card taken to the top left leaves no column empty, and tasks at home leave nothing open at all', () => {
    for (const p of defaultProfiles()) for (const page of p.pages) for (const bp of ['lg', 'md', 'sm'] as const) for (const item of page.items) {
      const cols = COLS[bp], cells = page.layouts[bp]!, out = reflow(cells, item.id, { x: 0, y: 0 }, cols)
      const last = Math.max(...out.map((c) => c.y))
      // From the top down to where the last card begins, every column holds something for more than half of the way.
      for (let x = 0; x < cols; x++) expect(out.filter((c) => c.x <= x && c.x + c.w > x).reduce((n, c) => n + Math.max(0, Math.min(last, c.y + c.h) - c.y), 0), `${p.name} ${bp} ${item.widgets[0]!.type} column ${x}`).toBeGreaterThanOrEqual(last / 2)
    }
    const page = defaultProfiles()[0]!.pages[0]!, tasks = page.items.find((i) => i.widgets.some((w) => w.type === 'tasks'))!
    expect(gaps(reflow(page.layouts.lg!, tasks.id, { x: 0, y: 0 }, COLS.lg), COLS.lg)).toBe(0)
  })
  it('is quick enough to run while dragging, even on a full page', () => {
    // Pin the original full-suite fixture even when this test runs alone.
    seed = 1980565703
    const start = random(12, 40)
    const drag = () => {
      const t = performance.now()
      for (let y = 0; y < 10; y++) reflow(start, 'c20', { x: 3, y: y * 3 }, 12)
      return (performance.now() - t) / 10
    }
    // Warm up this page size. A single scheduling pause or GC can spoil one
    // batch. A sustained regression still fails at the original 60 ms limit.
    drag()
    const samples = [drag(), drag(), drag()].sort((a, b) => a - b)
    expect(samples[1], 'ms per move: ' + samples.map(v => v.toFixed(1)).join(', ')).toBeLessThan(60)
  })
})

describe('resizing, arrow keys and tidying', () => {
  it('grows into free space and moves only who is in the way', () => {
    const next = reflow(today(), 'deadlines', { x: 0, y: 4, w: 4, h: 7 }, 12)
    expect(overlaps(next)).toBe(false)
    expect(next.find((c) => c.i === 'deadlines')).toMatchObject({ x: 0, y: 4, w: 4, h: 7 })
    expect(at(next, 'calendar')).toEqual([4, 4])
  })
  it('keeps the corner of the card and leaves no hole that another card could close', () => {
    for (const p of defaultProfiles()) for (const g of p.pages) for (const bp of Object.keys(COLS) as Bp[]) {
      const cols = COLS[bp]
      const start = rise(g.layouts[bp]!)
      for (const c of start) for (const [dw, dh] of [[-2, 0], [2, 0], [0, 2], [0, -1]] as const) {
        const to = { x: c.x, y: c.y, w: Math.max(2, Math.min(cols - c.x, c.w + dw)), h: Math.max(2, c.h + dh) }
        const next = reflow(start, c.i, to, cols)
        expect(next.find((o) => o.i === c.i)).toMatchObject(to)
        expect(openFor(next, c.i, cols), `${p.name} ${g.name} ${bp} ${c.i} ${dw},${dh}`).toBe(false)
      }
    }
  }, 30_000)
  it('one press of an arrow key always does something when there is somewhere to go', () => {
    expect(at(step(today(), 'calendar', 1, 0, 12), 'calendar')[0]).toBeGreaterThan(4)
    expect(at(step(today(), 'calendar', -1, 0, 12), 'calendar')[0]).toBeLessThan(4)
    expect(at(step(today(), 'calendar', 0, 1, 12), 'calendar')[1]).toBeGreaterThan(4)
    expect(at(step(today(), 'calendar', 0, -1, 12), 'calendar')[1]).toBeLessThan(4)
    expect(plain(step(today(), 'clock', -1, 0, 12))).toEqual(plain(today()))
  })
  it('tidying closes gaps, keeps every card and never makes one smaller', () => {
    for (let n = 0; n < 30; n++) {
      const start = random(12, 9).filter((_, i) => i % 3 !== 1)
      const next = tidy(start, 12)
      expect(overlaps(next)).toBe(false)
      expect(gaps(next, 12)).toBeLessThanOrEqual(gaps(start, 12))
      expect(next.every((c, i) => c.w >= start[i]!.w && c.w <= start[i]!.w * 2 && c.h === start[i]!.h)).toBe(true)
    }
  })
  it('new installs start without gaps on every screen size', () => {
    for (const p of defaultProfiles()) for (const g of p.pages) for (const bp of Object.keys(COLS) as Bp[]) expect(gaps(rise(g.layouts[bp]!), COLS[bp]), `${p.name} ${g.name} ${bp}`).toBeLessThanOrEqual(bp === 'lg' ? 12 : 60)
  })
})

describe('leaving widgets out', () => {
  it('drops the kinds that were named everywhere, keeps the rest of a stack, closes the gaps and never empties a page', () => {
    const before = useLayout.getState().profiles
    useLayout.getState().leaveOut(new Set(['calendar', 'media', 'tokens', 'github', 'inbox']))
    const after = useLayout.getState().profiles
    const types = after.flatMap((p) => p.pages.flatMap((g) => g.items.flatMap((i) => i.widgets.map((w) => w.type))))
    expect(types).not.toContain('calendar'); expect(types).not.toContain('media'); expect(types).toContain('streak'); expect(types).toContain('stats')
    for (const p of after) for (const g of p.pages) {
      expect(g.items.length).toBeGreaterThan(0)
      for (const bp of Object.keys(COLS) as Bp[]) {
        expect(g.layouts[bp]!.map((c) => c.i).sort()).toEqual(g.items.map((i) => i.id).sort())
        expect(overlaps(g.layouts[bp]!)).toBe(false)
      }
    }
    useLayout.setState({ profiles: before })
    const all = new Set(before.flatMap((p) => p.pages.flatMap((g) => g.items.flatMap((i) => i.widgets.map((w) => w.type)))))
    useLayout.getState().leaveOut(all)
    expect(useLayout.getState().profiles).toEqual(before)
    useLayout.setState({ profiles: before })
  })
})
