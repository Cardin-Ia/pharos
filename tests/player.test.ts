import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { createMedia, MAC, readMedia } from '../electron/stats'
import { lineAt, lyricsFrom, plainSong, readTimed } from '../src/core/lyrics'
import { createPlayback, type Command } from '../src/core/playback'
import { choose, clockOf, placeOf, type Heard } from '../src/core/player'
import type { NowPlaying } from '../src/platform/types'

const NOW = 1_800_000_000_000
const song = (o: Partial<NowPlaying> = {}): NowPlaying => ({ title: 'One', artist: 'Band', app: 'Player', playing: true, ...o })
const from = (id: string, now: NowPlaying | null, o: Partial<Heard> = {}): Heard => ({ from: id, name: id, now, error: null, okAt: NOW, good: 20e3, ...o })

describe('which player is shown', () => {
  it('is the one that plays, and stays the same one when that is paused', () => {
    const a = from('system', song({ title: 'A', playing: false })), b = from('x', song({ title: 'B' }))
    expect(choose([a, b], '', '', NOW)!.from).toBe('x')
    b.now!.playing = false
    expect(choose([a, b], '', 'x', NOW)!.from).toBe('x'); expect(choose([a, b], '', '', NOW)!.from).toBe('system')
  })
  it('is the chosen one or none', () => { const a = from('system', song()); expect(choose([a, from('x', null)], 'x', '', NOW)).toBeNull(); expect(choose([], '', '', NOW)).toBeNull() })
  it('gives way when it has not been heard from, and says so when there is no other', () => {
    const old = from('x', song({ title: 'Old' }), { okAt: NOW - 60e3 }); expect(choose([old, from('system', song({ playing: false }))], '', 'x', NOW)!.from).toBe('system'); expect(choose([old], '', '', NOW)).toMatchObject({ stale: true, track: { title: 'Old' } })
  })
  it('puts Spotify on this computer and in the account together, each with what it can do', () => {
    const here = from('system', song({ app: 'Spotify', cover: 'data:image/png;base64,AA', can: ['toggle', 'next', 'previous'], cannot: 'No volume here.', position: 5000, positionAt: NOW, length: 9000 }))
    const far = from('s1', song({ app: 'Spotify', title: 'one', cover: 'https://i/x', volume: 0.4, device: 'Desk', url: 'https://open.spotify.com/track/1', can: ['toggle', 'next', 'volume', 'seek'], position: 1000, positionAt: NOW, length: 9000 }))
    const s = choose([here, far], '', '', NOW)!
    expect(s.via).toEqual({ toggle: 'system', next: 'system', previous: 'system', volume: 's1', seek: 's1' }); expect(s.track).toMatchObject({ title: 'One', cover: 'data:image/png;base64,AA', volume: 0.4, device: 'Desk', position: 5000 })
    far.now!.title = 'Two'; expect(choose([here, far], '', '', NOW)!.via).toEqual({ toggle: 'system', next: 'system', previous: 'system' })
    far.now!.title = 'One'; far.okAt = NOW - 60e3; expect(choose([here, far], '', '', NOW)!.via.volume).toBeUndefined()
  })
  it('never takes another song with the same title for the same one', () => {
    const here = from('system', song({ app: 'Spotify', title: 'Home', artist: 'Band', length: 200e3, can: ['toggle'] }))
    const far = (o: Partial<NowPlaying>) => from('s1', song({ app: 'Spotify', title: 'Home', artist: 'Band', length: 200e3, volume: 0.4, cover: 'https://i/x', can: ['toggle', 'volume'], ...o }))
    for (const other of [{ artist: 'Somebody else' }, { length: 240e3 }, { artist: '' }]) {
      const s = choose([here, far(other)], '', 'system', NOW)!
      expect(s.via).toEqual({ toggle: 'system' }); expect(s.track.volume).toBeNull(); expect(s.track.cover).toBeUndefined()
    }
    for (const same of [{}, { length: 201e3 }, { length: undefined }, { artist: 'Band, Guest' }]) expect(choose([here, far(same)], '', 'system', NOW)!.via.volume).toBe('s1')
  })
  it('never takes the same song somewhere else for the same player', () => {
    const at = (t: number, o: Partial<NowPlaying> = {}, ago = 0) => song({ app: 'Spotify', length: 200e3, position: t, positionAt: NOW - ago, can: ['toggle'], ...o })
    const by = (here: NowPlaying, far: NowPlaying, o: Partial<Heard> = {}) => choose([from('system', here), from('s1', { ...far, volume: 0.4, can: ['toggle', 'volume'] }, { good: 75e3, ...o })], '', 'system', NOW)!.via.volume
    // Paused far into it on another account, or playing in another place of it.
    expect(by(at(12e3), at(140e3, { playing: false }))).toBeUndefined(); expect(by(at(12e3), at(12e3, { playing: false }))).toBeUndefined(); expect(by(at(12e3), at(140e3))).toBeUndefined()
    // An answer from a while ago has moved on since, whether or not it says when it was true.
    expect(by(at(60e3), at(40e3, {}, 20e3))).toBe('s1'); expect(by(at(60e3), at(40e3, { positionAt: undefined }), { okAt: NOW - 20e3 })).toBe('s1'); expect(by(at(60e3), at(60e3, {}, 20e3))).toBeUndefined()
    expect(by(at(60e3, { playing: false }), at(61e3, { playing: false }, 50e3))).toBe('s1')
    // One that does not say where it is.
    expect(by(at(60e3), at(0, { position: undefined }))).toBe('s1')
  })
  it('shows the volume of the one it would change', () => {
    const here = from('system', song({ app: 'Spotify', volume: 0.9, can: ['toggle'] })), far = from('s1', song({ app: 'Spotify', volume: 0.4, can: ['toggle', 'volume'] }))
    const s = choose([here, far], '', 'system', NOW)!
    expect(s.via.volume).toBe('s1'); expect(s.track.volume).toBe(0.4)
  })
  it('knows how far the song is, without going past its end or making up a place', () => {
    const t = song({ position: 1000, positionAt: NOW, length: 5000 })
    expect([placeOf(t, NOW + 1500), placeOf(t, NOW + 9000), placeOf({ ...t, playing: false }, NOW + 1500), placeOf(song(), NOW)]).toEqual([2500, 5000, 1000, null]); expect([clockOf(186_000), clockOf(3_729_000), clockOf(900)]).toEqual(['3:06', '1:02:09', '0:00'])
  })
})

describe('sliders', () => {
  const player = ({ deaf = false } = {}) => {
    let now = NOW; let real = song({ position: 0, positionAt: NOW, length: 200e3, volume: 0.5 }); let shown = real; const sent: [Command, number | undefined][] = []
    const p = createPlayback({ shown: () => shown, age: () => 0, now: () => now, read: async () => { now += 10; shown = real }, wait: async (ms) => { now += ms }, send: async (c, v) => { sent.push([c, v]); await null; if (deaf) return; real = c === 'seek' ? { ...real, position: v, positionAt: now } : c === 'volume' ? { ...real, volume: v } : { ...real, playing: !real.playing } } })
    return { p, sent, shown: () => shown }
  }
  it('move the song and the volume, all the way down too', async () => { const t = player(); await t.p.press('seek', 90e3); await t.p.press('volume', 0); await t.p.press('seek', 0); expect(t.sent).toEqual([['seek', 90e3], ['volume', 0], ['seek', 0]]); expect(t.shown()).toMatchObject({ position: 0, volume: 0 }); expect(t.p.get().trouble).toBeNull() })
  it('moved while something else is under way, count with where they end up', async () => { const t = player(); await Promise.all([t.p.press('toggle'), t.p.press('volume', 0.7), t.p.press('volume', 0.9), t.p.press('next')]); expect(t.sent).toEqual([['toggle', undefined], ['volume', 0.9]]) })
  it('say so when nothing moved', async () => { const t = player({ deaf: true }); const heard: unknown[] = []; t.p.subscribe(() => heard.push(t.p.get().trouble)); await t.p.press('volume', 1); expect(heard).toContain('The player did not react.') })
})

describe('what the computer says about its player', () => {
  const line = (o: object) => { const r = readMedia(JSON.stringify({ title: 'One', artist: 'Band', app: 'chrome.exe', playing: true, ...o }), NOW); if (!r.ok) throw new Error(r.error); return r.data! }
  it('is taken over as far as it makes sense', () => {
    expect(line({ album: 'All', length: 200_000, position: 1000, positionAt: NOW - 5000, can: 'toggle', cover: 'data:image/png;base64,iVBO', url: 'spotify:track:4uLU6h' })).toMatchObject({ album: 'All', length: 200_000, position: 1000, positionAt: NOW - 5000, can: ['toggle'], cover: 'data:image/png;base64,iVBO', url: 'https://open.spotify.com/track/4uLU6h' })
    const odd = line({ length: 0, position: 5, positionAt: -11_644_473_600_000, volume: 7, can: ['read', 'toggle', 'format c:'], cover: 'data:text/html;base64,AAAA', url: 'javascript:1', album: 3 })
    expect(odd).toMatchObject({ can: ['toggle'], cover: '' }); expect([odd.length, odd.position, odd.volume, odd.url, odd.album]).toEqual([undefined, undefined, undefined, undefined, undefined])
  })
  it('keeps the picture of a song until the next one', async () => {
    const says = [{ title: 'A', cover: 'https://x/a.jpg' }, { title: 'A' }, { title: 'B' }, { title: 'B', cover: 'https://x/b.jpg' }, { title: 'B', cover: '' }]
    const m = createMedia({ platform: 'darwin', script: async () => JSON.stringify({ artist: '', app: 'Music', playing: true, ...says.shift() }) }); const covers = []
    for (let i = 0; i < 5; i++) { const r = await m.read(); covers.push(r.ok && r.data?.cover) }
    expect(covers).toEqual(['https://x/a.jpg', 'https://x/a.jpg', undefined, 'https://x/b.jpg', undefined])
  })
  it('only ever gets a known word and a number in range', async () => {
    const script = vi.fn(async (_c: string, _last: string, _v?: number) => 'null'); const m = createMedia({ platform: 'darwin', script })
    for (const [c, v] of [['seek', -1], ['seek', '5; calc'], ['seek', undefined], ['volume', 2], ['volume', NaN], ['toggle', 5], ['read', undefined], ['constructor', undefined]] as const) expect((await m.send(c, v)).ok).toBe(false)
    expect(script).not.toHaveBeenCalled(); await m.send('seek', 1234.6); await m.send('volume', 0.333); await m.send('toggle'); expect(script.mock.calls.map((c) => [c[0], c[2]])).toEqual([['seek', 1235], ['volume', 0.33], ['toggle', undefined]])
    const asked: string[] = [], start = () => { const h = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), kill() {} }); h.stdin.on('data', (d) => { asked.push(String(d)); h.stdout.write('null\n') }); return h as any }
    const w = createMedia({ platform: 'win32', start }); expect((await w.send('volume', '1; calc')).ok).toBe(false); expect((await w.send('volume', 0.5)).ok).toBe(true); w.stop(); expect(asked).toEqual(['volume 0.5\n'])
  })
  it('on a Mac covers both players, and one that is not installed', () => {
    const ask = (players: Record<string, any>, ...args: string[]) => JSON.parse(new Function('Application', `${MAC}; return run`)((n: string) => { if (!players[n]) throw new Error("Application can't be found."); return players[n] })(args)) as NowPlaying | null
    const app = { at: 12.5, loud: 40, running: () => true, playerState: () => 'playing', currentTrack: { name: () => 'One', artist: () => 'Band', album: () => 'All', duration: () => 200_000, artworkUrl: () => 'https://i.scdn.co/x', spotifyUrl: () => 'spotify:track:1' } } as any
    Object.defineProperty(app, 'playerPosition', { get: () => () => app.at, set: (v) => { app.at = v } }); Object.defineProperty(app, 'soundVolume', { get: () => () => app.loud, set: (v) => { app.loud = v } })
    expect(ask({ Spotify: app }, 'read', '')).toMatchObject({ position: 12_500, length: 200_000, volume: 0.4, cover: 'https://i.scdn.co/x' }); expect(ask({ Spotify: app }, 'seek', '', '60000')).toMatchObject({ position: 60_000 }); expect(ask({ Spotify: app }, 'volume', '', '0.9')).toMatchObject({ volume: 0.9 })
    app.currentTrack.duration = () => 200; app.currentTrack.artworkUrl = undefined; expect(ask({ Music: app }, 'read', '')).toMatchObject({ app: 'Music', length: 200_000 }); expect(ask({}, 'read', '')).toBeNull()
  })
})

describe('lyrics', () => {
  it('are read with their times, repeats and offset', () => {
    const l = readTimed('[ar:Band]\n[offset:+500]\n[00:01.50]First <00:02.00> line\n[00:10.00][00:05.25]Again\n[01:02:50]\nno time')
    expect(l).toEqual([{ at: 1000, text: 'First line' }, { at: 4750, text: 'Again' }, { at: 9500, text: 'Again' }, { at: 62000, text: '' }]); expect([lineAt(l, 0), lineAt(l, 1000), lineAt(l, 9499), lineAt(l, 1e9)]).toEqual([-1, 0, 1, 3])
  })
  it('say what kind they are, and never pretend', () => {
    expect(lyricsFrom({ instrumental: true, plainLyrics: 'x' }).kind).toBe('instrumental'); expect(lyricsFrom({ syncedLyrics: '', plainLyrics: 'a\nb' })).toEqual({ kind: 'plain', lines: ['a', 'b'] }); expect(lyricsFrom({ syncedLyrics: '[00:01.00]', plainLyrics: null }).kind).toBe('none'); expect(lyricsFrom(null).kind).toBe('none')
  })
  it('are asked for under the plain name too', () => {
    expect(plainSong('Heroes - 2017 Remaster', 'David Bowie')).toEqual({ title: 'Heroes', artist: 'David Bowie' }); expect(plainSong('Get Lucky (feat. Pharrell Williams)', 'Daft Punk, Pharrell Williams')).toEqual({ title: 'Get Lucky', artist: 'Daft Punk' }); expect(plainSong('Semi-Charmed Life', 'Third Eye Blind')).toBeNull(); expect(plainSong('Live and Let Die', 'Wings')).toBeNull(); expect(plainSong('Alive', 'Pearl Jam')).toBeNull()
  })
})
