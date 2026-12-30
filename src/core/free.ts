import type { Cell } from './grid'

/** The horizontal edges are shares of the board. The vertical edges stay in pixels. */
export interface FreeBox { left: number; right: number; top: number; height: number }
export type Positions = Partial<Record<'lg' | 'md' | 'sm', FreeBox>>

export function readPositions(input: unknown): Positions | undefined {
  if (!input || typeof input !== 'object') return
  const out: Positions = {}
  for (const bp of ['lg', 'md', 'sm'] as const) {
    const box = (input as Positions)[bp]
    if (!box) continue
    const { left, right, top, height } = box
    if (![left, right, top, height].every(Number.isFinite)) continue
    if (left < 0 || right > 1 || left >= right || top < 0 || top > 2000000 || height < 1 || height > 40000) continue
    out[bp] = { left, right, top: Math.round(top), height: Math.round(height) }
  }
  return Object.keys(out).length ? out : undefined
}

export function remember(c: Cell, width: number): FreeBox {
  return { left: c.x / width, right: (c.x + c.w) / width, top: c.y, height: c.h }
}

export function fit<T extends Cell>(c: T, width: number): T {
  const w = Math.min(width, Math.max(120, c.w))
  const h = Math.max(60, Math.min(40000, c.h))
  return { ...c, w, h, x: Math.min(width - w, Math.max(0, c.x)), y: Math.min(2000000, Math.max(0, c.y)) }
}

export function pixels(c: Cell, box: FreeBox | undefined, width: number, columns: number, row: number, gap: number) {
  const pitch = (width + gap) / columns
  const x = Math.round(box ? box.left * width : c.x * pitch)
  const right = Math.round(box ? box.right * width : (c.x + c.w) * pitch - gap)
  const y = box?.top ?? c.y * (row + gap)
  const h = box?.height ?? c.h * (row + gap) - gap
  return fit({ i: c.i, x, y, w: right - x, h }, width)
}

/** Keep the chosen position. Only cards it covers need to make room.
 * Start from the original positions on every move so crossing a card leaves no trace. */
export function makeRoom<T extends Cell>(all: readonly T[], moving?: T, saved?: ReadonlySet<string>): T[] {
  const fixed: T[] = moving ? [moving] : []
  const rest = all.filter(c => c.i !== moving?.i).sort((a, b) => Number(!!saved?.has(b.i)) - Number(!!saved?.has(a.i)) || a.y - b.y || a.x - b.x)
  for (const c of rest) {
    let y = c.y
    for (const other of fixed) {
      if (c.x < other.x + other.w && other.x < c.x + c.w && y < other.y + other.h && other.y < y + c.h) {
        y = other.y + other.h + 12
      }
    }
    const index = fixed.findIndex(other => other.y > y)
    fixed.splice(index < 0 ? fixed.length : index, 0, { ...c, y })
  }
  const byId = new Map(fixed.map(c => [c.i, c]))
  return all.map(c => byId.get(c.i)!)
}

export type Handle = 'move' | 'e' | 's' | 'se' | 'sw'
export function adjust(c: Cell, handle: Handle, dx: number, dy: number, width: number): Cell {
  if (handle === 'move') return fit({ ...c, x: c.x + dx, y: c.y + dy }, width)
  const right = c.x + c.w
  const x = handle === 'sw' ? Math.max(0, Math.min(right - 120, c.x + dx)) : c.x
  const w = handle === 'sw' ? right - x : handle === 's' ? c.w : Math.min(width - x, c.w + dx)
  return fit({ ...c, x, w, h: handle === 'e' ? c.h : c.h + dy }, width)
}
