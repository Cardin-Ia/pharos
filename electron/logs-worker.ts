import { parentPort, workerData } from 'node:worker_threads'
import { createScanner } from './logs-scan'

const scan = createScanner(workerData)
parentPort!.on('message', () => {
  try { parentPort!.postMessage({ ok: true, data: scan() }) }
  catch { parentPort!.postMessage({ ok: false, error: 'Could not read local usage logs.' }) }
})
