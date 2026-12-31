import { expect, test, vi } from 'vitest'
import { appWindows, positionsOf } from '../electron/app-windows'
import { MAC_MIXER, mixerInput } from '../electron/mixer'
import { fitPanel, workspaceOf } from '../src/core/workspaces'

test('a workspace stays visible when an external monitor is gone', () => {
  const box = { show: 'buddy', x: -1600, y: 1000, width: 1800, height: 400 }
  expect(workspaceOf([box])).toEqual([box])
  expect(fitPanel(box, { x: 0, y: 40, width: 1200, height: 720 })).toEqual({ x: 0, y: 360, width: 1200, height: 400 })
  expect(workspaceOf([box, box])).toBeNull()
  expect(workspaceOf([{ ...box, width: 0 }])).toBeNull()
  expect(workspaceOf([{ ...box, show: 'other' }])).toBeNull()
  expect(workspaceOf(Array.from({ length: 7 }, (_, i) => ({ ...box, show: 'w:' + i })))).toBeNull()
})
test('app level changes need a process id with start time and a whole percentage', () => {
  const id = '812-638123456789012345'
  expect(mixerInput(undefined)).toEqual({ id: '', level: 0 })
  expect(mixerInput({ id, level: 0 })).toEqual({ id, level: 0 })
  for (const bad of ['812', '812-5 ', '-40', 1, '']) expect(mixerInput({ id: bad, level: 50 })).toBeNull()
  for (const level of [-1, 101, 0.5, '80', NaN]) expect(mixerInput({ id, level })).toBeNull()
})

test('Mac mixer only changes the selected playing app', () => {
  expect(mixerInput({ id: 'Music', level: 0 }, true)).toEqual({ id: 'Music', level: 0 })
  for (const id of ['Finder', 'Music ', '812-5', '', 'music']) expect(mixerInput({ id, level: 50 }, true)).toBeNull()
  expect(mixerInput({ id: 'Spotify', level: 101 }, true)).toBeNull()
  const music = { running: () => true, playerState: () => 'playing', soundVolume: 55 }
  const spotify = { ...music, playerState: () => 'paused' }
  const run = new Function('Application', MAC_MIXER + '\nreturn run')((name: string) => {
    const player = name === 'Music' ? music : spotify
    return { ...player, get soundVolume() { return () => player.soundVolume }, set soundVolume(v: number | (() => number)) { player.soundVolume = Number(v) } }
  })
  expect(JSON.parse(run(['Spotify', '10'])).rows).toEqual([{ id: 'Music', name: 'Music', level: 55 }])
  expect(spotify.soundVolume).toBe(55)
  expect(JSON.parse(run(['Music', '0'])).rows[0].level).toBe(0)
})

test('other windows stay local, require permission and confirmation and match the display layout', async () => {
  const pos = { id: '12-5678-123', x: -100, y: 0, width: 400, height: 300 }
  expect(positionsOf([null, { ...pos, x: Infinity }, { ...pos, id: 'text' }, { ...pos, title: 'ignore' }, pos])).toEqual([pos])
  let allowed = false, screens = 'one', yes = false
  const run = vi.fn(async () => [pos])
  const other = appWindows(() => allowed, () => screens, async () => yes, run)
  expect((await other.use('save')).ok).toBe(false)
  allowed = true
  expect((await other.use({ id: pos.id })).ok).toBe(false)
  expect(run).not.toHaveBeenCalled()
  expect(await other.use('save')).toEqual({ ok: true, data: 1 })
  expect(await other.use('restore')).toEqual({ ok: true, data: -1 })
  screens = 'two'
  yes = true
  expect((await other.use('restore')).ok).toBe(false)
  expect(run).toHaveBeenCalledTimes(1)
  screens = 'one'
  expect(await other.use('restore')).toEqual({ ok: true, data: 1 })
  expect(run).toHaveBeenLastCalledWith([pos], expect.any(AbortSignal))
  other.clear()
  expect((await other.use('restore')).ok).toBe(false)
})

test('revoking window access during confirmation stops the restore', async () => {
  const run = vi.fn(async () => [{ id: '1-2', x: 0, y: 30, width: 400, height: 300 }])
  const other = appWindows(() => true, () => 'one', async () => { other.clear(); return true }, run)
  await other.use('save')
  expect((await other.use('restore')).ok).toBe(false)
  expect(run).toHaveBeenCalledTimes(1)
})
