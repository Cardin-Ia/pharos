import type { BuddyId } from '../store/settings'
import { voiceFor } from './natural'
import { createNatural, type Has, type Natural } from './natural-voice'
import { choose, createVoice, type Voice, type VoiceSetting } from './voice'

/** Decides which voice says a line: a natural one, a good one of the device, or nobody. */
type Listed = Pick<SpeechSynthesisVoice, 'voiceURI' | 'name' | 'lang' | 'localService' | 'default'>
/** How good a voice of the device is, going by the names their makers give the better ones. 0 is the robotic kind. */
export const grade = (name: string) => (/compact|espeak/i.test(name) ? 0 : /natural|neural|premium/i.test(name) ? 3 : /siri|enhanced/i.test(name) ? 2 : /google/i.test(name) ? 1 : 0)
/** The best one that stays on this device. Those that send every word to a server are only used when picked by hand. */
export function best<V extends Listed>(all: V[], uri: string | null, lang = 'en'): V | null {
  const picked = uri && all.find((v) => v.voiceURI === uri)
  if (picked) return picked
  const near = all.filter((v) => v.localService && v.lang.toLowerCase().split(/[-_]/)[0] === lang)
  const top = Math.max(0, ...near.map((v) => grade(v.name)))
  return choose(near.filter((v) => grade(v.name) === top), null, lang)
}
export const kindOf = (s: VoiceSetting) => s.kind ?? (s.uri ? 'system' : 'natural')
export type Speaking<V> = { by: 'natural'; name: string } | { by: 'system'; voice: V } | { by: 'nobody'; why: 'none' | 'poor' }
export function whoSpeaks<V extends Listed>(s: VoiceSetting, has: Has, all: V[], who: BuddyId): Speaking<V> {
  if (kindOf(s) === 'natural' && has === 'here') return { by: 'natural', name: voiceFor(who, s.own).name }
  // The natural voices promise that nothing leaves this device, so a voice picked earlier that sends its words away does not step in for them.
  const v = best(all, kindOf(s) === 'system' ? s.uri : null)
  if (!v) return { by: 'nobody', why: 'none' }
  // A robotic voice only speaks when the person asked for the voices of the device.
  return kindOf(s) === 'system' || grade(v.name) > 0 ? { by: 'system', voice: v } : { by: 'nobody', why: 'poor' }
}

export function createSpeaker(system: Voice = createVoice(), natural: Natural = createNatural(), hidden = () => typeof document !== 'undefined' && document.hidden) {
  let asked: Promise<void> | null = null
  let turn = 0
  const look = () => (asked ??= natural.look())
  const stop = () => { turn++; system.stop(); natural.stop() }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) stop() })
  return {
    natural, look, stop,
    can: system.can || natural.state.getState().has !== 'cannot',
    voices: system.voices, onVoices: system.onVoices, busy: natural.busy,
    /** Says one line and stops the one before it. */
    async speak(text: string, who: BuddyId, setting: VoiceSetting, started?: () => void) {
      stop()
      if (!setting.on || hidden() || !(setting.volume > 0)) return
      const mine = turn
      if (kindOf(setting) === 'natural' && natural.state.getState().has === 'asking') { await look(); if (turn !== mine) return }
      const all = system.voices(), by = whoSpeaks(setting, natural.state.getState().has, all, who)
      if (by.by === 'natural') await natural.speak(text, who, setting.volume, setting.own, started)
      // Before the list is there the voice itself waits for it, which is only right for one the person wanted.
      else if (by.by === 'system' || (!all.length && kindOf(setting) === 'system')) system.speak(text, who, by.by === 'system' ? { ...setting, uri: by.voice.voiceURI } : setting)
    },
  }
}
let one: ReturnType<typeof createSpeaker> | null = null
/** The voice of this page. There is one, so that a line never talks over another. */
export const theSpeaker = () => (one ??= createSpeaker())
