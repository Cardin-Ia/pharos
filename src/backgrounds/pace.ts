import { ui, useUi } from '../store/ui'
import { useSettings } from '../store/settings'
import { onArrival } from '../store/notifs'
import type { Priority } from '../core/types'

/** The newest signal, for scenes that answer to it. Read every frame, so it is a plain object and not state. */
export const pulse = { at: -1e9, force: 0, urgent: false }
const FORCE: Record<Priority, number> = { low: 0.25, normal: 0.7, high: 1, urgent: 1.6 }
onArrival((n) => { if (!n.held) Object.assign(pulse, { at: performance.now(), force: FORCE[n.priority], urgent: n.priority === 'urgent' }) })
/** Runs from 1 down to 0 in the given time after a signal lands. */
export const since = (ms: number) => Math.max(0, 1 - (performance.now() - pulse.at) / ms)

let touched = 0
if (typeof addEventListener !== 'undefined') for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, () => { touched = performance.now() }, { passive: true, capture: true })

/** Milliseconds since anyone touched the mouse, screen or keyboard here. */
export const alone = () => performance.now() - touched

/** Share of full sharpness that this device has shown it can draw. Shared, so a new scene does not have to find out again. */
export const sharp = { now: 1 }
const STEPS = [1, 0.78, 0.6, 0.45]

/** The most pixels per point worth drawing. */
export const ratio = () => Math.min(devicePixelRatio || 1, useSettings.getState().performance === 'high' ? 2 : 1.75) * sharp.now

/** After a very slow picture nothing is drawn for as long as that one took, by any scene. Without it a computer that needs a second for each has no time left to answer a key. */
const rest = { until: 0 }
const HEAVY = 150, LONGEST = 1200

/** How lively the theme's Movement setting makes things. */
export const tempo = { now: 1 }

/** The scenes slow down while somebody concentrates, and pick up again after it. Never at once. */
const slow = { from: 1, to: 1, at: -1e9 }
export const slowness = (now = performance.now()) => { const k = Math.min(1, Math.max(0, (now - slow.at) / 2600)); return slow.from + (slow.to - slow.from) * k * k * (3 - 2 * k) }
export const slowTo = (to: number) => { if (to !== slow.to) Object.assign(slow, { from: slowness(), to, at: performance.now() }) }

/**
 * Calls `draw` as often as is useful: up to 60 times a second while someone is there, slower when nobody has touched
 * anything for a while, not at all when the window is hidden. If frames keep coming late it first asks for fewer pixels,
 * and when that is not enough it switches the whole app to its low power look. `least` is for something that can do
 * with fewer frames right now: the shortest wait between two, in milliseconds. `seconds` counts only time that was drawn.
 * `scene` marks what belongs to the world behind the page, which goes along when that slows down.
 */
export function pace(draw: (seconds: number, dt: number) => void, softer?: () => void, least?: () => number, scene = false): () => void {
  let raf = 0
  let last = 0
  let before = 0
  let late = 0
  let seen = 0
  let heavy = 0
  let drew = false
  let seconds = 0
  const born = performance.now()
  touched = Math.max(touched, born)
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick)
    const gap = now - before
    before = now
    // Only a wait that follows a picture was caused by one. A tab that comes back starts over, and so is not counted.
    if (drew && gap > HEAVY && gap < 10000) {
      rest.until = Math.max(rest.until, performance.now() + Math.min(gap, LONGEST))
      // Far too slow to wait for the usual count of pictures.
      if (now - born > 2500 && ++heavy >= 4 && useSettings.getState().performance === 'auto') { heavy = 0; const next = STEPS[STEPS.indexOf(sharp.now) + 1]; if (next) { sharp.now = next; softer?.() } else if (!useUi.getState().lowPower) ui({ lowPower: true }) }
    }
    drew = false
    if (now < rest.until) return
    const quiet = now - Math.max(touched, pulse.at)
    const rate = scene ? slowness(now) : 1
    // At a slow pace half the pictures look the same as all of them.
    const every = Math.max(least?.() ?? 0, rate < 0.6 ? 33 : 0, quiet > 60_000 ? 80 : quiet > 12_000 ? 33 : 0)
    // Fast screens skip frames too. More than about 60 a second costs power and shows nothing new here.
    if (now - last < (every ? every - 4 : 10.5)) return
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    seconds += dt * tempo.now * rate
    draw(seconds, dt)
    drew = true
    // Judged only while drawing at full speed, and not while things are still loading.
    if (every || gap > 400 || now - born < 2500) return
    seen++
    if (gap > 26) late++
    if (seen < 120) return
    const slow = late / seen > 0.45
    // Single hiccups far apart are not a slow computer.
    seen = late = heavy = 0
    if (!slow || useSettings.getState().performance !== 'auto') return
    const next = STEPS[STEPS.indexOf(sharp.now) + 1]
    if (next) { sharp.now = next; softer?.() } else if (!useUi.getState().lowPower) ui({ lowPower: true })
  }
  const vis = () => { cancelAnimationFrame(raf); if (!document.hidden) { before = last = performance.now(); drew = false; raf = requestAnimationFrame(tick) } }
  document.addEventListener('visibilitychange', vis)
  vis()
  return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis) }
}
