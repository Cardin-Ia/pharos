/**
 * One small family of sounds from the same shore: a bell on the water, a horn far out, drops, wood and the switch of a
 * lamp. Every one is made on the fly with Web Audio, so there are no audio files to license.
 */
interface Part {
  /** A tone, or noise around one height, which is what water, wood and switches are made of. */
  w: 'sine' | 'triangle' | 'noise'
  f: number
  to?: number
  at: number
  len: number
  gain?: number
  /** How long it takes to come up. */
  in?: number
}
export interface Sound { name: string; parts: Part[] }

/** What makes a bell a bell: tones over the first one that do not quite fit, each gone sooner than the one below. */
const bell = (f: number, at = 0, gain = 1, len = 1.7): Part[] => [[0.5, 0.35, 1.15], [1, 1, 1], [2.02, 0.3, 0.55], [2.74, 0.16, 0.38]].map(([x, g, l]) => ({ w: 'sine', f: f * x!, at, len: len * l!, gain: gain * g!, in: 0.006 }))
const wood = (f: number, at = 0, gain = 1): Part[] => [{ w: 'triangle', f, to: f * 0.8, at, len: 0.09, gain, in: 0.004 }, { w: 'noise', f: f * 4.2, at, len: 0.035, gain: gain * 0.5, in: 0.004 }]
/** A drop goes up as it falls in. */
const drop = (f: number, at = 0, gain = 1): Part[] => [{ w: 'sine', f, to: f * 1.9, at, len: 0.13, gain, in: 0.008 }]
const swell = (f: number, to: number, at: number, len: number, gain: number): Part => ({ w: 'noise', f, to, at, len, gain, in: len * 0.45 })

export const SOUNDS: Record<string, Sound> = {
  lamp: { name: 'Lamp', parts: [{ w: 'noise', f: 1700, at: 0, len: 0.03, gain: 0.4, in: 0.004 }, { w: 'sine', f: 392, at: 0.03, len: 0.7, gain: 0.8, in: 0.05 }, { w: 'sine', f: 587, at: 0.1, len: 0.8, gain: 0.45, in: 0.06 }] },
  bell: { name: 'Bell buoy', parts: [...bell(523, 0, 0.85), ...bell(494, 0.5, 0.5)] },
  horn: { name: 'Foghorn', parts: [{ w: 'triangle', f: 104, to: 98, at: 0, len: 1.9, gain: 0.9, in: 0.3 }, { w: 'sine', f: 156, to: 147, at: 0, len: 1.8, gain: 0.5, in: 0.35 }, swell(420, 300, 0, 2, 0.14)] },
  drop: { name: 'Drop', parts: [...drop(480, 0, 0.8), ...drop(640, 0.15, 0.35)] },
  knock: { name: 'Knock', parts: [...wood(220), ...wood(196, 0.14, 0.8)] },
  // The one that has to be noticed. It rings twice in pairs, as on a ship, and does not get sharp.
  alarm: { name: 'Alarm', parts: [0, 0.24, 0.95, 1.19].flatMap((at) => bell(784, at, 0.9, 1.1)) },
  hooray: { name: 'Hooray', parts: [523, 659, 784].flatMap((f, i) => bell(f, i * 0.13, 0.55 + i * 0.1, 0.8 + i * 0.3)) },
  wave: { name: 'Wave', parts: [swell(260, 760, 0, 1.7, 0.38), { w: 'sine', f: 196, at: 0.15, len: 1.6, gain: 0.5, in: 0.5 }, { w: 'sine', f: 294, at: 0.35, len: 1.5, gain: 0.32, in: 0.5 }] },
  shore: { name: 'Back at shore', parts: [...bell(587, 0, 0.6), ...bell(440, 0.42, 0.7), swell(700, 240, 0.3, 2, 0.35)] },
  tick: { name: 'Done', parts: [...wood(330, 0, 0.55), ...drop(620, 0.07, 0.5)] },
  key: { name: 'Wood', parts: wood(262, 0, 0.6) },
  open: { name: 'Switch on', parts: [{ w: 'noise', f: 1500, at: 0, len: 0.03, gain: 0.35, in: 0.004 }, { w: 'sine', f: 330, to: 440, at: 0.02, len: 0.2, gain: 0.3, in: 0.03 }] },
  close: { name: 'Switch off', parts: [{ w: 'noise', f: 1100, at: 0, len: 0.03, gain: 0.35, in: 0.004 }, { w: 'sine', f: 392, to: 294, at: 0.02, len: 0.18, gain: 0.26, in: 0.02 }] },
}
export const lengthOf = (s: Sound) => Math.max(...s.parts.map((p) => p.at + p.len))

let ctx: AudioContext | null = null
let hiss: AudioBuffer | null = null
let rest: ReturnType<typeof setTimeout> | undefined
/** Until when something is still to be heard, by the clock of the sound card. */
let busy = 0
function awake() {
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}
/** Between sounds the sound card may sleep. */
function sleepLater() {
  clearTimeout(rest)
  if (!ctx || sea) return
  rest = setTimeout(() => { if (ctx && !sea && ctx.currentTime >= busy) void ctx.suspend() }, Math.max(0, busy - ctx.currentTime) * 1000 + 800)
}
function noise(c: AudioContext) {
  if (hiss) return hiss
  hiss = c.createBuffer(1, c.sampleRate * 6, c.sampleRate)
  const d = hiss.getChannelData(0)
  // Each value leans on the one before, which takes the hiss out of the noise. The end runs into the beginning without a seam.
  for (let i = 0, last = 0; i < d.length; i++) d[i] = (last = (last + 0.12 * (Math.random() * 2 - 1)) / 1.03) * 2.6
  const n = c.sampleRate / 2
  for (let i = 0; i < n; i++) d[i] = d[i]! * (i / n) + d[d.length - n + i]! * (1 - i / n)
  return hiss
}

/** The half second after this is already in the beginning. */
const LOOP = 5.5

export function playSound(id: string, volume = 0.5) {
  const s = Object.hasOwn(SOUNDS, id) ? SOUNDS[id] : undefined
  if (!s || volume <= 0) return
  try {
    const c = awake()
    const t0 = c.currentTime + 0.02
    const master = c.createGain()
    master.gain.value = volume * 0.3
    const soft = c.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 3200
    master.connect(soft).connect(c.destination)
    for (const p of s.parts) {
      const from = t0 + p.at, to = from + p.len, up = Math.min(p.in ?? 0.012, p.len / 2)
      const g = c.createGain()
      g.gain.setValueAtTime(0.0001, from)
      // A slow start by even steps, so it is heard coming up.
      if (up > 0.1) g.gain.linearRampToValueAtTime(p.gain ?? 1, from + up); else g.gain.exponentialRampToValueAtTime(p.gain ?? 1, from + up)
      g.gain.exponentialRampToValueAtTime(0.0001, to)
      g.connect(master)
      if (p.w === 'noise') {
        const n = c.createBufferSource(), f = c.createBiquadFilter()
        n.buffer = noise(c); n.loop = true; n.loopEnd = LOOP
        f.type = 'bandpass'; f.Q.value = 0.8
        f.frequency.setValueAtTime(p.f, from)
        if (p.to) f.frequency.exponentialRampToValueAtTime(p.to, to)
        // This noise is quieter than a tone of the same height.
        const more = c.createGain()
        more.gain.value = 3
        n.connect(f).connect(more).connect(g)
        n.start(from, Math.random() * 4); n.stop(to + 0.05)
      } else {
        const o = c.createOscillator()
        o.type = p.w
        o.frequency.setValueAtTime(p.f, from)
        if (p.to) o.frequency.exponentialRampToValueAtTime(p.to, to)
        o.connect(g)
        o.start(from); o.stop(to + 0.05)
      }
    }
    busy = Math.max(busy, t0 + lengthOf(s) + 0.1)
    sleepLater()
  } catch { /* no audio device */ }
}

let sea: { all: AudioScheduledSourceNode[]; out: GainNode } | null = null
/** A quiet sea, for as long as it is wanted. It comes up slowly and goes out slowly. */
export function setSea(on: boolean, volume = 0.5) {
  try {
    if (!on) {
      if (!sea || !ctx) return
      const { all, out } = sea, t = ctx.currentTime
      sea = null
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.5)
      for (const n of all) n.stop(t + 3)
      busy = Math.max(busy, t + 3)
      sleepLater()
      return
    }
    const c = awake()
    clearTimeout(rest)
    if (!sea) {
      const out = c.createGain(), low = c.createBiquadFilter(), body = c.createGain(), n = c.createBufferSource()
      out.gain.value = 0
      n.buffer = noise(c); n.loop = true; n.loopEnd = LOOP
      low.type = 'lowpass'; low.frequency.value = 420; body.gain.value = 0.6
      n.connect(low).connect(body).connect(out).connect(c.destination)
      const all: AudioScheduledSourceNode[] = [n]
      // Two slow swells that never quite meet, so no two waves are the same.
      for (const [hz, to, by] of [[0.083, body.gain, 0.3], [0.117, body.gain, 0.17], [0.083, low.frequency, 190]] as const) {
        const o = c.createOscillator(), g = c.createGain()
        o.frequency.value = hz; g.gain.value = by
        o.connect(g).connect(to); o.start(); all.push(o)
      }
      n.start()
      sea = { all, out }
    }
    sea.out.gain.setTargetAtTime(volume * 0.16, c.currentTime, 1.6)
  } catch { /* no audio device */ }
}
