import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { createClips } from '../electron/clips'
import { createDownloads } from '../electron/downloads'
import { clipboardText, defaults, filesOff, permissions } from '../electron/permissions'
import { createSystem } from '../electron/volume'

it('keeps choices independent and never restarts history just because access returns', () => {
  const active = permissions(defaults, { clips: true, appTime: true })
  const quiet = permissions(active, { nativeNotifications: false })
  expect(quiet).toEqual({ ...active, nativeNotifications: false })
  const off = permissions(quiet, { clipboardAccess: false, windowInfo: false, fileWatching: false })
  expect(off).toMatchObject({ clips: false, appTime: false, fileWatching: false, nativeNotifications: false })
  expect(() => permissions(off, { appTime: true })).toThrow('Window info')
  expect(() => permissions(off, { clips: true })).toThrow('Clipboard')
  const back = permissions(off, { clipboardAccess: true, windowInfo: true })
  expect(back).toEqual({ ...defaults, nativeNotifications: false, fileWatching: false })
})

it('denies clipboard reads and writes, including a result that arrives after revocation', async () => {
  let allowed = false
  const board = { readText: vi.fn(async () => 'notes'), writeText: vi.fn(async () => {}) }
  await expect(clipboardText(board, () => allowed, 'test')).rejects.toThrow('Clipboard')
  expect(board.writeText).not.toHaveBeenCalled()
  expect(board.readText).not.toHaveBeenCalled()
  allowed = true
  const pending = clipboardText(board, () => allowed)
  allowed = false
  await expect(pending).rejects.toThrow('Clipboard')
  expect(board.readText).toHaveBeenCalledOnce()
})

it('stops polling the clipboard before looking for a copied file', async () => {
  vi.useFakeTimers()
  try {
    const board = { readText: vi.fn(async () => ''), readFilePath: vi.fn(async () => ''), writeText: async () => {}, has: async () => false }
    const history = createClips(board, 10)
    history.set(true)
    history.set(false)
    await vi.advanceTimersByTimeAsync(100)
    expect(board.readText).toHaveBeenCalledOnce()
    expect(board.readFilePath).not.toHaveBeenCalled()
    expect(history.read()).toEqual({ on: false, list: [], skipped: 0 })
  } finally { vi.useRealTimers() }
})

it('stops a pending front window lookup before asking for its name', async () => {
  vi.useFakeTimers()
  try {
    const run = vi.fn(async () => 'window'), front = vi.fn()
    const system = createSystem({ platform: 'darwin', run, front, every: 10 })
    system.watch(true, true)
    system.stop()
    await vi.advanceTimersByTimeAsync(100)
    expect(run).toHaveBeenCalledOnce()
    expect(front).not.toHaveBeenCalled()
    expect(system.front()).toBeNull()
  } finally { vi.useRealTimers() }
})

it('does not move a file if access stops while a confirmation is open', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'pharos-downloads-'))
  try {
    await writeFile(join(folder, 'notes.txt'), 'test')
    const downloads = createDownloads({ folder, now: () => Date.now() + 20000, ask: async () => {
      downloads.stop()
      return true
    } })
    expect(await downloads.tidy(['notes.txt'])).toEqual(filesOff)
    expect(await readdir(folder)).toEqual(['notes.txt'])
  } finally { await rm(folder, { recursive: true, force: true }) }
})
