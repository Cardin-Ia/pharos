import { dayKey } from '../core/numbers'
import { settings } from '../store/settings'
import { crew, jobOf, matesOf, putOne } from './state'
import { due } from './rhythm'
import { propose, think } from './jobs'

/** Only the main engine checks the local clock. A schedule can prepare an offer, never accept it. */
export function checkJobs(now: number) {
  const s = crew(), main = settings().buddy
  if (!main.on || !s.ways.on) return
  for (const id of matesOf(s, main.id)) {
    const h = s.one[id]?.hours, job = jobOf(s, id)
    if (!job || !h || !due(h, now)) continue
    putOne(id, { hours: { ...h, last: dayKey(now) } })
    if (s.log.some((e) => e.who === id && e.job === job && e.state === 'offer')) continue
    const idea = think(job, now, true)
    if (idea) propose(id, job, idea)
  }
}
