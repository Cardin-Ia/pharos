import type { AppDay } from '../src/platform/types'

interface Saved { days: AppDay[] }
interface Dependencies { store: { load(): Saved; save(v: Saved): void; erase(): void }; front(): string | null; /** Seconds since a key or the mouse was touched. */ idle(): number; now?: () => number }
const DAYS = 14
const AWAY = 120
const key = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** Which app was in front, and for how long. It stays in one file on this computer, and nothing is counted while nobody is there. */
export function createAppTime({ store, front, idle, now = Date.now }: Dependencies, every = 10_000) {
  let days = store.load().days ?? []
  let timer: ReturnType<typeof setInterval> | undefined
  let at = 0
  let saved = 0
  const keep = () => { saved = now(); try { store.save({ days }) } catch { /* A full disk loses a few minutes. */ } }
  function look() {
    const t = now()
    const app = front()
    const from = at
    at = t
    // A computer that slept did not use anything.
    if (!app || !from || t - from > every * 3 || t < from || idle() > AWAY) return
    const day = key(t)
    let d = days.at(-1)
    if (d?.day !== day) { d = { day, spans: [] }; days = [...days, d].slice(-DAYS) }
    const s = d.spans.at(-1)
    if (s && s.app === app && from - s.to < every * 2) s.to = t
    else d.spans = [...d.spans, { app, from, to: t }].slice(-2000)
    if (t - saved > 60_000) keep()
  }
  return {
    look,
    set(on: boolean) {
      if (!on) { if (timer) keep(); clearInterval(timer); timer = undefined; at = 0; return }
      timer ??= setInterval(look, every)
    },
    read: () => ({ on: !!timer, days }),
    clear() { days = []; store.erase() },
    stop() { if (timer) keep(); clearInterval(timer); timer = undefined },
  }
}
