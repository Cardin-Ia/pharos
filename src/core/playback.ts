import type { NowPlaying } from '../platform/types'

export type Command = 'toggle' | 'next' | 'previous'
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
  send(c: Command): Promise<unknown>
  wait(ms: number): Promise<unknown>
}

/** Older than this, what is on show may have been changed in the player itself. */
const FRESH = 1000
/** Pauses between looks after a command. Most players need a moment, and slow ones a few seconds. */
const LOOKS = [0, 120, 200, 300, 500, 800, 1200]
const MESSAGE = 6000

type Seen = NowPlaying | null
const other = (a: Seen, b: Seen) => a?.app !== b?.app
/** When a command has visibly done its work. */
const DONE: Record<Command, (before: Seen, now: Seen) => boolean> = {
  toggle: (a, b) => a?.playing !== b?.playing || other(a, b),
  next: (a, b) => a?.title !== b?.title || a?.artist !== b?.artist || other(a, b),
  previous: (a, b) => DONE.next(a, b),
}

/**
 * The controls of a player. They never guess: after a command the player is asked until its answer has changed,
 * and what it says is what is shown.
 */
export function createPlayback(io: PlaybackIO) {
  let state: Playback = { pending: null, trouble: null }
  const heard = new Set<() => void>()
  const set = (s: Playback) => { state = s; heard.forEach((f) => f()) }

  async function run(c: Command): Promise<string | null> {
    const seen = io.shown()
    if (io.age() > FRESH) {
      await io.read()
      // Paused in the player itself a moment ago: "pause" is done already, and a toggle would start it again.
      if (c === 'toggle' && DONE.toggle(seen, io.shown())) return null
    }
    const before = io.shown()
    const failed = await io.send(c).then((r) => ((r as { ok?: boolean } | undefined)?.ok === false ? String((r as { error?: string }).error || 'The player did not answer.') : null), () => 'The player did not answer.')
    for (const ms of failed ? [0] : LOOKS) {
      if (ms) await io.wait(ms)
      await io.read()
      if (DONE[c](before, io.shown())) return null
    }
    // "Previous" often starts the same track again, and there may be no next one, so only a toggle has to show.
    return failed ?? (c === 'toggle' ? 'The player did not react.' : null)
  }

  return {
    get: () => state,
    subscribe(f: () => void) { heard.add(f); return () => { heard.delete(f) } },
    /** One command at a time. Presses during another one are left out, or two quick ones would cancel out. */
    async press(c: Command) {
      if (state.pending) return
      set({ pending: c, trouble: null })
      const trouble = await run(c).catch(() => 'The player did not answer.')
      const mine: Playback = { pending: null, trouble }
      set(mine)
      if (trouble) void io.wait(MESSAGE).then(() => { if (state === mine) set({ pending: null, trouble: null }) })
    },
  }
}
