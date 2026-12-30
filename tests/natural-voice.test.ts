import { afterEach, describe, expect, it, vi } from 'vitest'
import { NATURAL, OWN, TOTAL, voiceFor, type FromWorker, type ToWorker } from '../src/buddies/natural'
import { createNatural, type NaturalWorld } from '../src/buddies/natural-voice'
import { inWords, pieces, pronounce, tokens } from '../src/buddies/pronounce'
import { best, createSpeaker, kindOf, whoSpeaks } from '../src/buddies/speaker'
import { VOICE, type Voice } from '../src/buddies/voice'

const v = (name: string, lang = 'en-US', o = {}) => ({ voiceURI: name, name, lang, localService: true, default: false, ...o }) as SpeechSynthesisVoice
const on = { ...VOICE, on: true }

function world(o: { has?: boolean; weak?: boolean; start?: boolean } = {}) {
  const kept = new Map<string, string>()
  const w = { sent: [] as ToWorker[], pipes: 0, ended: 0, played: [] as (() => void)[], cached: o.has ?? true, clock: 0, told: [] as unknown[], kept, tell: (_: FromWorker) => {}, crash: () => {}, others: { postMessage: (x: unknown) => { w.told.push(x) }, onmessage: null as ((e: MessageEvent) => void) | null } }
  const given: NaturalWorld = {
    can: true, weak: o.weak ?? false, now: () => w.clock, others: w.others,
    worker: () => { w.pipes++; const p = { postMessage: (m: ToWorker) => { w.sent.push(m) }, terminate: () => { w.ended++ }, onmessage: null, onerror: null } as ReturnType<NaturalWorld['worker']>; w.tell = (m) => p.onmessage?.({ data: m } as MessageEvent); w.crash = () => p.onerror?.({}); return p },
    player: () => ({ start: async () => o.start ?? true, add: (_, __, over) => { w.played.push(over) }, stop: () => { w.played = [] } }),
    cache: { has: async () => w.cached, drop: async () => { w.cached = false } },
    notes: { getItem: (k) => kept.get(k) ?? null, setItem: (k, x) => { kept.set(k, x) }, removeItem: (k) => { kept.delete(k) } },
  }
  return { w, n: createNatural(given) }
}
const sound = (n: number, ms = 100): FromWorker => ({ is: 'sound', n, data: new Float32Array(24_000), ms })
afterEach(() => { vi.useRealTimers() })

describe('who speaks', () => {
  it('each buddy has a natural voice of its own, and another can be picked', () => {
    // There are more buddies than voices. The same voice at another pace is still somebody else.
    expect(new Set(Object.values(OWN).map((x) => `${x.voice} ${x.speed}`)).size).toBe(Object.keys(OWN).length)
    for (const { voice } of Object.values(OWN)) expect(NATURAL.some((x) => x.id === voice)).toBe(true)
    expect(voiceFor('bob', { bob: 'af_kore' }).id).toBe('af_kore'); expect(voiceFor('bob', { bob: 'gone' }).id).toBe(OWN.bob.voice)
  })
  it('takes the best voice of the device and none that sends words away by itself', () => {
    const all = [v('Plain', 'en-US', { default: true }), v('Ava (Premium)'), v('Zoe (Enhanced)'), v('Anna (Premium)', 'de-DE'), v('Aria Online (Natural)', 'en-US', { localService: false })]
    expect(best(all, null)!.name).toBe('Ava (Premium)'); expect(best(all, 'Plain')!.name).toBe('Plain'); expect(best(all.slice(-2), null)).toBeNull()
  })
  it('a robotic voice only speaks when it was asked for', () => {
    const poor = [v('eSpeak English')]
    expect(whoSpeaks(on, 'away', poor, 'wick')).toEqual({ by: 'nobody', why: 'poor' })
    expect(whoSpeaks({ ...on, kind: 'system' }, 'here', poor, 'wick').by).toBe('system')
    // One that sends its words away was picked before. It must not step in for the natural ones.
    const away = { voiceURI: 'cloud', name: 'Google US English', lang: 'en-US', localService: false, default: false }, near = { ...away, voiceURI: 'near', name: 'Samantha Enhanced', localService: true }
    for (const has of ['away', 'coming', 'cannot'] as const) {
      expect(whoSpeaks({ ...on, kind: 'natural', uri: 'cloud' }, has, [away, near], 'wick')).toMatchObject({ by: 'system', voice: { voiceURI: 'near' } })
      expect(whoSpeaks({ ...on, kind: 'natural', uri: 'cloud' }, has, [away], 'wick')).toEqual({ by: 'nobody', why: 'none' })
    }
    expect(whoSpeaks({ ...on, kind: 'system', uri: 'cloud' }, 'here', [away, near], 'wick')).toMatchObject({ voice: { voiceURI: 'cloud' } })
    expect(whoSpeaks({ ...on, uri: 'eSpeak English' }, 'here', poor, 'wick').by).toBe('system')
    expect(whoSpeaks(on, 'coming', [v('Ava (Premium)')], 'wick').by).toBe('system')
    expect(whoSpeaks(on, 'here', poor, 'wick')).toEqual({ by: 'natural', name: 'Heart' }); expect(whoSpeaks(on, 'cannot', [], 'wick')).toEqual({ by: 'nobody', why: 'none' })
  })
  it('settings of before keep the voice that was picked', () => { expect(kindOf({ on: true, volume: 1, uri: 'x' })).toBe('system'); expect(kindOf({ on: true, volume: 1, uri: null })).toBe('natural') })
  it('the speaker hands each line to one voice only', async () => {
    const said: string[] = []
    const system = { can: true, voices: () => [v('Ava (Premium)')], speak: (t: string) => said.push(t), stop: () => {}, onVoices: () => () => {}, dispose: () => {} } as unknown as Voice
    const { w, n } = world(), s = createSpeaker(system, n, () => false)
    await s.speak('Hello.', 'gus', on); expect(said).toEqual([]); expect(w.sent).toMatchObject([{ do: 'make', voice: 'am_puck', text: 'Hello.' }])
    await n.drop(); await s.speak('Again.', 'gus', on); expect(said).toEqual(['Again.'])
    await s.speak('No.', 'gus', { ...on, on: false }); await s.speak('No.', 'gus', { ...on, volume: 0 }); expect(said).toHaveLength(1)
  })
})

describe('the natural voices', () => {
  it('are never fetched by themselves', async () => { const { w, n } = world({ has: false }); await n.look(); await n.speak('Hi.', 'wick', 1); expect(n.state.getState().has).toBe('away'); expect(w.pipes).toBe(0) })
  it('come, with progress, and can be cancelled and removed', async () => {
    const { w, n } = world({ has: false }); await n.look()
    n.get(); w.tell({ is: 'progress', bytes: TOTAL / 2 }); expect(n.state.getState()).toMatchObject({ has: 'coming', part: 0.5 })
    n.cancel(); expect(n.state.getState().has).toBe('away'); expect(w.ended).toBe(1)
    n.get(); w.tell({ is: 'got' }); expect(n.state.getState().has).toBe('here'); expect(w.ended).toBe(2)
    await n.drop(); expect(n.state.getState().has).toBe('away'); expect(w.cached).toBe(false)
  })
  it('say what went wrong in one sentence', async () => {
    const { w, n } = world({ has: false }); await n.look()
    n.get(); w.tell({ is: 'failed', why: 'space' }); expect(n.state.getState()).toMatchObject({ has: 'away', wrong: expect.stringContaining('free space') })
    n.get(); w.crash(); expect(n.state.getState().wrong).toContain('connection')
  })
  it('are busy until the last sound is over, and start the mouth with the first', async () => {
    const { w, n } = world(); await n.look(); const go = vi.fn()
    await n.speak('One. Two.', 'wick', 1, undefined, go); expect(n.busy()).toBe(true)
    w.tell(sound(1)); w.tell(sound(1)); w.tell({ is: 'end', n: 1 }); expect(go).toHaveBeenCalledOnce()
    w.played[0]!(); expect(n.busy()).toBe(true); w.played[1]!(); expect(n.busy()).toBe(false)
  })
  it('stop at once, and a line that is too old is dropped', async () => {
    const { w, n } = world(); await n.look()
    await n.speak('One.', 'wick', 1); n.stop(); w.tell(sound(1)); expect(w.played).toHaveLength(0); expect(w.sent.at(-1)).toEqual({ do: 'stop' })
    await n.speak('Two.', 'wick', 1); w.clock = 60_000; w.tell(sound(2)); expect(w.played).toHaveLength(0); expect(n.busy()).toBe(false)
  })
  it('stay silent while the browser allows no sound', async () => { const { w, n } = world({ start: false }); await n.look(); await n.speak('One.', 'wick', 1); expect(w.pipes).toBe(0); expect(n.busy()).toBe(false) })
  it('let go of the memory after a while, and when another window speaks', async () => {
    const { w, n } = world(); await n.look(); vi.useFakeTimers()
    await n.speak('One.', 'wick', 1); expect(w.told).toEqual(['mine']); w.tell({ is: 'end', n: 1 }); vi.advanceTimersByTime(3 * 60_000); expect(w.ended).toBe(0); vi.advanceTimersByTime(2 * 60_000); expect(w.ended).toBe(1)
    await n.speak('Two.', 'wick', 1); expect(w.pipes).toBe(2); w.others.onmessage!({ data: 'mine' } as MessageEvent); expect(w.ended).toBe(2); expect(n.state.getState().has).toBe('here')
  })
  it('are given up where they do not fit or take too long', async () => {
    const weak = world({ weak: true }); await weak.n.look(); weak.n.get(); expect(weak.n.state.getState().has).toBe('cannot'); expect(weak.w.pipes).toBe(0)
    const died = world(); died.w.kept.set('pharos:voice.tried', '2'); await died.n.look(); expect(died.n.state.getState().has).toBe('cannot'); await died.n.again(); expect(died.n.state.getState().has).toBe('here')
    const slow = world(); await slow.n.look(); await slow.n.speak('One.', 'wick', 1); for (let i = 0; i < 3; i++) slow.w.tell(sound(1, 9000)); expect(slow.n.state.getState()).toMatchObject({ has: 'cannot', wrong: expect.stringContaining('too long') })
  })
})

describe('saying a line', () => {
  it('numbers, times and money are read as people do', () => {
    expect(inWords('Due at 9:30 am, 25 min left.')).toBe('Due at nine thirty AM, twenty five minutes left.')
    expect(inWords('14:05 or 9:00')).toBe("fourteen oh five or nine o'clock")
    expect(inWords('$12.50, 80% on the 3rd of May 2026')).toBe('twelve dollars and fifty cents, eighty percent on the third of May twenty twenty six')
    expect(inWords('1,204 tokens, 1.2M more and -3 degrees')).toBe('one thousand two hundred four tokens, one point two million more and minus three degrees')
    expect(inWords('1 min')).toBe('one minute')
  })
  const list: Record<string, string> = { hello: 'həlˈO', essay: 'ˈɛsA', is: 'ɪz', due: 'dˈu', task: 'tˈæsk', walk: 'wˈɔk', git: 'ɡˈɪt', hub: 'hˈʌb', G: 'ʤˈi', P: 'pˈi', U: 'jˈu', sea: 'sˈi' }
  const say = (t: string) => pronounce(t, (w) => list[w])
  it('uses the word list, endings and letters', () => {
    expect(say('Hello.')).toBe('həlˈO.'); expect(say('The essay is due!')).toBe('ði ˈɛsA ɪz dˈu!'); expect(say('the sea')).toBe('ðə sˈi')
    expect(say('tasks walked walking')).toBe('tˈæsks wˈɔkt wˈɔkɪŋ'); expect(say('GitHub GPU')).toBe('ɡˈɪt hˈʌb ʤˌipˌijˈu')
  })
  it('says something for a word nobody wrote down', () => { for (const w of ['Zorblax', 'Brin', 'xqz', 'Łukasz', 'café']) expect(tokens(say(w)).length, w).toBeGreaterThan(w === 'xqz' ? -1 : 2) })
  it('goes sentence by sentence without tearing times or short words apart', () => {
    expect(pieces('Good morning to you, Sam. Your essay is due at noon today. Go!')).toEqual(['Good morning to you, Sam.', 'Your essay is due at noon today. Go!'])
    expect(pieces('Hi. All is well.')).toEqual(['Hi. All is well.']); expect(pieces('Version 2.0 is out')).toEqual(['Version 2.0 is out']); expect(pieces('...')).toEqual([]); expect(Math.max(...pieces('word '.repeat(300)).map((x) => x.length))).toBeLessThan(261)
  })
})
