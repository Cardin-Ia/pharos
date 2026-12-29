/** Every sound is made on the fly with Web Audio, so there are no audio files to license. */
type Note = { f: number; at: number; len: number; type?: OscillatorType; gain?: number; to?: number }

export const SOUNDS: Record<string, { name: string; notes: Note[] }> = {
  lamp: { name: 'Lamp', notes: [{ f: 659, at: 0, len: 0.5 }, { f: 988, at: 0.09, len: 0.8 }] },
  bell: { name: 'Bell buoy', notes: [{ f: 523, at: 0, len: 1.6 }, { f: 1318, at: 0, len: 0.9, gain: 0.35 }, { f: 1975, at: 0, len: 0.5, gain: 0.18 }, { f: 494, at: 0.42, len: 1.5, gain: 0.7 }] },
  horn: { name: 'Foghorn', notes: [{ f: 98, at: 0, len: 1.1, type: 'sawtooth', gain: 0.5, to: 92 }, { f: 147, at: 0, len: 1.1, type: 'triangle', gain: 0.6, to: 138 }] },
  drop: { name: 'Drop', notes: [{ f: 880, at: 0, len: 0.16, to: 440 }] },
  knock: { name: 'Knock', notes: [{ f: 220, at: 0, len: 0.09, type: 'triangle' }, { f: 196, at: 0.13, len: 0.1, type: 'triangle' }] },
  alarm: { name: 'Alarm', notes: [0, 0.18, 0.36].flatMap((at) => [{ f: 880, at, len: 0.13, type: 'square' as const, gain: 0.35 }, { f: 1108, at: at + 0.07, len: 0.1, type: 'square' as const, gain: 0.3 }]) },
  hooray: { name: 'Hooray', notes: [523, 659, 784, 1046].map((f, i) => ({ f, at: i * 0.09, len: i === 3 ? 0.9 : 0.25 })) },
}

let ctx: AudioContext | null = null
export function playSound(id: string, volume = 0.5) {
  const s = SOUNDS[id]
  if (!s || volume <= 0) return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime + 0.02
    const master = ctx.createGain()
    master.gain.value = volume * 0.28
    const soft = ctx.createBiquadFilter()
    soft.type = 'lowpass'
    soft.frequency.value = 4200
    master.connect(soft).connect(ctx.destination)
    for (const n of s.notes) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = n.type ?? 'sine'
      o.frequency.setValueAtTime(n.f, t0 + n.at)
      if (n.to) o.frequency.exponentialRampToValueAtTime(n.to, t0 + n.at + n.len)
      g.gain.setValueAtTime(0.0001, t0 + n.at)
      g.gain.exponentialRampToValueAtTime(n.gain ?? 1, t0 + n.at + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.at + n.len)
      o.connect(g).connect(master)
      o.start(t0 + n.at)
      o.stop(t0 + n.at + n.len + 0.05)
    }
  } catch { /* no audio device */ }
}
