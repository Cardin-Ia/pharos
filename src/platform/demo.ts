import { safeUrl } from '../core/notify'
import { toast } from '../store/ui'
import { say } from './channel'
import { PREFIX } from './storage'
import type { NowPlaying, Platform } from './types'

/** What the pretend player is doing. The demo feed shows it and the pretend controls change it. */
const TRACKS: [string, string, string, number][] = [['Harbor Lights', 'The Night Ferries', 'Last Boat Out', 186e3], ['Slack Water', 'Ines and the Tide', 'Low Moon', 242e3], ['Fog Signal in D', 'Marrow Point', 'Keepers', 315e3]]
let [track, playing, volume] = [0, true, 0.6]
let since = { at: Date.now(), from: 48e3 }
/** Kept where a pop-out finds it too, so that it plays the same song at the same place. */
const KEY = `${PREFIX}player`
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify([track, playing, volume, since.at, since.from])) } catch { /* Then each window has its own. */ } }
const look = () => {
  try {
    const [t, p, v, at, from] = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    if (TRACKS[t] && typeof p === 'boolean' && [v, at, from].every(Number.isFinite) && at <= Date.now()) { [track, playing, volume] = [t, p, v]; since = { at, from } } else keep()
  } catch { keep() }
}
const played = () => since.from + (playing ? Date.now() - since.at : 0)
const jump = (from: number) => { since = { at: Date.now(), from }; keep() }
const go = (by: number) => { track = (track + by + TRACKS.length) % TRACKS.length; jump(0) }
export const demoTrack = (): NowPlaying => {
  look()
  if (played() >= TRACKS[track]![3]) go(1)
  const [title, artist, album, length] = TRACKS[track]!
  return { title, artist, album, app: 'Demo', playing, length, position: played(), positionAt: Date.now(), volume, can: ['toggle', 'next', 'previous', 'seek', 'volume'] }
}

const off = { ok: false, error: 'Demo mode is not connected to anything.' } as const
const would = (what: string) => toast(`Demo: this would ${what}.`)

/** Demo mode looks the same and touches nothing: no sites, no requests, no keys, no computer. */
export function demoPlatform(real: Platform): Platform {
  return {
    ...real,
    openUrl: (u) => { const s = safeUrl(u); if (s) would(`open ${new URL(s).hostname}`) },
    erase: async () => {},
    secrets: { set: async () => off, clear: async () => {}, present: async () => ({ github: false, ical: false, anthropicAdmin: false, openaiAdmin: false, xaiManagement: false, gmail: false }) },
    deck: { approve: async () => true, approvals: async () => ({}), sync: () => {}, begin: async () => ({ ok: true, data: 'demo' }), runStep: async () => { would('run a step on your computer'); return { ok: true, data: 'Demo mode. Nothing was run.' } } },
    signIn: async () => off, finishSignIn: async () => off, signOut: async () => {}, control: async () => off,
    ask: async () => off, keep: async () => off,
    request: async (s) => { would(`send a ${s.method} request to ${new URL(s.url).hostname}`); return { ok: true, data: '' } },
    calendar: async () => off, github: async () => off, tokens: async () => off, officialUsage: async () => off, stats: async () => off,
    mail: { connect: async () => off, fetch: async () => off },
    media: {
      read: async () => ({ ok: true, data: demoTrack() }),
      send: async (c, v = 0) => {
        look()
        if (c === 'toggle') { const at = played(); playing = !playing; jump(at) }
        else if (c === 'seek') jump(v)
        else if (c === 'volume') { volume = v; keep() }
        else if (c === 'previous' && played() > 3000) jump(0)
        else go(c === 'next' ? 1 : -1)
        say({ demoPlayer: true })
      },
    },
    settings: { get: async () => null, set: async () => off },
    volume: async () => off, watchFront: () => {},
    hotkeys: async () => [], webhookToken: async () => null,
    phone: { info: async () => null, revoke: async () => {}, publish: () => {} },
    notify: () => {},
    // The clock and the window mode still work. Signals, phones and hotkeys from outside do not reach a demo.
    on: ((event: 'tick' | 'mode', cb: never) => (event === 'tick' || event === 'mode' ? real.on(event as 'tick', cb) : () => {})) as Platform['on'],
  }
}
