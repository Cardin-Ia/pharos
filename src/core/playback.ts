import type { NowPlaying, PlayerCommand } from '../platform/types'
import { placeOf } from './player'

export type Command = PlayerCommand
/** What the controls show on top of the track itself. `pending` is the command that the player has not answered yet. */
export interface Playback { pending: Command | null; trouble: string | null }

/** Everything outside this file, so that it needs no clock, player or screen of its own. */
export interface PlaybackIO {
  /** The track on show, and how long ago the player last confirmed it. */
  shown(): NowPlaying | null
  age(): number
  /** Asks the player again and shows the answer. Answers to anything asked earlier must no longer count after this. */
  read(): Promise<unknown>
  /** May bring back `{ ok: false, error }`. */
  send(c: Command, value?: number): Promise<unknown>
  wait(ms: number): Promise<unknown>
  now?(): number
  /** The pauses between looks, for a player that is far away and should not be asked as often. */
  looks?(): number[] | undefined
}

/** Older than this, what is on show may have been changed in the player itself. */
const FRESH = 1000
/** Pauses between looks after a command. Most players need a moment, and slow ones a few seconds. */
const LOOKS = [0, 120, 200, 300, 500, 800, 1200]
const MESSAGE = 6000

type Seen = NowPlaying | null
const other = (a: Seen, b: Seen) => a?.app !== b?.app
/** When a command has visibly done its work. */
const DONE: Record<Command, (before: Seen, now: Seen, value: number, at: number) => boolean> = {
  toggle: (a, b) => a?.playing !== b?.playing || other(a, b),
  next: (a, b) => a?.title !== b?.title || a?.artist !== b?.artist || other(a, b),
  previous: (a, b, v, at) => DONE.next(a, b, v, at),
  seek: (a, b, v, at) => { const p = b && placeOf(b, at); return DONE.next(a, b, v, at) || (typeof p === 'number' && Math.abs(p - v) < 2500) },
  volume: (a, b, v) => other(a, b) || (typeof b?.volume === 'number' && Math.abs(b.volume - v) < 0.03),
}

/**
 * The controls of a player. They never guess: after a command the player is asked until its answer has changed,
 * and what it says is what is shown.
 */
export function createPlayback(io: PlaybackIO) {
  let state: Playback = { pending: null, trouble: null }
  const heard = new Set<() => void>()
  const set = (s: Playback) => { state = s; heard.forEach((f) => f()) }

  const now = io.now ?? Date.now
  /** The last slider that was moved while another command was on its way. */
  let after: { c: Command; value: number } | null = null

  async function run(c: Command, value = 0): Promise<string | null> {
    const seen = io.shown()
    if (io.age() > FRESH) {
      await io.read()
      // Paused in the player itself a moment ago: "pause" is done already, and a toggle would start it again.
      if (c === 'toggle' && DONE.toggle(seen, io.shown(), 0, 0)) return null
    }
    const before = io.shown()
    const failed = await io.send(c, value === 0 && c !== 'seek' && c !== 'volume' ? undefined : value).then((r) => ((r as { ok?: boolean } | undefined)?.ok === false ? String((r as { error?: string }).error || 'The player did not answer.') : null), () => 'The player did not answer.')
    for (const ms of failed ? [0] : (io.looks?.() ?? LOOKS)) {
      if (ms) await io.wait(ms)
      await io.read()
      if (DONE[c](before, io.shown(), value, now())) return null
    }
    // "Previous" often starts the same track again, and there may be no next one, so those do not have to show.
    return failed ?? (c === 'next' || c === 'previous' ? null : 'The player did not react.')
  }

  return {
    get: () => state,
    subscribe(f: () => void) { heard.add(f); return () => { heard.delete(f) } },
    /** One command at a time. Presses during another one are left out, or two quick ones would cancel out. A slider that was moved comes after it. */
    async press(c: Command, value?: number) {
      if (state.pending) { if (value !== undefined) after = { c, value }; return }
      set({ pending: c, trouble: null })
      let trouble = await run(c, value).catch(() => 'The player did not answer.')
      while (after) { const next: { c: Command; value: number } = after; after = null; set({ pending: next.c, trouble: null }); trouble = await run(next.c, next.value).catch(() => 'The player did not answer.') }
      const mine: Playback = { pending: null, trouble }
      set(mine)
      if (trouble) void io.wait(MESSAGE).then(() => { if (state === mine) set({ pending: null, trouble: null }) })
    },
  }
}
