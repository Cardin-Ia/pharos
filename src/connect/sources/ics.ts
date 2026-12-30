import { parseICal } from '../../core/ical'
import { safeUrl } from '../../core/notify'
import { agenda, distinct, sample, span, type Agenda } from '../calendar'
import { source, Trouble } from '../types'

export default source<Agenda>({
  ...agenda, id: 'ics', name: 'Calendar link', many: true,
  about: 'A private or public iCalendar link, including Apple iCloud. Add one connection per link.',
  steps: [
    { text: 'Google Calendar: in its Settings, pick your calendar, then Integrate calendar, and copy the secret address in iCal format. Only the desktop app can read it.', url: 'https://calendar.google.com/calendar/r/settings' },
    { text: 'Other calendars: copy the subscription link. Anyone with the link may be able to read your events. Keep it private.' },
    { text: 'For a calendar you want to share publicly on iPhone, open Calendar, tap Calendars, then the info button next to your iCloud calendar. Turn on Public Calendar, tap Share Link and copy the webcal link.', url: 'https://support.apple.com/guide/iphone/share-icloud-calendars-iph7613c4fb/ios' },
    { text: 'Paste the https or webcal link below. Only links that allow this website to read them work in a browser. For iCloud and other calendars that block this, use the desktop app or add an .ics file above.' },
  ],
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
