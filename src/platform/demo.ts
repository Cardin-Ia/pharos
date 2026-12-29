import { safeUrl } from '../core/notify'
import { toast } from '../store/ui'
import type { NowPlaying, Platform } from './types'

/** What the pretend player is doing. The demo feed shows it and the pretend controls change it. */
const TRACKS: [string, string][] = [['Harbor Lights', 'The Night Ferries'], ['Slack Water', 'Ines and the Tide'], ['Fog Signal in D', 'Marrow Point']]
let track = 0
let playing = true
export const demoTrack = (): NowPlaying => ({ title: TRACKS[track]![0], artist: TRACKS[track]![1], app: 'Demo', playing })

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
    ask: async () => off, keep: async () => off,
    request: async (s) => { would(`send a ${s.method} request to ${new URL(s.url).hostname}`); return { ok: true, data: '' } },
    calendar: async () => off, github: async () => off, tokens: async () => off, officialUsage: async () => off, stats: async () => off,
    mail: { connect: async () => off, fetch: async () => off },
    media: {
      read: async () => ({ ok: true, data: demoTrack() }),
      send: async (c) => { if (c === 'toggle') playing = !playing; else track = (track + (c === 'next' ? 1 : TRACKS.length - 1)) % TRACKS.length },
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
