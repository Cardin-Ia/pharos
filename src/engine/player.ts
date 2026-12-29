import { useSyncExternalStore } from 'react'
import { SOURCES } from '../connect'
import { createPlayback } from '../core/playback'
import { choose, type Heard, type Shown } from '../core/player'
import { caps, platform } from '../platform'
import { hear, say } from '../platform/channel'
import { isDemo } from '../platform/storage'
import type { NowPlaying, PlayerCommand } from '../platform/types'
import { broughtBy, nameOf, useBrought, useLinks } from '../store/links'
import { useLive } from '../store/live'
import { refresh, second, useFeed } from './feeds'
import { allLinks, loadLink, useLinked } from './links'

/** The connections that can play something: the ones with buttons of their own. */
const PLAYERS = Object.values(SOURCES).filter((s) => s.signIn?.controls)
export const SYSTEM = 'system'
const here = () => isDemo || caps.nowPlaying
/** The demo has a player of its own, which can be pressed. */
const links = () => (isDemo ? [] : allLinks()).filter((l) => l.on && PLAYERS.some((p) => p.id === l.source))
/** Whether there is anything at all that could say what is playing. */
export const canHear = () => here() || links().length > 0

/** What everyone says right now, going by what is loaded. */
export function heard(): Heard[] {
  const m = useLive.getState().media
  return [
    ...(here() && m.at ? [{ from: SYSTEM, name: 'This computer', now: m.data, error: m.error, okAt: m.okAt, good: 20e3 }] : []),
    ...links().map((l) => { const b = broughtBy(l.id); return { from: l.id, name: nameOf(l), now: b.data as NowPlaying | null, error: b.error, okAt: b.okAt, good: b.data?.playing ? 25e3 : 75e3 } }),
  ]
}
/** The last one shown, for each choice of player, so that pausing one does not bring up another. */
const last = new Map<string, string>()
export function shownFor(want = ''): Shown | null {
  const s = choose(heard(), want, last.get(want))
  if (s) last.set(want, s.from)
  return s
}
/** What is playing for certain, for rules and buddies. */
export const nowOn = (): NowPlaying | null => { const s = shownFor(); return s && !s.stale ? s.track : null }
/** Asks everyone who may know. */
export const listen = () => Promise.all([here() ? refresh('media') : null, ...links().map((l) => loadLink(l.id))])
const ask = (from: string) => (from === SYSTEM ? refresh('media', true) : loadLink(from, true))
export const askAgain = () => Promise.all([here() ? ask(SYSTEM) : null, ...links().map((l) => ask(l.id))])

async function tell(from: string, c: PlayerCommand, value?: number): Promise<unknown> {
  if (from === SYSTEM) return platform.media.send(c, value)
  const l = links().find((x) => x.id === from)
  if (l && second) { say({ play: { from, command: c, value } }); return { ok: true, data: true } }
  return l && platform.control ? platform.control(l.id, l.source, c, value) : { ok: false, error: 'This player is no longer connected.' }
}

if (caps.desktop && platform.role === 'main') hear((w) => { if ('play' in w) void tell(String(w.play.from), w.play.command as PlayerCommand, w.play.value) })

const boards = new Map<string, ReturnType<typeof createPlayback>>()
/** The controls for one choice of player. Every widget with the same choice shares them, so they wait and complain together. */
export function controlsFor(want = '') {
  const old = boards.get(want)
  if (old) return old
  // Kept while a command is under way, so that it is followed up where it was sent, whoever plays by then.
  let to = SYSTEM
  const made = createPlayback({
    shown: () => shownFor(want)?.track ?? null,
    age: () => Date.now() - (shownFor(want)?.okAt ?? 0),
    read: () => { const s = shownFor(want); return Promise.all([...new Set([to, s?.from ?? to])].map(ask)) },
    send: (c, value) => { const by = shownFor(want)?.via[c]; if (!by) return Promise.resolve({ ok: false, error: 'This player does not let Pharos do that.' }); to = by; return tell(by, c, value) },
    wait: (ms) => new Promise((r) => setTimeout(r, ms)),
    // Over the internet it takes longer, and services count how often they are asked.
    looks: () => (to === SYSTEM ? undefined : [350, 700, 1200, 2000]),
  })
  boards.set(want, made)
  return made
}
/** A command from somewhere without a widget, like the command bar. What went wrong comes back as a sentence. */
export async function command(c: PlayerCommand, value?: number): Promise<string | null> {
  await listen()
  if (!shownFor()) return canHear() ? 'Nothing is playing.' : 'No player is connected.'
  const p = controlsFor()
  await p.press(c, value)
  return p.get().trouble
}

/** Keeps every player fresh while something on screen shows one. */
export function usePlayer(want = '') {
  const media = useFeed('media')
  // The list of sources never changes while the app runs, so neither does the number of hooks.
  const linked = PLAYERS.flatMap((s) => useLinked<NowPlaying | null>(s.id))
  const p = controlsFor(want)
  const { pending, trouble } = useSyncExternalStore(p.subscribe, p.get)
  const shown = shownFor(want)
  const all = heard()
  const mine = want ? all.filter((h) => h.from === want) : all
  return {
    shown, pending, trouble, press: p.press, sources: all.map((h) => ({ id: h.from, name: h.name })),
    /** Something could answer, or could once it is asked. */
    able: here() || linked.length > 0,
    loading: !mine.some((h) => h.okAt || h.error) && (media.busy || linked.some((l) => l.feed.busy)),
    error: shown ? null : (mine.length > 0 && mine.every((h) => h.error) ? mine[0]!.error : null),
  }
}
/** For a rule or a buddy: runs `f` whenever anything that is known about music may have changed. */
export function onMusic(f: () => void) {
  const a = useLive.subscribe((s, o) => { if (s.media !== o.media) f() })
  const b = useBrought.subscribe(f)
  const c = useLinks.subscribe(f)
  return () => { a(); b(); c() }
}
