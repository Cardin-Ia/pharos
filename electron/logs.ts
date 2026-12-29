import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { Worker } from 'node:worker_threads'
import { HOME_VARIABLE, LOG_ROOTS } from '../src/core/tokens/roots'
import type { ScanResult } from '../src/core/tokens/types'
import type { Platform, Result } from '../src/platform/types'

export function logRoots(env: NodeJS.ProcessEnv, platform: NodeJS.Platform) {
  const home = env[platform === 'win32' ? HOME_VARIABLE.win32 : HOME_VARIABLE.linux] || homedir()
  return LOG_ROOTS.flatMap(({ provider, env: name, defaults, override, files, metadata }) => {
    const base = env[name]
    return (base ? override : defaults).map((folder) => ({
      provider, path: resolve(base || home, folder), files, metadata,
    }))
  })
}

export type LogRoot = ReturnType<typeof logRoots>[number]

/** One lazy worker owns the in-memory cache. Concurrent windows share a scan. */
export function createLogs({ env = process.env, platform = process.platform, workerPath = join(__dirname, 'logs-worker.cjs') } = {}) {
  let worker: Worker | undefined
  let pending: Promise<Result<ScanResult>> | undefined
  let finish: ((result: Result<ScanResult>) => void) | undefined

  function stop() {
    const old = worker
    worker = undefined
    void old?.terminate()
    finish?.({ ok: false, error: 'The local usage scan stopped. Try again.' })
    pending = finish = undefined
  }

  function start() {
    const thread = new Worker(workerPath, { workerData: logRoots(env, platform) })
    const failed = () => { if (worker === thread) stop() }
    thread.once('error', failed)
    thread.once('exit', failed)
    thread.on('message', (result: Result<ScanResult>) => {
      if (worker !== thread) return
      thread.unref()
      finish?.(result)
      pending = finish = undefined
    })
    return thread
  }

  const tokens: Platform['tokens'] = () => {
    if (pending) return pending
    const scan = pending = new Promise<Result<ScanResult>>((resolve) => { finish = resolve })
    try {
      worker ??= start()
      worker.ref()
      worker.postMessage('scan')
    } catch { stop() }
    return scan
  }
  return { tokens, stop }
}
