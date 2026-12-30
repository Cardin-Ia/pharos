import { text } from '../../core/options'
import { agenda, distinct, event, midnight, pageNote, pages, sample, span, type Agenda } from '../calendar'
import { bearer } from '../signin'
import { odd, source, Trouble, type Io } from '../types'

const base = 'https://www.googleapis.com/calendar/v3/'
const scopes = ['calendar.events.readonly', 'calendar.calendarlist.readonly']
export interface Choice { id: string; name: string; primary: boolean }

/** Only ask for the list while choosing. Subsequent reads use just the chosen calendars. */
export async function calendars(io: Io) {
  const choices: Choice[] = []
  const q = new URLSearchParams({ minAccessRole: 'reader', maxResults: '250', fields: 'nextPageToken,items(id,summary,summaryOverride,primary)' })
  for (let i = 0; i < pages; i++) {
    const data = await io.json({ url: base + 'users/me/calendarList?' + q, headers: bearer })
    if (!Array.isArray(data?.items)) throw odd('Google Calendar')
    for (const c of data.items) {
      if (!c?.id) throw odd('Google Calendar')
      choices.push({ id: c.id, name: c.summaryOverride || c.summary || c.id, primary: !!c.primary })
    }
    if (!data.nextPageToken) return { choices, limited: false }
    q.set('pageToken', data.nextPageToken)
  }
  return { choices, limited: true }
}

export default source<Agenda>({
  ...agenda, id: 'gcal', name: 'Google Calendar', many: true,
  about: 'Sign in and choose which calendars to show. Read only.',
  steps: [
    { text: 'Select or create a Google Cloud project. Enable Google Calendar API.', url: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com' },
    { text: 'In Google Auth platform, open Branding. Click Get Started if shown. Enter the app and contact details, choose External under Audience and click Create.', url: 'https://console.cloud.google.com/auth/branding' },
    { text: 'In Audience, add your email under Test users. In Data Access, click Add or Remove Scopes. Select calendar.events.readonly and calendar.calendarlist.readonly and save.' },
  ],
  note: 'Sign in again to change your selection. Not tried with a real account.',
  fields: { client: text('Client ID', 256), calendars: text('Calendars', 2000) }, needs: ['client'],
  signIn: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', client: 'client',
    hosts: ['www.googleapis.com'], scopes: scopes.map((s) => 'https://www.googleapis.com/auth/' + s), web: 'token', more: { prompt: 'select_account consent' },
  },
  async load(io) {
    const { from, to } = span(io.now, io.day)
    const events = []
    let limit
    const ids = String(io.set.calendars || 'primary').split('\n')
    if (ids.length > 10) throw new Trouble('Choose up to 10 calendars per connection.')
    for (const id of ids) {
      const q = new URLSearchParams({
        timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), timeZone: 'UTC',
        singleEvents: 'true', showDeleted: 'false', orderBy: 'startTime', maxResults: '250',
        fields: 'nextPageToken,summary,items(id,iCalUID,summary,status,start,end,location,htmlLink)',
      })
      for (let i = 0; i < pages; i++) {
        const data = await io.json({ url: base + 'calendars/' + encodeURIComponent(id) + '/events?' + q, headers: bearer })
        if (!Array.isArray(data?.items)) throw odd('Google Calendar')
        for (const e of data.items) {
          if (e.status === 'cancelled') continue
          const time = (t: any) => t?.date ? midnight(t.date) : Date.parse(t?.dateTime)
          events.push(event('Google Calendar', {
            uid: e.iCalUID || e.id, title: e.summary, start: time(e.start), end: time(e.end), allDay: !!e.start?.date,
            calendar: data.summary, location: e.location, url: e.htmlLink,
          }))
        }
        if (!data.nextPageToken) break
        if (i === pages - 1) limit = pageNote
        q.set('pageToken', data.nextPageToken)
      }
    }
    return { events: distinct(events), from, to, limit }
  },
  demo: (now) => sample(now, 'Lunch at the marina', 1),
})
