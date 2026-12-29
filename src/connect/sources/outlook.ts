import { text } from '../../core/options'
import { agenda, distinct, event, midnight, pageNote, pages, sample, span, type Agenda } from '../calendar'
import { bearer } from '../signin'
import { odd, source } from '../types'

const base = 'https://login.microsoftonline.com/common/oauth2/v2.0/'
const view = 'https://graph.microsoft.com/v1.0/me/calendarView'
const instant = (s: string) => Date.parse(/(Z|[+-]\d\d:\d\d)$/i.test(s) ? s : s + 'Z')

export default source<Agenda>({
  ...agenda, id: 'outlook', name: 'Outlook Calendar', many: true,
  about: 'Your main calendar in Outlook or Microsoft 365. Read only.',
  steps: [
    { text: 'In Microsoft Entra, open App registrations and click New registration. Enter a name.', url: 'https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade' },
    { text: 'Choose Accounts in any organizational directory and personal Microsoft accounts. Click Register and copy the Application (client) ID.' },
    { text: 'Under API permissions, add Microsoft Graph, Delegated permissions, Calendars.ReadBasic. Remove User.Read if it was added automatically. Pharos also asks for offline_access to stay signed in.' },
  ],
  note: 'A school or workplace may require approval. Not tried with a real account.',
  fields: { client: text('Client ID', 256) }, needs: ['client'],
  signIn: {
    authorize: base + 'authorize', token: base + 'token', client: 'client', hosts: ['graph.microsoft.com'],
    web: 'code', scopes: ['Calendars.ReadBasic', 'offline_access'], more: { prompt: 'select_account' },
  },
  async load(io) {
    const { from, to } = span(io.now, io.day)
    const events = []
    const query = new URLSearchParams({
      startDateTime: new Date(from).toISOString(), endDateTime: new Date(to).toISOString(), $top: '250',
      $select: 'id,iCalUId,subject,start,end,isAllDay,isCancelled,location,webLink',
    })
    let next = view + '?' + query
    for (let i = 0; next && i < pages; i++) {
      if (typeof next !== 'string' || !next.startsWith('https://graph.microsoft.com/v1.0/')) throw odd('Microsoft')
      const data = await io.json({ url: next, headers: { ...bearer, Prefer: 'outlook.timezone="UTC"' } })
      if (!Array.isArray(data?.value)) throw odd('Microsoft')
      for (const e of data.value) {
        if (e.isCancelled) continue
        const time = (s: string) => e.isAllDay ? midnight(s?.slice(0, 10)) : instant(s)
        events.push(event('Microsoft', {
          uid: e.iCalUId || e.id, title: e.subject, start: time(e.start?.dateTime), end: time(e.end?.dateTime),
          allDay: !!e.isAllDay, location: e.location?.displayName, url: e.webLink,
        }))
      }
      next = data['@odata.nextLink']
    }
    return { events: distinct(events), from, to, limit: next ? pageNote : undefined }
  },
  demo: (now) => sample(now, 'Team meeting', 2),
})
