import type { Ctx } from './grid'

/** Cells per metre of the 3D scene, so that both looks show the same lighthouse in the same place. */
export const K = 10
/** From the lamp to the horizon and to the shore, in cells. */
export const HORIZON = 70
export const SHORE = 113

export interface Stone { light: string; mid: string; shade: string; deep: string; trim: string; trimLight: string; trimDark: string; pane: string; paneDark: string; line: string; rock: [string, string, string, string] }

/** Three towers in one: square, then eight-sided, then round. `x` is the middle and `y` the lamp. */
export function drawTower(ctx: Ctx, x: number, y: number, s: Stone) {
  const px = (c: string, l: number, t: number, w = 1, h = 1) => { ctx.fillStyle = c; ctx.fillRect(x + l, y + t, w, h) }
  /** A leaning wall, row by row. `faces` says how much of its width each colour takes, from left to right. */
  const wall = (top: number, bottom: number, a: number, b: number, faces: [number, string][]) => {
    for (let r = top; r < bottom; r++) {
      const k = (r - top) / (bottom - 1 - top)
      const half = Math.round(a + (b - a) * k ** 1.25)
      let from = -half
      faces.forEach(([part, c], i) => { const to = i === faces.length - 1 ? half + 1 : Math.round(-half + (2 * half + 1) * part); px(c, from, r, to - from); from = to })
      // Two rows of shadow under the ledge above.
      if (r < top + 2) px(r === top ? s.deep : s.shade, -half, r, 2 * half + 1)
      px(s.line, -half - 1, r); px(s.line, half + 1, r)
    }
  }
  const ledge = (r: number, half: number, h = 3) => {
    px(s.line, -half - 1, r, 2 * half + 3, h)
    px(s.trimLight, -half, r, 2 * half + 1)
    if (h > 2) px(s.trim, -half, r + 1, 2 * half + 1, h - 2)
    px(s.trimDark, -half, r + h - 1, 2 * half + 1)
  }
  /** A slot with a round top. Light sits inside it. */
  const slot = (r: number, w: number, h: number) => {
    const l = -Math.floor(w / 2)
    px(s.deep, l - 1, r, w + 2, h); px(s.deep, l, r - 1, w)
    px(s.pane, l, r, w, h)
    if (w > 2) { px(s.deep, l, r); px(s.deep, l + w - 1, r) }
    px(s.paneDark, l + w - 1, r + (w > 2 ? 1 : 0), 1, h - (w > 2 ? 1 : 0))
  }
  // From the ground up. Rows count down from the lamp.
  px(s.line, -19, 92, 39, 5); px(s.light, -18, 92, 37); px(s.mid, -18, 93, 27, 3); px(s.shade, 9, 93, 10, 3)
  wall(54, 92, 12, 15, [[0.72, s.mid], [1, s.shade]])
  px(s.light, -11, 57, 1, 12); px(s.light, -12, 69, 1, 12); px(s.light, -13, 81, 1, 7); px(s.light, -14, 88, 1, 4)
  ledge(52, 14)
  wall(29, 52, 9, 11, [[0.2, s.light], [0.72, s.mid], [1, s.shade]])
  ledge(27, 11, 2)
  wall(12, 27, 6, 7, [[0.3, s.light], [0.68, s.mid], [1, s.shade]])
  slot(82, 5, 10); slot(71, 2, 5); slot(61, 2, 5); slot(43, 2, 4); slot(34, 2, 4); slot(18, 2, 4)
  // Rail round the middle ledge.
  for (let i = -10; i <= 10; i += 4) px(s.trim, i, 25, 1, 2)
  px(s.trim, -10, 24, 21)
  // The gallery and its rail.
  ledge(9, 10)
  for (let i = -9; i <= 9; i += 3) px(s.trim, i, 6, 1, 3)
  px(s.trimLight, -9, 5, 19)
  px(s.trim, -6, 7, 13, 2)
  // The roof: a rim, a dome, a ball and a rod.
  px(s.line, -9, -7, 19, 2); px(s.trimLight, -8, -7, 17); px(s.trimDark, -8, -6, 17)
  ;[7, 6, 6, 5, 4, 2].forEach((h, i) => { px(s.line, -h - 1, -8 - i, 2 * h + 3); px(s.trim, -h, -8 - i, 2 * h + 1); px(s.trimDark, Math.ceil(h * 0.4), -8 - i, h - Math.ceil(h * 0.4) + 1); px(s.trimLight, -h + 1, -8 - i, Math.max(1, Math.round(h * 0.45))) })
  px(s.trim, -1, -15, 3); px(s.trimLight, -1, -16, 2, 1); px(s.trimDark, 1, -16); px(s.trim, 0, -22, 1, 6)
}

/** The glass room. Drawn by itself, because the light in it changes. `face` is 1 when the lens looks straight at you. */
export function drawLamp(ctx: Ctx, x: number, y: number, s: Stone, c: { hot: string; warm: string; amber: string }, face: number) {
  const px = (f: string, l: number, t: number, w = 1, h = 1) => { ctx.fillStyle = f; ctx.fillRect(x + l, y + t, w, h) }
  px(s.line, -6, -5, 13, 12)
  px(c.amber, -5, -5, 11, 12)
  const half = 2 + Math.round(face * 2)
  px(c.warm, -half - 1, -4, 2 * half + 3, 10)
  px(c.hot, -half, -3, 2 * half + 1, 8)
  // Ridges of the cut glass.
  for (let r = -4; r < 6; r += 3) px(c.warm, -half, r, 2 * half + 1)
  for (const b of [-5, 0, 5]) if (b || face < 0.4) px(s.trim, b, -5, 1, 12)
}

/** Low rocks with a flat, lit top and dark, wet feet. Heights and widths in cells. */
export function drawRocks(ctx: Ctx, x: number, shore: number, s: Stone) {
  const [light, mid, shade, wet] = s.rock
  // Outline points of each rock, left to right, then how far down the lit top reaches on each side of `peak`.
  const rocks: { at: [number, number][]; split: number }[] = [
    { at: [[-93, 0], [-90, 4], [-85, 5], [-82, 2], [-81, 0]], split: -87 },
    { at: [[84, 0], [87, 6], [95, 8], [102, 5], [106, 0]], split: 96 },
    { at: [[24, 0], [30, 9], [44, 14], [60, 13], [74, 8], [83, 0]], split: 58 },
    { at: [[-80, 0], [-76, 7], [-64, 11], [-50, 9], [-38, 0]], split: -60 },
    { at: [[-70, 0], [-62, 8], [-46, 15], [-30, 19], [-20, 21], [22, 21], [34, 18], [50, 11], [62, 6], [70, 0]], split: 18 },
  ]
  for (const { at, split } of rocks) {
    const [first, last] = [at[0]![0], at[at.length - 1]![0]]
    for (let i = first; i <= last; i++) {
      const j = Math.max(1, at.findIndex(([p]) => p >= i))
      const [a, b] = [at[j - 1]!, at[j]!]
      const h = Math.round(a[1] + (b[1] - a[1]) * ((i - a[0]) / Math.max(1, b[0] - a[0])))
      if (h < 1) continue
      const steep = (b[1] - a[1]) / Math.max(1, b[0] - a[0])
      const put = (c: string, from: number, to: number) => { if (to > from) { ctx.fillStyle = c; ctx.fillRect(x + i, shore - to, 1, to - from) } }
      // Planes: the top catches the light, the left side half of it, the right side none.
      // The edge between them runs down and outwards, as a ridge does.
      const top = Math.max(1, Math.round((steep > 0.2 ? 0.16 : steep < -0.2 ? 0 : 0.24) * h + ((i * 7) % 11 === 0 ? 1 : 0)))
      put(shade, 0, h)
      put(mid, 0, i <= split ? h : Math.max(0, h - Math.round((i - split) * 0.9) - 1))
      if (i <= split + 12) put(light, h - top, h)
      // One long crack and a few ledges are enough to read as stone.
      const ledge = Math.round(h * 0.46 + 2 * Math.sin(i * 0.11 + first))
      if (h > 9 && (i + first) % 31 > 9) put(i > split + 10 ? wet : shade, ledge, ledge + 1)
      if (h > 15 && (i + first) % 37 > 21) put(i > split + 4 ? wet : light, h - 5, h - 4)
      put(wet, 0, Math.min(h, 2 + ((i * 5) % 7 < 3 ? 1 : 0)))
    }
  }
}

export function cottage(c: Ctx, x: number, shore: number, s: Stone) {
  const box = (color: string, dx: number, dy: number, w: number, h: number) => {
    c.fillStyle = color
    c.fillRect(x + dx, shore + dy, w, h)
  }
  box(s.trim, -60, -43, 1, 36)
  box(s.trim, -51, -42, 4, 13)
  box(s.trimLight, -52, -42, 6, 2)
  box(s.mid, -54, -30, 28, 16)
  box(s.shade, -30, -30, 5, 14)
  for (let i = 0; i < 9; i++) box(i < 2 ? '#e47b58' : '#ae4135', -55 - (i >> 2), -38 + i, 29 + (i >> 2) * 2, 1)
  box(s.trimDark, -57, -29, 33, 2)
  box(s.trim, -43, -26, 6, 12)
  box(s.pane, -42, -25, 4, 3)
  for (const dx of [-52, -35]) {
    box(s.trim, dx, -26, 7, 8)
    box(s.pane, dx + 1, -25, 5, 6)
    box(s.trim, dx + 3, -25, 1, 6)
    box(s.light, dx, -18, 7, 1)
  }
}
