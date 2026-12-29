import { describe, expect, it } from 'vitest'
import { MAC } from '../electron/stats'
import { createPlayback, type Command } from '../src/core/playback'
import type { NowPlaying } from '../src/platform/types'

/** A pretend player with a clock of its own. `lag` is how long it takes to do what it is told. */
function player({ lag = 0, playing = true, deaf = false, fails = '' as string, age = 0 } = {}) {
  let now = 0
  const songs = ['One', 'Two', 'Three']
  let real: { song: number; playing: boolean } = { song: 0, playing }
  const due: [number, () => void][] = []
  const tick = (ms: number) => { now += ms; for (const [at, f] of due.splice(0)) { if (at <= now) f(); else due.push([at, f]) } }
  const track = (): NowPlaying => ({ title: songs[real.song]!, artist: 'Band', app: 'Player', playing: real.playing })
  let shown: NowPlaying | null = track()
  const sent: Command[] = []
  /** What a person sees on the button at every change. */
  const icons: string[] = []
  const p = createPlayback({
    shown: () => shown, age: () => age,
    read: async () => { tick(10); shown = track() },
    wait: async (ms) => tick(ms),
    send: async (c) => {
      sent.push(c); tick(10)
      if (fails) return { ok: false, error: fails }
      if (!deaf) due.push([now + lag, () => { if (c === 'toggle') real.playing = !real.playing; else real = { song: (real.song + (c === 'next' ? 1 : 2)) % 3, playing: true } }])
      return { ok: true, data: track() }
    },
  })
  p.subscribe(() => icons.push(`${shown?.playing ? 'pause' : 'play'}${p.get().pending ? ', waiting' : ''}`))
  return { p, sent, icons, now: () => now, shown: () => shown, byHand: (on: boolean) => { real.playing = on } }
}

describe('the controls of a player', () => {
  it('pause turns into play, and play into pause', async () => {
    const t = player()
    await t.p.press('toggle')
    expect(t.shown()?.playing).toBe(false)
    expect(t.icons).toEqual(['pause, waiting', 'play'])
    await t.p.press('toggle')
    expect(t.shown()?.playing).toBe(true)
    expect(t.icons.slice(2)).toEqual(['play, waiting', 'pause'])
    expect(t.p.get()).toEqual({ pending: null, trouble: null })
  })
  it('waits for a slow player, and shows the old state as unsettled until then', async () => {
    const t = player({ lag: 1800 })
    await t.p.press('toggle')
    expect(t.icons).toEqual(['pause, waiting', 'play'])
    expect(t.now()).toBeLessThan(3000)
  })
  it('goes to the next track and back', async () => {
    const t = player({ lag: 300 })
    await t.p.press('next'); expect(t.shown()?.title).toBe('Two')
    await t.p.press('previous'); expect(t.shown()?.title).toBe('One')
  })
  it('does not start music again that was already paused in the player itself', async () => {
    const t = player({ age: 2500 })
    t.byHand(false)
    await t.p.press('toggle')
    expect(t.sent).toEqual([])
    expect(t.shown()?.playing).toBe(false)
  })
  it('says so when the player does not react, and keeps the true icon', async () => {
    const t = player({ deaf: true })
    const seen: [string, number][] = []
    t.p.subscribe(() => { const { trouble } = t.p.get(); if (trouble) seen.push([trouble, t.now()]) })
    await t.p.press('toggle')
    expect(seen).toEqual([['The player did not react.', expect.any(Number)]])
    expect(seen[0]![1]).toBeLessThan(4000)
    expect(t.icons).not.toContain('play')
  })
  it('passes on what went wrong, and takes the next command again', async () => {
    const t = player({ fails: 'Not allowed.' })
    const seen: (string | null)[] = []
    t.p.subscribe(() => seen.push(t.p.get().trouble))
    await t.p.press('toggle')
    expect(seen).toContain('Not allowed.')
    expect(t.shown()?.playing).toBe(true)
    await t.p.press('next')
    expect(t.sent).toEqual(['toggle', 'next'])
  })
  it('a helper that breaks off leaves nothing waiting', async () => {
    const p = createPlayback({ shown: () => null, age: () => 0, read: async () => {}, wait: async () => {}, send: () => Promise.reject(new Error('gone')) })
    await p.press('toggle')
    expect(p.get().pending).toBeNull()
  })
  it('takes one command at a time', async () => {
    const t = player({ lag: 200 })
    await Promise.all([t.p.press('toggle'), t.p.press('toggle'), t.p.press('next')])
    expect(t.sent).toEqual(['toggle'])
  })
})

describe('the Mac script', () => {
  const ask = (players: Record<string, string>, ...args: string[]) => {
    const app = (n: string) => ({
      running: () => n in players, playerState: () => players[n], currentTrack: { name: () => `${n} song`, artist: () => 'Band' },
      playpause: () => { players[n] = players[n] === 'playing' ? 'paused' : 'playing' }, nextTrack: () => {}, previousTrack: () => {},
    })
    return JSON.parse(new Function('Application', `${MAC}; return run`)(app)(args)) as NowPlaying | null
  }
  it('stays with the player that was just paused when another one is open too', () => {
    const players = { Spotify: 'paused', Music: 'playing' }
    expect(ask(players, 'toggle', '')).toMatchObject({ app: 'Music', playing: false })
    expect(ask(players, 'read', 'Music')).toMatchObject({ app: 'Music', playing: false })
    expect(ask(players, 'toggle', 'Music')).toMatchObject({ app: 'Music', playing: true })
    expect(players.Spotify).toBe('paused')
  })
})
