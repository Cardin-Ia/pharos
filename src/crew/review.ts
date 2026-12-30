import type { REVIEWS } from '../link/words'
import { settings } from '../store/settings'
import { toast, ui } from '../store/ui'
import { crew, jobOf, matesOf } from './state'
import { propose, think } from './jobs'

// A paired phone can request a local review, never accept one or receive its content.
export function review(job: keyof typeof REVIEWS, now = Date.now()) {
  const s = settings(), c = crew()
  if (!s.phoneJobs || !s.buddy.on || !c.ways.on) return 'Turn on the desktop crew and Jobs from paired phones first.'
  const mates = matesOf(c, s.buddy.id)
  const who = mates.find((m) => jobOf(c, m) === job) ?? mates[0]
  if (!who) return 'Add a crew member on your computer first.'
  if (c.log.some((e) => e.job === job && (e.state === 'offer' || now - e.at < 60000))) return 'Check the recent review in Crew on your computer.'
  const idea = think(job, now, true)
  if (!idea) return 'This review is unavailable right now.'
  propose(who, job, idea)
  toast('A review requested from your phone is ready.', 'info', { label: 'Open crew', run: () => ui({ sheet: 'crew' }) })
  return null
}
