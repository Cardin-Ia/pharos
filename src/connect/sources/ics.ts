import { parseICal } from '../../core/ical'
import { safeUrl } from '../../core/notify'
import { agenda, distinct, sample, span, type Agenda } from '../calendar'
import { source, Trouble } from '../types'

export default source<Agenda>({
  ...agenda, id: 'ics', name: 'Calendar link', many: true,
  about: 'A private or public iCalendar link, including Apple iCloud. Add one connection per link.',
  steps: [],
  note: 'Not tried with a real account.',
  fields: {}, own: ['url'], keys: { url: { name: 'Calendar URL', placeholder: 'webcal://…' } },
  hosts: (_, keys) => [new URL(keys.url.replace(/^webcal:/i, 'https:')).host],
  async load(io) {
    const { from, to } = span(io.now, io.day)
    const text = await io.text('{{url}}')
    let limit
    try {
      if (!/^BEGIN:VCALENDAR\s*$/im.test(text)) throw new Error()
      const events = parseICal(text, from, to, undefined, () => { limit = 'Some events repeat too often to show in full.' })
      return { events: distinct(events.map((e) => ({ ...e, url: safeUrl(e.url) }))), from, to, limit }
    } catch { throw new Trouble('This link did not return a readable calendar. Copy the iCalendar subscription link again.') }
  },
  demo: (now) => sample(now, 'Rowing practice', 4),
})
