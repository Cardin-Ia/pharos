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

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const gam = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
type Lab = [number, number, number]
function toLab(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255)) as Lab
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}
function toHex([L, A, B]: Lab) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return '#' + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.round(Math.min(1, Math.max(0, gam(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')
}
const mix = (a: string, b: string, k: number) => { const x = toLab(a), y = toLab(b); return toHex(x.map((v, i) => v + (y[i]! - v) * k) as Lab) }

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
