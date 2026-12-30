import { create } from 'zustand'
import type { BuddyId } from '../store/settings'
import { ALL, CACHE, OWN, RATE, TOTAL, voiceFor, type FromWorker, type ToWorker } from './natural'
import { spoken } from './voice'

/** Whether the natural voices are here. `away` until somebody fetches them. */
export type Has = 'asking' | 'away' | 'coming' | 'here' | 'cannot'
export interface NaturalState { has: Has; /** From 0 to 1 while they are coming. */ part: number; /** What went wrong, in one sentence. */ wrong: string | null }
const WHY = {
  net: 'The download did not get through. Check the connection and try again.', space: 'There is not enough free space for the voices in this browser.',
  gone: 'The browser has removed the voices. They have to be downloaded again.', broken: 'The natural voices did not start on this device.',
}
const SLOW = 'The natural voices take too long on this device.'
const BIG = 'The natural voices need more memory than this device can spare.'

type Pipe = Pick<Worker, 'postMessage' | 'terminate'> & { onmessage: ((e: MessageEvent<FromWorker>) => void) | null; onerror: ((e: any) => void) | null }
export interface Player { /** False when the browser does not let a page make a sound yet. */ start(): Promise<boolean>; add(data: Float32Array<ArrayBuffer>, volume: number, over: () => void): void; stop(): void }
export interface NaturalWorld {
  can: boolean
  /** Known to be too small before anything is tried. */
  weak: boolean
  worker(): Pipe
  player(): Player
  cache: { has(): Promise<boolean>; drop(): Promise<void> }
  notes: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  others: Pick<BroadcastChannel, 'postMessage'> & { onmessage: ((e: MessageEvent) => void) | null } | null
  now(): number
}

/** Plays pieces of sound one after the other without a gap. */
function player(): Player {
  const c = new AudioContext()
  let playing: AudioBufferSourceNode[] = [], next = 0
  return {
    async start() { if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]); return (c.state as string) === 'running' },
    add(data, volume, over) {
      const b = c.createBuffer(1, data.length, RATE), s = c.createBufferSource(), g = c.createGain()
      b.copyToChannel(data, 0); s.buffer = b; g.gain.value = volume
      s.connect(g).connect(c.destination)
      next = Math.max(next, c.currentTime + 0.03); s.start(next); next += b.duration
      playing.push(s)
      s.onended = () => { playing = playing.filter((x) => x !== s); over(); if (!playing.length) setTimeout(() => { if (!playing.length) void c.suspend() }, 800) }
    },
    stop() { for (const s of playing) { s.onended = null; s.stop() } playing = []; next = 0; void c.suspend() },
  }
}
const here = (): NaturalWorld => {
  const browser = typeof window !== 'undefined' && typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && typeof AudioContext !== 'undefined' && 'caches' in window && 'locks' in navigator
  const memory = browser ? (navigator as { deviceMemory?: number }).deviceMemory : undefined
  const phone = browser && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600
  return {
    can: browser, weak: (memory ?? 8) < 3 || (phone && navigator.hardwareConcurrency < 4),
    worker: () => new Worker(new URL('./voice-worker.ts', import.meta.url), { type: 'module' }) as Pipe, player,
    cache: {
      has: async () => { if (!await caches.has(CACHE)) return false; const c = await caches.open(CACHE), urls = new Set((await c.keys()).map((r) => r.url)); return ALL.every((f) => urls.has(f.url)) },
      drop: async () => { await caches.delete(CACHE) },
    },
    notes: browser ? localStorage : { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    others: typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('pharos:voice') : null, now: () => performance.now(),
  }
}
/** How long the model stays in memory after its last word. */
const REST = 4 * 60_000
/** A line that took this long to make would come out of nowhere. */
const LATE = 15_000
const TRIED = 'pharos:voice.tried', TOO_SLOW = 'pharos:voice.slow'

export function createNatural(w: NaturalWorld = here()) {
  const state = create<NaturalState>(() => ({ has: w.can ? 'asking' : 'cannot', part: 0, wrong: w.can ? null : 'This browser cannot run the natural voices.' }))
  let pipe: Pipe | null = null, loud: Player | null = null, rest: ReturnType<typeof setTimeout> | undefined
  let count = 0
  let line: { n: number; at: number; volume: number; left: number; made: boolean; first: boolean; started?: () => void } | null = null
  let slow = 0

  const letGo = () => { clearTimeout(rest); if (pipe) { pipe.onmessage = pipe.onerror = null; pipe.terminate(); pipe = null } w.notes.removeItem(TRIED) }
  const later = () => { clearTimeout(rest); rest = setTimeout(letGo, REST) }
  const hush = () => { line = null; loud?.stop() }
  const wrong = (why: string, has: Has) => { hush(); letGo(); state.setState({ has, wrong: why, part: 0 }) }
  const over = () => { if (line?.made && !line.left) line = null }

  function heard(m: FromWorker) {
    if (m.is === 'progress') state.setState({ part: Math.min(1, m.bytes / TOTAL) })
    else if (m.is === 'got') { letGo(); state.setState({ has: 'here', part: 1, wrong: null }); w.others?.postMessage('look') }
    // Noted before the big step. When the page does not survive it twice, it is not tried a third time.
    else if (m.is === 'loading') w.notes.setItem(TRIED, `${+(w.notes.getItem(TRIED) ?? 0) + 1}`)
    else if (m.is === 'loaded') w.notes.removeItem(TRIED)
    else if (m.is === 'failed') wrong(WHY[m.why], m.why === 'broken' ? 'cannot' : 'away')
    else if (m.is === 'end') { if (line?.n === m.n) { line.made = true; over() } later() }
    else {
      const seconds = m.data.length / RATE
      slow = m.ms / 1000 > seconds * 3.5 ? slow + 1 : 0
      if (slow >= 3) { w.notes.setItem(TOO_SLOW, '1'); wrong(SLOW, 'cannot'); return }
      const l = line
      if (l?.n !== m.n) return
      if (l.first && w.now() - l.at > LATE) { stop(); return }
      l.left++
      if (l.first) { l.first = false; l.started?.() }
      loud!.add(m.data as Float32Array<ArrayBuffer>, l.volume, () => { if (line === l) { l.left--; over() } })
    }
  }
  function open() {
    if (pipe) return pipe
    pipe = w.worker()
    pipe.onmessage = (e) => heard(e.data)
    pipe.onerror = () => wrong(state.getState().has === 'coming' ? WHY.net : WHY.broken, state.getState().has === 'coming' ? 'away' : 'cannot')
    return pipe
  }
  const send = (m: ToWorker) => open().postMessage(m)
  const stop = () => { if (!line) return; hush(); pipe?.postMessage({ do: 'stop' } satisfies ToWorker) }

  /** Looks what is kept here. Loads nothing. */
  async function look() {
    if (!w.can || state.getState().has === 'coming') return
    const no = w.weak || +(w.notes.getItem(TRIED) ?? 0) >= 2 ? BIG : w.notes.getItem(TOO_SLOW) ? SLOW : null
    if (no) { state.setState({ has: 'cannot', wrong: no }); return }
    const has = await w.cache.has().catch(() => false)
    if (state.getState().has !== 'coming') state.setState({ has: has ? 'here' : 'away' })
  }
  if (w.others) w.others.onmessage = (e) => {
    // Only one window keeps the model in memory: the one that spoke last.
    if (e.data === 'mine') { if (state.getState().has === 'here') { stop(); letGo() } } else if (e.data === 'look') void look()
  }
  return {
    state, look, stop,
    busy: () => !!line,
    /** Fetches everything, once somebody has asked for it. */
    get() { if (!w.can || w.weak || state.getState().has === 'coming') return; letGo(); w.notes.removeItem(TOO_SLOW); slow = 0; state.setState({ has: 'coming', part: 0, wrong: null }); send({ do: 'get' }) },
    cancel() { if (state.getState().has === 'coming') { letGo(); state.setState({ has: 'away', part: 0 }) } },
    async drop() { stop(); letGo(); w.notes.removeItem(TOO_SLOW); await w.cache.drop().catch(() => {}); state.setState({ has: 'away', part: 0, wrong: null }); w.others?.postMessage('look') },
    /** `started` is called with the first sound, which is a moment after the words are on screen. */
    async speak(text: string, who: BuddyId, volume: number, own?: Partial<Record<BuddyId, string>>, started?: () => void) {
      stop()
      const words = spoken(text)
      if (!words || state.getState().has !== 'here') return
      const l = line = { n: ++count, at: w.now(), volume: Math.min(1, volume), left: 0, made: false, first: true, started }
      loud ??= w.player()
      if (!await loud.start()) { if (line === l) line = null; return }
      if (line !== l) return
      clearTimeout(rest)
      if (!pipe) w.others?.postMessage('mine')
      send({ do: 'make', n: l.n, text: words, voice: voiceFor(who, own).id, speed: OWN[who].speed })
    },
    /** For a device that did not manage. The person may have closed something. */
    again() { w.notes.removeItem(TRIED); w.notes.removeItem(TOO_SLOW); slow = 0; state.setState({ has: 'asking', wrong: null }); return look() },
    weak: w.weak,
    dispose() { stop(); letGo() },
  }
}
export type Natural = ReturnType<typeof createNatural>
