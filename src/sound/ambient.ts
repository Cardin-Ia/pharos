import { create } from 'zustand'

/** Steady sounds made on the fly, each with its own loudness. Nothing is loaded and nothing is recorded. */
export const AMBIENT = { rain: 'Rain', sea: 'Sea', wind: 'Wind', fire: 'Fire', cafe: 'Cafe' } as const
export type Ambient = keyof typeof AMBIENT
export const START: Record<string, number> = { rain: 0.6, sea: 0.35 }
export const useAmbient = create<{ on: boolean; until?: number }>(() => ({ on: false }))

let ctx: AudioContext | null = null
let out: GainNode | null = null
let gains: Partial<Record<Ambient, GainNode>> = {}
let levels: Record<string, number> = {}
let drips: ReturnType<typeof setInterval> | undefined
let rest: ReturnType<typeof setTimeout> | undefined
let end: ReturnType<typeof setTimeout> | undefined

function noise(c: AudioContext, brown: boolean) {
  const b = c.createBuffer(2, c.sampleRate * 8, c.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    for (let i = 0, last = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; d[i] = brown ? (last = (last + 0.03 * w) / 1.015) * 5 : w * 0.5 }
    // The end runs into the beginning, so the loop has no seam.
    const n = c.sampleRate / 2
    for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i]! * Math.sqrt(k) + d[d.length - n + i]! * Math.sqrt(1 - k) }
  }
  return b
}
function build(c: AudioContext, to: AudioNode) {
  const [white, brown] = [noise(c, false), noise(c, true)]
  const play = (b: AudioBuffer, rate = 1) => { const n = c.createBufferSource(); n.buffer = b; n.loop = true; n.loopEnd = 7.5; n.playbackRate.value = rate; n.start(0, Math.random() * 7); return n }
  const filter = (type: BiquadFilterType, f: number, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x }
  const gain = (v: number) => { const g = c.createGain(); g.gain.value = v; return g }
  const sway = (hz: number, by: number, p: AudioParam) => { const o = c.createOscillator(), g = gain(by); o.frequency.value = hz; o.connect(g).connect(p); o.start(Math.random()) }
  const all = Object.fromEntries(Object.keys(AMBIENT).map((k) => { const g = gain(0); g.connect(to); return [k, g] })) as Record<Ambient, GainNode>
  // Rain is a bright hiss over a soft roof.
  play(white).connect(filter('highpass', 1300)).connect(filter('lowpass', 7200)).connect(gain(0.2)).connect(all.rain)
  play(brown, 1.3).connect(filter('lowpass', 700)).connect(gain(0.32)).connect(all.rain)
  // Two swells that never quite meet, and the foam that comes with them.
  const wave = gain(0.55), foam = gain(0.045)
  play(brown).connect(filter('lowpass', 520)).connect(wave).connect(all.sea)
  play(white, 0.8).connect(filter('bandpass', 1500, 0.4)).connect(foam).connect(all.sea)
  sway(0.083, 0.3, wave.gain); sway(0.117, 0.16, wave.gain); sway(0.083, 0.04, foam.gain)
  const gust = filter('bandpass', 420, 1.9), blow = gain(0.75)
  play(brown, 1.6).connect(gust).connect(blow).connect(all.wind)
  sway(0.061, 170, gust.frequency); sway(0.149, 90, gust.frequency); sway(0.093, 0.32, blow.gain)
  play(brown, 0.8).connect(filter('lowpass', 210)).connect(gain(0.65)).connect(all.fire)
  // A room of people is a few voices that rise and fall, none of them saying anything.
  for (const [f, hz, v] of [[270, 0.31, 0.5], [420, 0.23, 0.4], [610, 0.41, 0.24], [880, 0.19, 0.14]] as const) { const g = gain(v * 0.7), syl = gain(1); play(brown, 1 + f / 1000).connect(filter('bandpass', f, 3.2)).connect(g).connect(syl).connect(all.cafe); sway(hz, v * 0.35, g.gain); sway(hz * 13 + 1.7, 0.36, syl.gain) }
  return all
}
/** One short sound: a drop, a crackle or a cup. */
function blip(k: Ambient, f: number, len: number, loud: number, type: OscillatorType, to = f) {
  const g0 = gains[k]
  if (!ctx || !g0 || !(levels[k]! > 0)) return
  const t = ctx.currentTime + Math.random() * 0.2
  const o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner()
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len)
  p.pan.value = Math.random() * 1.6 - 0.8
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(g).connect(p).connect(g0); o.start(t); o.stop(t + len + 0.02)
}
function extras() {
  const r = Math.random
  if (r() < 0.75) blip('rain', 900 + r() * 1500, 0.05, 0.03 + r() * 0.03, 'sine', 2000 + r() * 1500)
  for (let i = 0; i < 3; i++) if (r() < 0.5) blip('fire', 500 + r() * 2600, 0.012 + r() * 0.025, 0.06 + r() * 0.18, 'square', 180)
  if (r() < 0.035) { const f = 1900 + r() * 1400; blip('cafe', f, 0.35, 0.035, 'sine'); blip('cafe', f * 2.71, 0.16, 0.014, 'sine') }
}
const put = () => { if (ctx) for (const k of Object.keys(AMBIENT) as Ambient[]) gains[k]?.gain.setTargetAtTime((levels[k] ?? 0) ** 1.6, ctx.currentTime, 0.12) }
export function setLevels(l: Record<string, number>) { levels = l; put() }
export function ambientOn(l: Record<string, number>) {
  try {
    clearTimeout(rest)
    if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0; out.connect(ctx.destination); gains = build(ctx, out) }
    void ctx.resume()
    setLevels(l)
    out!.gain.cancelScheduledValues(ctx.currentTime); out!.gain.setTargetAtTime(0.8, ctx.currentTime, 0.5)
    clearInterval(drips); drips = setInterval(extras, 200)
    useAmbient.setState({ on: true })
  } catch { /* no audio device */ }
}
export function ambientOff() {
  clearInterval(drips); clearTimeout(end)
  useAmbient.setState({ on: false, until: undefined })
  if (!ctx || !out) return
  out.gain.cancelScheduledValues(ctx.currentTime); out.gain.setTargetAtTime(0, ctx.currentTime, 0.35)
  clearTimeout(rest); rest = setTimeout(() => { if (!useAmbient.getState().on) void ctx?.suspend() }, 2200)
}
/** Goes quiet by itself after a while. */
export function ambientFor(minutes: number) {
  clearTimeout(end)
  useAmbient.setState({ until: minutes ? Date.now() + minutes * 60e3 : undefined })
  if (minutes) end = setTimeout(ambientOff, minutes * 60e3)
}
