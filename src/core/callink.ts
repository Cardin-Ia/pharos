/** What is wrong with a calendar link that opens a page for people instead of the events. Nothing for all others. */
export function pageLink(link: string): string | undefined {
  let u: URL
  try { u = new URL(link.trim().replace(/^webcal:/i, 'https:')) } catch { return undefined }
  const google = /^(calendar|www)\.google\.com$/.test(u.hostname) && u.pathname.startsWith('/calendar')
  if (!google || u.pathname.startsWith('/calendar/ical/')) return undefined
  return 'This link opens Google Calendar for people, not for apps. In Google Calendar, open Settings, pick your calendar and copy the "Secret address in iCal format". It ends in basic.ics. If it is not there, add an .ics file instead.'
}
