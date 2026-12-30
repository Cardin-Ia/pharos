import * as ort from 'onnxruntime-web/wasm'
import engineUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { ALL, CACHE, ENGINE, FILES, voiceUrl, type FromWorker, type ToWorker } from './natural'
import { pieces, pronounce, tokens, type Said } from './pronounce'

/** Fetches the natural voices and speaks with them, away from the page so that nothing there has to wait. */
const tell = (m: FromWorker, give: Transferable[] = []) => (self as unknown as Worker).postMessage(m, give)
class Bad extends Error { constructor(readonly why: 'net' | 'space' | 'gone' | 'broken') { super(why) } }

async function get() {
  // Two windows that are asked at once fetch it once.
  await navigator.locks.request('pharos:voice-get', async () => {
    const cache = await caches.open(CACHE)
    let done = 0, told = 0
    for (const f of ALL) {
      if (await cache.match(f.url)) { done += f.size; tell({ is: 'progress', bytes: done }); continue }
      const parts: Uint8Array<ArrayBuffer>[] = []
      let n = 0
      try {
        const r = await fetch(f === ENGINE ? engineUrl : f.url, { credentials: f === ENGINE ? 'same-origin' : 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
        if (!r.ok || !r.body) throw new Bad('net')
        for (const reader = r.body.getReader(); ;) {
          const { value, done: over } = await reader.read()
          if (over) break
          parts.push(value); n += value.length
          if (performance.now() - told > 120) { told = performance.now(); tell({ is: 'progress', bytes: done + n }) }
        }
      } catch { throw new Bad('net') }
      if (n !== f.size) throw new Bad('net')
      try { await cache.put(f.url, new Response(new Blob(parts))) } catch { throw new Bad('space') }
      done += n
    }
    tell({ is: 'progress', bytes: done })
  })
  tell({ is: 'got' })
}

async function kept(url: string) {
  const r = await (await caches.open(CACHE)).match(url)
  if (!r) throw new Bad('gone')
  return r
}
const styles = new Map<string, Float32Array>()
async function style(id: string) {
  let s = styles.get(id)
  if (!s) styles.set(id, (s = new Float32Array(await (await kept(voiceUrl(id))).arrayBuffer())))
  return s
}
let ready: Promise<{ model: ort.InferenceSession; find: (w: string) => string | undefined }> | null = null
async function load() {
  tell({ is: 'loading' })
  const [gold, silver] = await Promise.all([FILES.gold, FILES.silver].map(async (f) => new Map(Object.entries(await (await kept(f.url)).json() as Record<string, Said>))))
  const find = (w: string) => { const x = gold!.get(w) ?? silver!.get(w); return typeof x === 'object' ? x.DEFAULT ?? undefined : x }
  // One thread: more need headers that a plain web host does not send.
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmBinary = await (await kept(ENGINE.url)).arrayBuffer()
  const model = await ort.InferenceSession.create(new Uint8Array(await (await kept(FILES.model.url)).arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
  tell({ is: 'loaded' })
  return { model, find }
}

let latest = 0
async function make(m: Extract<ToWorker, { do: 'make' }>) {
  const { model, find } = await (ready ??= load())
  const voice = await style(m.voice)
  for (const p of pieces(m.text)) {
    // Lets a "stop" or a newer line in between two sentences.
    await new Promise((r) => setTimeout(r))
    if (latest !== m.n) return
    const ids = tokens(pronounce(p, find)), t = performance.now()
    if (!ids.length) continue
    const at = ids.length * 256
    const out = await model.run({
      input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...ids, 0], BigInt), [1, ids.length + 2]),
      style: new ort.Tensor('float32', voice.slice(at, at + 256), [1, 256]), speed: new ort.Tensor('float32', [m.speed], [1]),
    })
    const data = Float32Array.from(out.waveform!.data as Float32Array)
    if (latest !== m.n) return
    tell({ is: 'sound', n: m.n, data, ms: performance.now() - t }, [data.buffer])
  }
  tell({ is: 'end', n: m.n })
}

/** One line at a time. The model cannot do two at once. */
let turn: Promise<unknown> = Promise.resolve()
self.onmessage = (e: MessageEvent<ToWorker>) => {
  const m = e.data
  const failed = (x: unknown) => { ready = null; tell({ is: 'failed', why: x instanceof Bad ? x.why : 'broken' }) }
  if (m.do === 'stop') latest = 0
  else if (m.do === 'get') void get().catch(failed)
  else { latest = m.n; turn = turn.then(() => (latest === m.n ? make(m) : undefined)).catch(failed) }
}
