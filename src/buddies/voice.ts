import type { BuddyId } from '../store/settings'
import type { VoiceSetting } from './habits'

/** Reads a buddy's lines out loud with the voices that are installed on this device. Off until somebody turns it on. */

export { VOICE, type VoiceSetting } from './habits'
/** The same voice, but each of them talks in its own way. */
export const TONE: Record<BuddyId, { pitch: number; rate: number }> = { wick: { pitch: 1.2, rate: 0.98 }, gus: { pitch: 0.85, rate: 1.18 }, pinch: { pitch: 1.6, rate: 0.92 }, bob: { pitch: 0.55, rate: 0.86 },
  otto: { pitch: 0.95, rate: 1.1 }, pip: { pitch: 1.3, rate: 1.12 }, finn: { pitch: 1.45, rate: 1.2 }, mochi: { pitch: 1.35, rate: 0.8 }, pearl: { pitch: 1.5, rate: 0.85 }, rusty: { pitch: 0.7, rate: 1 },
  skipper: { pitch: 0.65, rate: 0.8 }, nova: { pitch: 1.7, rate: 1 }, inky: { pitch: 1.05, rate: 0.95 }, pebble: { pitch: 1.4, rate: 1.05 }, echo: { pitch: 1.25, rate: 1.2 }, barnaby: { pitch: 0.5, rate: 0.82 }, wisp: { pitch: 1.16, rate: 0.86 } }

type Synth = Pick<SpeechSynthesis, 'getVoices' | 'speak' | 'cancel'> & Partial<Pick<SpeechSynthesis, 'addEventListener' | 'removeEventListener'>>
export interface VoiceWorld {
  synth: Synth | null
  utter: ((text: string) => SpeechSynthesisUtterance) | null
  page: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> | null
  /** What the page is written in. */
  lang: string
}
const here = (): VoiceWorld => ({
  synth: typeof speechSynthesis === 'undefined' ? null : speechSynthesis,
  utter: typeof SpeechSynthesisUtterance === 'undefined' ? null : (text) => new SpeechSynthesisUtterance(text),
  page: typeof document === 'undefined' ? null : document, lang: 'en',
})

type Listed = Pick<SpeechSynthesisVoice, 'voiceURI' | 'lang' | 'localService' | 'default'>
/**
 * Which voice to use. Some browsers also list voices that send every word to a server. What a buddy says can hold the
 * title of a deadline, so one of those is only used when it was picked by hand.
 */
export function choose<V extends Listed>(voices: V[], uri: string | null, lang: string): V | null {
  const picked = uri ? voices.find((v) => v.voiceURI === uri) : undefined
  if (picked) return picked
  const code = (l: string) => l.toLowerCase().replace('_', '-')
  const near = voices.filter((v) => v.localService && code(v.lang).split('-')[0] === code(lang).split('-')[0])
  return near.find((v) => v.default) ?? near.find((v) => code(v.lang) === code(lang)) ?? near[0] ?? null
}
/** Signs that would be read out by their name. */
export const spoken = (text: string) => text.replace(/(-?\d+)°/g, '$1 degrees').replace(/\p{Extended_Pictographic}|[\u200d\ufe0f*_`#|<>]/gu, ' ').replace(/https?:\S+/g, 'a link').replace(/\s+/g, ' ').trim()

export interface Voice {
  /** Whether this browser can speak at all. */
  can: boolean
  voices(): SpeechSynthesisVoice[]
  /** Says one line and stops the one before it. Does nothing while it is off, the page is hidden, or no voice fits. */
  speak(text: string, who: BuddyId, setting: VoiceSetting): void
  stop(): void
  /** Hears when the list of voices changes. Many browsers fill it a moment after the page has loaded. */
  onVoices(cb: () => void): () => void
  dispose(): void
}
/** A line that has waited this long for a voice would come out of nowhere. */
const LATE = 2000

export function createVoice(world: VoiceWorld = here(), now: () => number = () => Date.now()): Voice {
  const { synth, utter, page, lang } = world
  if (!synth || !utter) return { can: false, voices: () => [], speak: () => {}, stop: () => {}, onVoices: () => () => {}, dispose: () => {} }
  let waiting: { text: string; who: BuddyId; setting: VoiceSetting; at: number } | null = null
  // Kept here until it is over. Chrome loses an utterance nobody holds on to, and with it the end of the sentence.
  let current: SpeechSynthesisUtterance | null = null
  const heard = new Set<() => void>()
  const stop = () => { waiting = null; if (current) { current = null; synth.cancel() } }
  const speak: Voice['speak'] = (text, who, setting) => {
    stop()
    const words = spoken(text)
    if (!setting.on || !words || page?.hidden || !(setting.volume > 0)) return
    const all = synth.getVoices()
    if (!all.length) { waiting = { text, who, setting, at: now() }; return }
    const voice = choose(all, setting.uri, lang)
    if (!voice) return
    const u = utter(words)
    u.voice = voice; u.lang = voice.lang
    u.volume = Math.min(1, setting.volume); u.pitch = TONE[who].pitch; u.rate = TONE[who].rate
    u.onend = u.onerror = () => { if (current === u) current = null }
    current = u
    synth.speak(u)
  }
  const changed = () => {
    const w = waiting
    if (w && synth.getVoices().length) { waiting = null; if (now() - w.at < LATE) speak(w.text, w.who, w.setting) }
    for (const cb of heard) cb()
  }
  const hidden = () => { if (page!.hidden) stop() }
  synth.addEventListener?.('voiceschanged', changed)
  page?.addEventListener('visibilitychange', hidden)
  return {
    can: true, voices: () => synth.getVoices(), speak, stop,
    onVoices: (cb) => { heard.add(cb); return () => heard.delete(cb) },
    dispose: () => { stop(); heard.clear(); synth.removeEventListener?.('voiceschanged', changed); page?.removeEventListener('visibilitychange', hidden) },
  }
}
