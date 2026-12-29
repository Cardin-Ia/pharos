import { describe, expect, it } from 'vitest'
import { choose, createVoice, spoken, TONE, VOICE, type VoiceWorld } from '../src/buddies/voice'

const v = (voiceURI: string, lang = 'en-US', o = {}) => ({ voiceURI, name: voiceURI, lang, localService: true, default: false, ...o }) as SpeechSynthesisVoice
const on = { ...VOICE, on: true }
function stub(voices: SpeechSynthesisVoice[]) {
  const said: any[] = []
  const cbs: Record<string, () => void> = {}
  const listen = { addEventListener: (k: string, cb: () => void) => { cbs[k] = cb }, removeEventListener: (k: string) => { delete cbs[k] } }
  const s = { voices, stops: 0, said, cbs, page: { hidden: false, ...listen }, clock: 0 }
  const world = { synth: { getVoices: () => s.voices, speak: (u: any) => said.push(u), cancel: () => { s.stops++ }, ...listen }, utter: (text: string) => ({ text }), page: s.page, lang: 'en' } as unknown as VoiceWorld
  return { s, voice: createVoice(world, () => s.clock) }
}

describe('voice', () => {
  it('is off unless it was turned on', () => {
    expect(VOICE.on).toBe(false)
    const { s, voice } = stub([v('a')]); voice.speak('Hello.', 'wick', VOICE); expect(s.said).toHaveLength(0)
  })
  it('gives each buddy a voice of its own', () => {
    const { s, voice } = stub([v('a')])
    for (const who of ['wick', 'gus', 'pinch', 'bob'] as const) voice.speak('Hello.', who, on)
    expect(new Set(s.said.map((u) => `${u.pitch} ${u.rate}`)).size).toBe(4)
    expect(s.said[3]).toMatchObject({ text: 'Hello.', volume: 0.8, ...TONE.bob, voice: { voiceURI: 'a' } })
    for (const { pitch, rate } of Object.values(TONE)) { expect(pitch).toBeGreaterThanOrEqual(0); expect(pitch).toBeLessThanOrEqual(2); expect(rate).toBeGreaterThan(0.5); expect(rate).toBeLessThan(1.5) }
  })
  it('stops one line before it starts the next', () => { const { s, voice } = stub([v('a')]); voice.speak('One.', 'gus', on); voice.speak('Two.', 'gus', on); expect(s.stops).toBe(1); s.said[1].onend(); voice.stop(); expect(s.stops).toBe(1) })
  it('waits for voices that load late, but not for long', () => {
    const { s, voice } = stub([])
    voice.speak('Hello.', 'wick', on); expect(s.said).toHaveLength(0)
    s.voices = [v('a')]; s.clock = 300; s.cbs.voiceschanged!(); expect(s.said.map((u) => u.text)).toEqual(['Hello.'])
    s.cbs.voiceschanged!(); expect(s.said).toHaveLength(1)
    const late = stub([]); late.voice.speak('Hello.', 'wick', on); late.s.voices = [v('a')]; late.s.clock = 9000; late.s.cbs.voiceschanged!(); expect(late.s.said).toHaveLength(0)
  })
  it('forgets a waiting line once it is told to stop', () => { const { s, voice } = stub([]); voice.speak('Hello.', 'wick', on); voice.stop(); s.voices = [v('a')]; s.cbs.voiceschanged!(); expect(s.said).toHaveLength(0) })
  it('goes silent when the page is hidden', () => {
    const { s, voice } = stub([v('a')])
    voice.speak('Hello.', 'wick', on); s.page.hidden = true; s.cbs.visibilitychange!(); expect(s.stops).toBe(1)
    voice.speak('Hello.', 'wick', on); expect(s.said).toHaveLength(1)
  })
  it('never picks a voice that sends the words away by itself', () => {
    const away = v('cloud', 'en-US', { localService: false, default: true })
    expect(choose([away], null, 'en')).toBeNull()
    expect(choose([away, v('a', 'de-DE'), v('b', 'en_GB')], null, 'en')!.voiceURI).toBe('b')
    expect(choose([away, v('b')], 'cloud', 'en')!.voiceURI).toBe('cloud')
    expect(choose([v('b'), v('c', 'en-GB', { default: true })], 'gone', 'en')!.voiceURI).toBe('c')
    const { s, voice } = stub([away]); voice.speak('Essay is due.', 'wick', on); expect(s.said).toHaveLength(0)
  })
  it('reads signs as words', () => { expect(spoken('12° now, *up* to 18° ☔ https://a.example/b?c')).toBe('12 degrees now, up to 18 degrees a link') })
  it('does nothing where there is no speech', () => {
    const voice = createVoice({ synth: null, utter: null, page: null, lang: 'en' })
    expect(voice.can).toBe(false); expect(voice.voices()).toEqual([]); voice.speak('Hello.', 'bob', on); voice.stop(); voice.dispose()
    expect(createVoice().can).toBe(false)
  })
  it('cleans up after itself', () => { const { s, voice } = stub([v('a')]); let n = 0; voice.onVoices(() => { n++ }); s.cbs.voiceschanged!(); expect(n).toBe(1); voice.dispose(); expect(Object.keys(s.cbs)).toEqual([]) })
})
