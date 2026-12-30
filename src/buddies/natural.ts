import type { BuddyId } from '../store/settings'

/** What the natural voices are made of, and which one belongs to whom. Small, so that asking about them loads nothing. */
export interface NaturalVoice { id: string; name: string; about: string }
/** The better ones of the American voices of Kokoro. Names and marks are from its own list. */
export const NATURAL: NaturalVoice[] = [
  { id: 'af_heart', name: 'Heart', about: 'warm' },
  { id: 'af_bella', name: 'Bella', about: 'lively' },
  { id: 'af_nicole', name: 'Nicole', about: 'soft, close to a whisper' },
  { id: 'af_aoede', name: 'Aoede', about: 'clear' },
  { id: 'af_kore', name: 'Kore', about: 'firm' },
  { id: 'af_sarah', name: 'Sarah', about: 'even' },
  { id: 'am_michael', name: 'Michael', about: 'steady' },
  { id: 'am_fenrir', name: 'Fenrir', about: 'full' },
  { id: 'am_puck', name: 'Puck', about: 'cheeky' },
]
/** An earnest lamp, a loud gull, a shy crab and a buoy that nothing shakes. */
export const OWN: Record<BuddyId, { voice: string; speed: number }> = { wick: { voice: 'af_heart', speed: 1 }, gus: { voice: 'am_puck', speed: 1.12 }, pinch: { voice: 'af_nicole', speed: 1 }, bob: { voice: 'am_michael', speed: 0.88 },
  otto: { voice: 'am_fenrir', speed: 1.08 }, pip: { voice: 'af_kore', speed: 1.1 }, finn: { voice: 'am_puck', speed: 1.2 }, mochi: { voice: 'af_nicole', speed: 0.85 }, pearl: { voice: 'af_aoede', speed: 0.9 }, rusty: { voice: 'am_michael', speed: 1.05 },
  skipper: { voice: 'am_fenrir', speed: 0.82 }, nova: { voice: 'af_bella', speed: 1.02 }, inky: { voice: 'af_aoede', speed: 0.98 }, pebble: { voice: 'af_sarah', speed: 1.08 }, echo: { voice: 'af_bella', speed: 1.18 }, barnaby: { voice: 'am_michael', speed: 0.82 }, wisp: { voice: 'af_sarah', speed: 0.88 } }
export const voiceFor = (who: BuddyId, own?: Partial<Record<BuddyId, string>>) => NATURAL.find((v) => v.id === own?.[who]) ?? NATURAL.find((v) => v.id === OWN[who].voice)!

// Both addresses name one exact version, so what is behind them never changes.
const MODEL = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/1939ad2a8e416c0acfeecc08a694d14ef25f2231/'
const WORDS = 'https://cdn.jsdelivr.net/gh/hexgrad/misaki@fba1236595f2d2bf21d414ba6e57d25256afada3/misaki/data/'
export const FILES = {
  model: { url: `${MODEL}onnx/model_quantized.onnx`, size: 92_361_116 },
  gold: { url: `${WORDS}us_gold.json`, size: 3_000_469 },
  silver: { url: `${WORDS}us_silver.json`, size: 3_099_517 },
}
export const voiceUrl = (id: string) => `${MODEL}voices/${id}.bin`
export const VOICE_SIZE = 522_240
/** The part that runs the model comes from Pharos itself, under a name of its own in the cache. */
export const ENGINE = { url: 'https://pharos.invalid/voice-engine-1.31.1.wasm', size: 14_848_852 }
export const ALL = [FILES.gold, FILES.silver, ...NATURAL.map((v) => ({ url: voiceUrl(v.id), size: VOICE_SIZE })), ENGINE, FILES.model]
export const TOTAL = ALL.reduce((n, f) => n + f.size, 0)
export const CACHE = 'pharos-voice-1'
export const RATE = 24_000

export type ToWorker = { do: 'get' } | { do: 'make'; n: number; text: string; voice: string; speed: number } | { do: 'stop' }
export type FromWorker =
  | { is: 'progress'; bytes: number } | { is: 'got' } | { is: 'loading' } | { is: 'loaded' }
  | { is: 'sound'; n: number; data: Float32Array; ms: number } | { is: 'end'; n: number } | { is: 'failed'; why: 'net' | 'space' | 'gone' | 'broken' }
