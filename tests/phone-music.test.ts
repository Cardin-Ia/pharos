// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'

const player = vi.hoisted(() => ({ command: vi.fn(async (): Promise<string | null> => null), now: null as object | null }))
vi.mock('../src/engine/player', async (old) => ({ ...(await old<object>()), command: player.command, nowOn: () => player.now, heard: () => (player.now ? [{ okAt: 1 }] : []), listen: async () => [] }))
import { hubNow, obey } from '../src/engine/phones'
import { keyNow } from '../src/engine/keys'
import { runAction } from '../src/engine/run'
import { needsDesktop } from '../src/core/actions'
import type { Action } from '../src/core/types'
import { useDeck } from '../src/store/deck'

const a: Action = { id: 'm', label: 'Music', icon: 'music', color: '#ffffff', steps: [{ type: 'media', cmd: 'next' }], shows: { of: 'playing' } }
beforeEach(() => {
  player.command.mockClear(); player.now = null
  const d = useDeck.getState()
  useDeck.setState({ boards: { [d.pages[0]!]: { ...d.boards[d.pages[0]!]!, slots: [{ kind: 'action', id: 's', action: a } as never] } } }); d.trust(a)
})

it('steers whatever plays, also a connected service, from a phone and from the deck', async () => {
  obey({ do: 'media', cmd: 'toggle' })
  expect(player.command).toHaveBeenCalledWith('toggle')
  expect(needsDesktop(a)).toBe(false)
  expect(await runAction('m')).toBe(true)
  expect(player.command).toHaveBeenLastCalledWith('next')
  player.command.mockResolvedValueOnce('Nothing is playing.')
  expect(await runAction('m')).toBe(false)
})
it('shows the same song everywhere, and nothing when nobody knows', () => {
  expect(hubNow().playing).toBeNull(); expect(keyNow(a)).toEqual({ off: true })
  player.now = { title: 'One', artist: 'Band', app: 'Spotify', playing: true }
  expect(hubNow().playing).toMatchObject({ title: 'One', app: 'Spotify', playing: true }); expect(keyNow(a)).toEqual({ on: true })
})
