import { mix, toLab } from '../../src/theme/mix'

/** Turns a big numbered picture into small clean cells with a limited palette. No drawing library, no page. */
export interface Look { name: string; color: string; light?: string; shade?: string; dark?: string; /** See-through, and without an outline. */ soft?: boolean }
export interface Cell { id: number; tone: number; shine: number; depth: number }

/** Each cell takes the surface that fills most of it, so edges stay hard and nothing turns to mush. */
export function vote(px: Uint8Array, n: number, sub: number): (Cell | null)[] {
  const size = n * sub
  const out: (Cell | null)[] = []
  for (let cy = 0; cy < n; cy++) for (let cx = 0; cx < n; cx++) {
    const by = new Map<number, { c: number; tone: number; shine: number; depth: number }>()
    let full = 0
    for (let j = 0; j < sub; j++) for (let i = 0; i < sub; i++) {
      // The picture comes upside down.
      const o = ((size - 1 - (cy * sub + j)) * size + cx * sub + i) * 4
      if (!px[o + 3]) continue
      full++
      const v = by.get(px[o]!) ?? { c: 0, tone: 0, shine: 0, depth: 0 }
      v.c++; v.tone += px[o + 1]! / 255; v.shine += (px[o + 3]! / 255 - 0.5) * 2; v.depth += px[o + 2]! / 255
      by.set(px[o]!, v)
    }
    if (full < sub * sub * 0.46) { out.push(null); continue }
    const [id, v] = [...by].sort((a, b) => b[1].c - a[1].c)[0]!
    out.push({ id, tone: v.tone / v.c, shine: v.shine / v.c, depth: v.depth / v.c })
  }
  return out
}

export interface Ramp { dark: string; shade: string; mid: string; light: string; shine: string; line: string }
/** Shadows lean towards blue and lights towards yellow, the way painters do it. */
export function ramp(l: Look): Ramp {
  const [L] = toLab(l.color)
  const pale = L > 0.9
  const shade = l.shade ?? (pale ? mix(l.color, '#7fa0b8', 0.34) : mix(l.color, '#1d2a5a', 0.24))
  const dark = l.dark ?? (pale ? mix(l.color, '#54718c', 0.62) : mix(l.color, '#141c3e', 0.5))
  return { mid: l.color, shade, dark, light: l.light ?? (pale ? '#ffffff' : mix(l.color, '#ffe9b8', 0.2)), shine: mix(l.color, '#ffffff', 0.72), line: mix(dark, '#0a1220', 0.62) }
}

export function outlined(ctx: CanvasRenderingContext2D, cells: (Cell | null)[], looks: Look[], n: number, ox: number, oy: number, blush: ([number, number, number] | 0)[], blushColor: string) {
  const ramps = looks.map(ramp)
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= n || y >= n ? null : cells[y * n + x]!)
  const next = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
  const put = (x: number, y: number, c: string, a = 1) => { ctx.globalAlpha = a; ctx.fillStyle = c; ctx.fillRect(ox + x, oy + y, 1, 1); ctx.globalAlpha = 1 }
  const soft = (c: Cell | null) => !!c && !!looks[c.id - 1]?.soft
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const c = at(x, y)
    if (!c || soft(c)) {
      const by = next.map(([i, j]) => at(x + i, y + j)).find((v) => v && !soft(v))
      // Under the water line there is no outline, only water.
      if (by && !(c && soft(c) && at(x, y - 1) === by)) put(x, y, ramps[by.id - 1]!.line)
      else if (c) put(x, y, c.tone > 0.8 ? ramps[c.id - 1]!.light : ramps[c.id - 1]!.mid, c.tone > 0.8 ? 0.85 : 0.62)
      continue
    }
    const r = ramps[c.id - 1]!
    // A surface is darker right behind another one that stands in front of it.
    const behind = next.some(([i, j]) => { const v = at(x + i, y + j); return v && !soft(v) && c.depth - v.depth > 0.024 && (v.id !== c.id || c.depth - v.depth > 0.05) })
    let color = c.shine > 0.42 ? r.shine : c.tone > 0.87 ? r.light : c.tone > 0.47 ? r.mid : r.shade
    if (behind) color = c.tone > 0.47 ? r.shade : r.dark
    for (const b of blush) if (b && Math.abs(y + 0.5 - b[1]) <= 1 && Math.abs(x + 0.5 - b[0]) <= Math.min(2, b[2] / 2.4)) color = mix(r.mid, blushColor, 0.42)
    put(x, y, color)
  }
}
