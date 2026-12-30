import { useEffect, useRef } from 'react'
import { useLook } from '../../app/theme'
import { useSettings } from '../../store/settings'
import { mix } from '../../theme/mix'
import type { Theme } from '../../theme/themes'
import { airNow, drift, overcast, sheetLight, type Air } from '../../world/air'
import { lampHue } from '../../world/light'
import { useWorld } from '../../world/now'
import { moonAge } from '../../world/sky'
import { buoy, pennant, swell } from '../coast'
import { daylight, hourNow } from '../daylight'
import { pulse, since } from '../pace'
import { spot } from '../spot'
import { dice, layer, run, weave, type Ctx } from './grid'
import { cottage, drawLamp, drawRocks, drawTower, HORIZON, K, SHORE, type Stone } from './tower'

/** Every colour in the picture, from the theme, the time of day and the weather. */
function palette(theme: Theme, hour: number, air: Air) {
  const { day, night, glow, evening } = daylight(hour, useWorld.getState().sky?.sun)
  const shut = overcast(air.cloud), dull = Math.max(shut, air.fog)
  const { bg, bg2, accent, support, ink } = theme.colors
  const d = theme.dark
  const clear = d ? mix(bg, bg2, 0.1 + 0.5 * day) : mix(bg, '#23608a', 0.3 * night)
  const low = d ? mix(mix(bg2, support, 0.07 + 0.15 * day), bg, 0.2 * night) : mix(mix(bg2, '#ffffff', 0.25), bg, 0.25 * night)
  // A closed sky is one flat sheet, halfway between its top and its foot. Fog is all foot.
  const top = mix(clear, low, 0.55 * shut + 0.35 * air.fog * (1 - 0.5 * shut))
  const cool = [bg, bg2, accent, support].sort((a, b) => blue(b) - blue(a))[0]!
  const deep = d ? mix(bg, '#000814', 0.25 - 0.2 * day) : mix(mix(cool, '#0f6f8c', 0.32), low, 0.5)
  const dusk = d ? mix('#ff7a5c', accent, evening ? 0.15 : 0.5) : mix('#ffb27a', support, 0.12)
  const wall = d ? '#ece5d3' : '#fffaf0'
  const night2 = mix(bg, '#101a33', 0.3)
  const trim = d ? mix(bg2, '#6f9a9a', 0.22) : mix(ink, '#4f7d8c', 0.5)
  const land = d ? mix(bg2, '#6d8285', 0.4 + 0.15 * day) : mix('#b9ab93', bg, 0.15)
  const dim = d ? 0.24 * night : 0
  const stone: Stone = {
    light: mix(wall, night2, dim), mid: mix(wall, night2, 0.14 + dim), shade: mix(wall, d ? night2 : '#5d7f92', (d ? 0.4 : 0.34) + dim * 0.6), deep: mix(wall, night2, d ? 0.72 : 0.62),
    trim, trimLight: mix(trim, d ? '#cfe6e2' : '#ffffff', 0.3), trimDark: mix(trim, '#04101c', 0.4),
    pane: mix('#ffbd58', '#fff2af', night), paneDark: d ? '#e59b3f' : '#33474f', line: d ? mix(bg, '#000814', 0.35) : mix(trim, '#04101c', 0.45),
    rock: [mix(land, '#ffffff', d ? 0.1 : 0.32), land, mix(land, d ? bg : '#5b6b78', 0.42), mix(land, d ? '#000814' : '#3f5562', 0.68)],
  }
  if (air.snow) { const white = d ? '#c4d6da' : '#ffffff'; stone.rock[0] = mix(stone.rock[0], white, 0.85 * air.snow); stone.rock[1] = mix(stone.rock[1], white, 0.3 * air.snow) }
  return { d, day, night, dull, shut, haze: d ? mix(low, support, 0.12) : mix(low, '#ffffff', 0.4), warm: glow * (d ? 0.75 : 0.7) * (1 - 0.7 * dull), top, low, deep, dusk, stone, orb: d ? mix('#f6f0de', support, 0.1) : '#fffdf4', cloud: d ? mix(low, '#cfe3e6', 0.1 + 0.12 * day) : mix('#ffffff', low, 0.5 * shut), under: d ? mix(low, '#000814', 0.25) : mix(low, ink, 0.12), rain: d ? mix(low, '#e6f4f4', 0.55) : mix(low, ink, 0.35), crest: d ? mix(low, '#d7f3ef', 0.16) : '#ffffff', gull: d ? mix(bg2, '#dfeeea', 0.45) : '#ffffff' }
}
/** The light on this theme, colored by what is waiting. */
function lampOf(theme: Theme, p: Parameters<typeof lampHue>[1]) {
  const { accent } = theme.colors
  const own = theme.dark ? (accent === '#ffffff' ? '#ffd58a' : mix(accent, '#ffb45c', 0.2)) : '#ffe9a8'
  const lamp = lampHue(own, p)
  return { lamp, hot: p ? mix('#fffbea', lamp, 0.35) : '#fffbea', amber: p ? mix(lamp, '#2a1a10', theme.dark ? 0.3 : 0.12) : theme.dark ? mix(lamp, '#e07a22', 0.45) : '#f3c25e', sea: theme.dark || p ? lamp : '#fff6d8' }
}
type Lamp = ReturnType<typeof lampOf>
const between = (a: Lamp, b: Lamp, k: number): Lamp => ({ lamp: mix(a.lamp, b.lamp, k), hot: mix(a.hot, b.hot, k), amber: mix(a.amber, b.amber, k), sea: mix(a.sea, b.sea, k) })
const blue = (h: string) => parseInt(h.slice(5, 7), 16) - parseInt(h.slice(1, 3), 16)
type Pal = ReturnType<typeof palette>

const disc = (ctx: Ctx, x: number, y: number, r: number) => { for (let j = -r; j <= r; j++) { const w = Math.floor(Math.sqrt((r + 0.35) ** 2 - j * j)); ctx.fillRect(x - w, y + j, 2 * w + 1, 1) } }

/** Sky and water in flat bands, with a narrow weave where one meets the next. */
function drawBack(ctx: Ctx, w: number, h: number, hy: number, p: Pal) {
  const skyAt = (k: number) => { const c = mix(p.low, p.top, Math.min(1, k * 1.25) ** 0.75); return p.warm > 0.03 ? mix(c, p.dusk, p.warm * Math.exp(-k * 5) * 0.8) : c }
  const seaAt = (k: number) => mix(mix(mix(p.low, p.deep, 0.42), p.dusk, p.warm * 0.35 * (1 - k)), p.deep, Math.min(1, k * 1.5))
  const bands = (from: number, to: number, n: number, at: (k: number) => string, curve: (k: number) => number) => {
    const colors = Array.from({ length: n + 1 }, (_, i) => at(i / n))
    for (let y = from; y < to; y++) {
      const v = curve((y - from) / Math.max(1, to - from)) * n
      const i = Math.min(n, Math.floor(v)), f = (v - i - 0.5) * 2.6 + 0.5
      ctx.fillStyle = colors[i]!; ctx.fillRect(0, y, w, 1)
      if (f <= 0 || i === n) continue
      ctx.fillStyle = colors[i + 1]!
      if (f >= 1) ctx.fillRect(0, y, w, 1)
      else for (let x = 0; x < 4; x++) if (weave(x, y) < f) for (let q = x; q < w; q += 4) ctx.fillRect(q, y, 1, 1)
    }
  }
  bands(0, hy, 9, (k) => skyAt(1 - k), (k) => k)
  bands(hy, h, 6, seaAt, (k) => k ** 0.7)
}

const CLOUDS = [[[5, 9], [2, 16], [0, 24]], [[8, 6], [4, 15], [0, 30], [7, 14]], [[3, 8], [0, 17]], [[10, 8], [5, 20], [0, 34]]] as const
const GULL = [['#.....#', '.#...#.', '..###..'], ['.......', '###.###', '..###..'], ['..###..', '.#...#.', '#.....#']]

/** The lighthouse as a pixel picture. Same place, same light and same time of day as the 3D one, and no WebGL. */
export default function Lighthouse2d({ still }: { still: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { theme } = useLook()
  const keeper = useSettings((s) => s.lighthouseKeeper && s.buddy.on && !s.roam?.hidden ? s.buddy.id : null)
  const mode = useSettings((s) => s.mode)
  useEffect(() => {
    const portrait = keeper ? new Image() : null
    if (portrait) portrait.src = './buddies/' + keeper + '.webp'
    let patrol = 0.7
    const canvas = ref.current!
    const out = canvas.getContext('2d', { alpha: false })!
    const root = document.documentElement.style
    let angle = 2.5
    let speed = 0.34
    const air = airNow(useWorld.getState().sky)
    const storm = sheetLight()
    // The light goes over to its new color in a few steps.
    let told = useWorld.getState().light?.priority
    let from = lampOf(theme, told), to = from, l = from, step = 8, part = 8
    let blown = 0, sea = 30, before = 30
    let paintKeeper: (() => void) | undefined
    if (portrait && still) portrait.onload = () => paintKeeper?.()
    const stop = run(canvas, still, (w, h, cell) => {
      const { lamp: [fx, fy], orb } = spot(mode, innerWidth)
      const lx = Math.round((fx * innerWidth) / cell), ly = Math.round((fy * innerHeight) / cell)
      const hy = ly + HORIZON, sy = ly + SHORE
      const ox = Math.round((orb[0] * innerWidth) / cell), oy = Math.round((orb[1] * innerHeight) / cell)
      root.setProperty('--lamp-x', `${(lx * cell * 100) / innerWidth}%`); root.setProperty('--lamp-y', `${(ly * cell * 100) / innerHeight}%`)

      if (still) Object.assign(air, airNow(useWorld.getState().sky))
      const back = layer(w, h), land = layer(w, h)
      let p!: Pal, starry = 0, orbUp = 0, power = 0, trough = '', crest = '', painted = 0
      const paint = () => {
        p = palette(theme, hourNow(), air)
        drawBack(back, w, h, hy, p)
        starry = p.d ? (0.15 + 0.85 * p.night) * (1 - 0.97 * p.dull) : 0
        orbUp = (p.d ? Math.max(0, p.night * 1.4 - 0.4) : 1) * (1 - 0.9 * p.dull)
        if (orbUp > 0.05) {
          back.fillStyle = p.orb
          for (const [r, a] of [[21, 0.05], [15, 0.07], [10, 0.1]] as const) { back.globalAlpha = a * orbUp * (p.d ? 1 : 2.4); disc(back, ox, oy, r) }
          back.globalAlpha = orbUp; disc(back, ox, oy, 7)
          if (p.d) {
            back.fillStyle = mix(p.orb, p.top, 0.2); for (const [x, y, q, k] of [[-4, -3, 3, 2], [1, 1, 2, 2], [-3, 3, 2, 1]] as const) back.fillRect(ox + x, oy + y, q, k)
            // The dark part of tonight's moon.
            const a = useSettings.getState().world.weather ? moonAge(Date.now()) * Math.PI * 2 : 2.7
            const sx = Math.sin(a) * ((useSettings.getState().place?.lat ?? 0) < 0 ? -1 : 1), sz = -Math.cos(a)
            back.fillStyle = mix(p.orb, p.top, 0.78)
            for (let j = -7; j <= 7; j++) { const q = Math.floor(Math.sqrt(7.35 ** 2 - j * j)); for (let i = -q; i <= q; i++) if ((i * sx + Math.sqrt(Math.max(0, 54 - i * i - j * j)) * sz) / 7.35 < 0) back.fillRect(ox + i, oy + j, 1, 1) }
          }
          back.globalAlpha = 1
        }
        back.fillStyle = mix(p.top, p.deep, .55)
        for (let x = 0; x < w; x++) {
          const height = Math.min(1, Math.abs(x - lx) / 190) * (13 + 6 * Math.sin(x * .056) + 3 * Math.sin(x * .13))
          back.fillRect(x, hy, 1, -Math.floor(height + dice(x) * 2))
        }
        back.fillStyle = p.haze
        for (let i = 0; i < 7; i++) {
          back.globalAlpha = .22 - i * .03
          back.fillRect(0, hy - i * 2, w, 2)
        }
        back.globalAlpha = 1
        land.clearRect(0, 0, w, h)
        cottage(land, lx, sy, p.stone)
        drawRocks(land, lx, sy, p.stone)
        drawTower(land, lx, ly, p.stone)
        // The rock's own reflection: a dark, broken edge.
        land.fillStyle = mix(p.deep, '#000814', p.d ? 0.4 : 0.12)
        for (let j = 0; j < 5; j++) for (let i = -78; i < 84; i++) if (dice(Math.floor(i / (5 + j)) + j * 31) > 0.2 + j * 0.17 && Math.abs(i) < 80 - j * 9) land.fillRect(lx + i, sy + j, 1, 1)
        power = (p.d ? 0.5 + 0.5 * p.night : 0.45) * (mode === 'dashboard' ? 0.75 : 1) * (1 + 0.3 * air.fog)
        trough = mix(p.deep, '#000814', p.d ? 0.4 : 0.14); crest = p.crest
      }
      paint()
      const stars = Array.from({ length: Math.round((w * hy) / 420) }, (_, i) => ({ x: Math.floor(dice(i) * w), y: Math.floor(dice(i + 500) ** 1.3 * (hy - 14)), a: 0.25 + 0.75 * dice(i + 900) ** 2, s: dice(i + 1300) }))
      /** Small dashes on the water: short and close together far away, long and spread out nearby. */
      const waves: { x: number; y: number; n: number; at: number; s: number; dark: boolean; dir: [number, number]; far: number }[] = []
      for (let y = hy + 1, row = 0; y < h; row++) {
        const d = y - hy
        const far = (4.4 * 46 * K) / d
        const gap = 34 + d * 0.56
        for (let i = 0; i < w / gap; i++) {
          const id = row * 97 + i
          const x = Math.floor((i + dice(id)) * gap), n = Math.max(3, Math.round((3 + d * 0.1) * (0.7 + dice(id + 40) * 0.8)))
          const gx = (((x + n / 2 - lx) / K) * far) / 46, gz = 46 - far, len = Math.hypot(gx, gz) || 1
          waves.push({ x, y, n, at: dice(id + 80) * 6.28, s: 0.5 + dice(id + 120) * 0.7, dark: dice(id + 160) < 0.42, dir: [gx / len, gz / len], far: len })
        }
        y += 2 + Math.floor(d / 24)
      }
      const clouds = CLOUDS.map((rows, i) => ({ rows, x: dice(i + 60) * w, y: Math.round(hy * (0.3 + 0.44 * dice(i + 70))), v: 0.5 + 0.5 * dice(i + 80) }))
      // The further back a cloud comes in the list, the more of the sky has to be covered before it shows.
      const more = Array.from({ length: Math.ceil(w / 16) }, (_, i) => ({ x: dice(i + 260) * w, y: Math.round((hy - 26) * dice(i + 270) ** 0.8), n: Math.round(18 + 34 * dice(i + 280)), v: 0.5 + 0.5 * dice(i + 290), at: dice(i + 300) }))
      const drops = Array.from({ length: Math.round((w * h) / 380) }, (_, i) => ({ x: dice(i + 400) * w, y: dice(i + 1400) * h, v: 0.75 + 0.5 * dice(i + 2400), at: dice(i + 3400) }))

      const render = (t: number) => {
        // Goes by the scene's own time, which slows down when somebody concentrates.
        const dt = Math.max(0, Math.min(0.2, t - before)); before = t
        const world = useWorld.getState()
        if (drift(air, airNow(world.sky), still ? 99 : dt * 1.4) && (still || t - painted > 0.35)) { painted = t; paint() }
        blown += dt * (0.3 + air.wind); sea += dt * (0.76 + 0.8 * air.wind)
        if (world.light?.priority !== told) { told = world.light?.priority; from = l; to = lampOf(theme, told); step = 0; part = 0 }
        if (step < 8) { step = still ? 8 : step + dt * 5; if (Math.floor(step) !== part) { part = Math.floor(step); l = step >= 8 ? to : between(from, to, part / 8) } }
        const wake = still ? 0 : since(pulse.urgent ? 5200 : 2600)
        speed += (0.34 + wake * wake * 5.2 * pulse.force - speed) * Math.min(1, dt * 4)
        if (!still) angle += speed * dt
        const c = Math.cos(angle), s = Math.sin(angle)
        const strong = power * (1 + 0.6 * wake * pulse.force)
        out.globalAlpha = 1
        out.drawImage(back.canvas, 0, 0)
        if (starry) for (const q of stars) { const a = q.a * starry * (q.s > 0.7 ? (Math.sin(t * (0.6 + q.s) + q.s * 90) > 0.2 ? 1 : 0.4) : 1); if (Math.hypot(q.x - ox, q.y - oy) < 12) continue; out.globalAlpha = a; out.fillStyle = '#ffffff'; out.fillRect(q.x, q.y, 1, 1); if (q.a > 0.93) { out.globalAlpha = a * 0.35; out.fillRect(q.x - 1, q.y, 3, 1); out.fillRect(q.x, q.y - 1, 1, 3) } }
        const bolt = still ? 0 : storm(t, !!world.sky?.storm)
        if (air.cloud > 0.45) for (const q of more) {
          if (q.at > p.shut * 1.1) continue
          const x = Math.round((((q.x - blown * q.v) % (w + 80)) + w + 80) % (w + 80)) - 66
          out.globalAlpha = p.d ? 0.42 : 0.62; out.fillStyle = bolt > 0.15 && q.at < 0.4 ? mix(p.cloud, '#ffffff', 0.3 * bolt) : p.cloud
          out.fillRect(x + 7, q.y - 2, Math.round(q.n * 0.45), 1); out.fillRect(x + 3, q.y - 1, Math.round(q.n * 0.8), 1); out.fillRect(x, q.y, q.n + 6, 2)
          out.fillStyle = p.under; out.fillRect(x + 4, q.y + 2, q.n - 4, 1)
        }
        out.fillStyle = p.cloud
        if (air.cloud > 0.12) for (const q of clouds) { const x = Math.round((((q.x - blown * q.v) % (w + 60)) + w + 60) % (w + 60)) - 50; q.rows.forEach(([l, n], j) => { out.globalAlpha = p.d ? 0.5 : 0.9; out.fillRect(x + l, q.y + j, n, 1) }) }

        // The two beams, as they would look from where you stand: longer to the side, shorter towards the back.
        for (const way of [1, -1]) {
          const bx = c * way, bz = s * way
          if (Math.abs(bx) < 0.05) continue
          for (let i = 5; i < w + 40; i++) {
            const x = Math.sign(bx) * i
            const col = lx + x
            if (col < 0 || col >= w) break
            const along = (46 * (x / K)) / (46 * bx + (x / K) * bz)
            if (!(along > 0) || along > 90 || along * bz > 43) break
            const near = 46 / (46 - along * bz)
            const mid = hy - (HORIZON) * near
            const r = (0.25 + 0.1 * along) * K * near
            const fade = Math.exp(-along * 0.034) * strong * (p.d ? 0.36 : 0.5)
            const a = Math.round(fade * 30) / 30
            if (a < 0.02) break
            out.fillStyle = l.lamp
            for (const k of [1, 0.6, 0.26]) { const u = Math.round(r * k); out.globalAlpha = a * (k === 1 ? 0.42 : 0.5); out.fillRect(col, Math.round(mid) - u, 1, 2 * u + 1) }
          }
        }

        // Water.
        for (const q of waves) {
          const up = Math.sin(sea * q.s + q.at)
          const lit = Math.max(0, (Math.abs(q.dir[0] * c + q.dir[1] * s) - 0.965) / 0.035) * Math.exp(-q.far * 0.012) * strong
          if (up < 0.25 - 0.5 * air.wind && lit < 0.2) continue
          // White horses in a strong wind.
          const rough = air.wind > 0.45 && !q.dark && up > 1.25 - 0.7 * air.wind
          const n = up > 0.6 ? q.n : Math.max(1, q.n - 2)
          out.globalAlpha = rough ? 0.75 : q.dark && lit < 0.2 ? 0.45 : Math.min(0.34, 0.12 + q.n * 0.03) + 0.5 * Math.min(1, lit)
          out.fillStyle = lit > 0.2 ? l.sea : q.dark ? trough : crest
          out.fillRect(q.x + Math.round((1.2 + 3 * air.wind) * Math.sin(sea * 0.4 + q.at)), q.y, n, 1)
          if (rough) out.fillRect(q.x + 1 + Math.round(4 * Math.sin(sea * 0.4 + q.at)), q.y - 1, Math.max(1, Math.round(n * 0.4)), 1)
        }
        /** A path of light on the water, broken up by the swell. */
        const path = (x: number, from: number, color: string, k: number, wide: number) => {
          if (k < 0.03) return
          out.fillStyle = color
          for (let y = from, j = 0; y < h; y += 1 + Math.floor((y - hy) / 40), j++) {
            const d = y - hy
            const half = (2 + d * wide) * (0.55 + 0.45 * Math.sin(j * 2.4 + t * 1.6)) + 1
            const off = Math.round(Math.sin(j * 1.7 + t * 1.1) * (1 + d * 0.03))
            out.globalAlpha = k * (0.3 + 0.7 * dice(j * 3 + Math.floor(t * 1.5 + dice(j) * 9))) * Math.max(0.25, 1 - (y - from) / (h * 0.7))
            const n = Math.round(half)
            out.fillRect(x + off - n, y, 2 * n + 1, 1)
          }
        }
        path(ox, hy + 1, p.orb, orbUp * (p.d ? 0.42 : 0.6), 0.07)
        path(lx, sy + 3, l.sea, strong * (p.d ? 0.62 : 0.4), 0.09)

        out.globalAlpha = 1
        for (const d of [-1, 1]) {
          const x = Math.round((((t - 30) * 6 + (w + 40) * (d < 0 ? .22 : .21)) % (w + 40)) - 20)
          const at = d < 0 ? w - x : x, y = hy + (d < 0 ? 18 : 25)
          out.fillStyle = trough
          out.fillRect(at - 12, y, 25, 2); out.fillRect(at - 10, y + 2, 21, 2)
          out.fillStyle = '#ffd698'
          for (let j = 1; j < 20; j++) out.fillRect(at - Math.ceil(j / 2), y - 21 + j, Math.ceil(j / 2), 1)
          out.fillStyle = '#cf8863'
          for (let j = 1; j < 16; j++) out.fillRect(at + 1, y - 17 + j, Math.ceil(j / 2), 1)
        }
        if (!still && !world.focus) patrol += dt * 0.42
        const visit = () => {
          if (!portrait?.naturalWidth) return
          const x = lx + Math.round(10 * Math.sin(patrol))
          out.drawImage(portrait, x - 4, ly + 15, 9, 12)
        }
        if (Math.cos(patrol) < 0) visit()
        out.drawImage(land.canvas, 0, 0)
        if (Math.cos(patrol) >= 0 && portrait?.naturalWidth) {
          visit()
          out.fillStyle = p.stone.trim
          out.fillRect(lx - 10, ly + 24, 21, 1)
          for (let i = -10; i <= 10; i += 4) out.fillRect(lx + i, ly + 25, 1, 2)
        }

        out.fillStyle = '#f56042'
        const slope = pennant(sea, air.wind)
        for (let i = 1; i <= 15; i++) {
          const half = Math.floor((15 - i) / 5)
          out.fillRect(lx - 59 - i, sy - 40 + Math.round(i * slope) - half, 1, 1 + half * 2)
        }

        // Keep the marker in the channel even when the tower is near the screen edge.
        const bx = Math.max(10, lx + Math.round(buoy.x * K * 46 / (46 - buoy.z)))
        const by = sy + 23 - Math.round(swell(sea, air.wind) * K)
        out.fillStyle = trough
        out.fillRect(bx - 8, by, 17, 2)
        out.fillStyle = p.stone.trimLight
        out.fillRect(bx - 1, by - 16, 3, 13)
        out.fillStyle = '#de523c'
        out.fillRect(bx - 6, by - 5, 13, 6)
        out.fillStyle = '#ffe3ae'
        out.fillRect(bx - 5, by - 6, 11, 2)
        out.fillStyle = l.lamp
        disc(out, bx, by - 17, 2)
        out.globalAlpha = .25
        disc(out, bx, by - 17, 5)
        for (let i = 0; i < 6; i++) out.fillRect(bx - 3 + Math.round(3 * Math.sin(i + sea)), by + 4 + i * 3, 7 - i, 1)
        out.globalAlpha = 1
        // Fog lies on the water in long banks and takes the foot of the tower with it.
        if (air.fog > 0.05) {
          out.fillStyle = p.haze
          for (let y = Math.max(0, hy - 96), j = 0; y < h; y += 3, j++) {
            const near = 1 - Math.min(1, Math.abs(y - hy - 14) / (110 * air.fog + 14))
            if (near <= 0) continue
            out.globalAlpha = Math.round(near * air.fog * 0.6 * 12) / 12
            const n = Math.round(w * (0.72 + 0.3 * dice(j))), x = Math.round((((dice(j + 40) * w * 2 - blown * (1 + dice(j + 90))) % (w * 2)) + w * 2) % (w * 2)) - w
            out.fillRect(0, y, w, 3); out.globalAlpha *= 0.5; out.fillRect(x, y, n, 2)
          }
          out.globalAlpha = 1
        }
        // Foam comes and goes along the shore.
        out.fillStyle = crest
        for (let i = -94; i < 108; i++) if (dice(Math.floor((i + Math.round(t * 1.5)) / 6)) > 0.45) { out.globalAlpha = 0.55; out.fillRect(lx + i, sy + (Math.sin(t * 0.9 + i * 0.12) > 0 ? 0 : 1), 1, 1) }

        // The lamp, and the glare when it turns towards you.
        const face = Math.abs(s) ** 14
        out.fillStyle = l.lamp
        for (const [r, a] of [[30, 0.05], [21, 0.08], [14, 0.13]] as const) { out.globalAlpha = Math.min(1, a * strong * (1 + face) * (p.d ? 1.25 : 1.5)); disc(out, lx, ly, Math.round(r * (1 + 0.12 * face))) }
        out.globalAlpha = 1
        drawLamp(out, lx, ly, p.stone, { hot: l.hot, warm: l.lamp, amber: l.amber }, face)
        if (face > 0.35) {
          const n = Math.round(26 * face)
          out.fillStyle = l.hot; out.globalAlpha = 0.85 * face
          out.fillRect(lx - n, ly, 2 * n + 1, 1); out.fillRect(lx, ly - Math.round(n * 0.5), 1, n + 1)
          out.globalAlpha = 0.5 * face; out.fillRect(lx - Math.round(n * 0.45), ly - 1, Math.round(n * 0.9) + 1, 3)
        }

        out.fillStyle = p.gull; out.globalAlpha = 1
        // Gulls stay on the rocks when it pours or blows.
        for (let i = 0; i < (p.d ? 2 : 4) && air.wind < 0.8 && Math.max(air.rain, air.snow) < 0.6; i++) {
          const a = t * (0.07 + i * 0.012) + i * 1.4 + 1.9
          const x = Math.round(lx + Math.cos(a) * (62 + i * 22)), y = Math.round(ly + 26 - i * 9 + Math.sin(a * 2.3) * 6)
          const flap = Math.sin(t * 0.5 + i * 2) > 0.2 ? [0, 1, 2, 1][Math.floor(t * 6 + i) % 4]! : 1
          GULL[flap]!.forEach((r, j) => [...r].forEach((q, k) => { if (q === '#') out.fillRect(x + k, y + j, 1, 1) }))
        }
        const much = Math.max(air.rain, air.snow)
        if (much > 0.02) {
          const snow = air.snow > air.rain, lean = 0.12 + 0.5 * air.wind
          out.fillStyle = snow ? '#ffffff' : p.rain; out.globalAlpha = snow ? 0.9 : p.d ? 0.5 : 0.62
          for (const q of drops) {
            if (q.at > much) continue
            const down = q.y + t * q.v * (snow ? 14 : 170), y = Math.floor(down % h)
            const x = Math.floor((((q.x - y * lean * (snow ? 1.4 : 1) + (snow ? 3 * Math.sin(t * 0.8 + q.at * 40) : 0)) % w) + w) % w)
            if (snow) out.fillRect(x, y, q.v > 1 ? 2 : 1, q.v > 1 ? 2 : 1)
            else { out.fillRect(x, y, 1, 3); out.fillRect(x - 1, y + 3, 1, 3) }
          }
          out.globalAlpha = 1
        }
      }
      paintKeeper = () => render(30)
      return render
    })
    return () => { if (portrait) portrait.onload = null; stop(); root.removeProperty('--lamp-x'); root.removeProperty('--lamp-y') }
  }, [theme, mode, still, keeper])
  return <canvas ref={ref} className="scene pixels" />
}
