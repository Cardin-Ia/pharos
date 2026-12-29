import { afterEach, describe, expect, it } from 'vitest'
import { parseCapture } from '../src/core/capture'
import { parseICal } from '../src/core/ical'

// Taking TZ away again does not bring the old zone back on Windows, so it is named.
const original = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone
afterEach(() => {
  process.env.TZ = original
})

describe('reminder times across daylight saving changes', () => {
  it.each([
    ['2026-03-07T14:00Z', '2026-03-08T13:00Z'],
    ['2026-10-31T13:00Z', '2026-11-01T14:00Z'],
  ])('distinguishes tomorrow at nine from 24 elapsed hours starting %s', (start, next) => {
    process.env.TZ = 'America/New_York'
    const now = new Date(start)
    expect(parseCapture('remind me to call tomorrow 9am', now)).toMatchObject({ at: Date.parse(next) })
    expect(parseCapture('remind me to call in 24h', now)).toMatchObject({ at: +now + 86400e3 })
  })

  it('keeps the requested hour tomorrow when that hour was skipped this morning', () => {
    process.env.TZ = 'America/New_York'
    const now = new Date('2026-03-08T16:00Z')
    expect(parseCapture('remind me to call at 02:30', now)).toMatchObject({ at: Date.parse('2026-03-09T06:30Z') })
  })
})

const calendar = (event: string[], zone: string[] = []) => [
  'BEGIN:VCALENDAR', 'VERSION:2.0', ...zone, 'BEGIN:VEVENT', 'UID:meeting', 'SUMMARY:Meeting',
  ...event, 'END:VEVENT', 'END:VCALENDAR',
].join('\r\n')
const eastern = [
  'BEGIN:VTIMEZONE', 'TZID:Office',
  'BEGIN:DAYLIGHT', 'DTSTART:20250309T020000', 'TZOFFSETFROM:-0500', 'TZOFFSETTO:-0400',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'DTSTART:20251102T020000', 'TZOFFSETFROM:-0400', 'TZOFFSETTO:-0500',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU', 'END:STANDARD', 'END:VTIMEZONE',
]

describe('recurring calendar events', () => {
  it('keeps office time and exceptions across the spring transition when the viewer travels', () => {
    const file = calendar([
      'DTSTART;TZID=Office:20260301T090000', 'DURATION:PT30M', 'RRULE:FREQ=WEEKLY;COUNT=3',
      'EXDATE;TZID=Office:20260315T090000',
    ], eastern)
    for (const zone of ['America/Los_Angeles', 'Asia/Tokyo']) {
      process.env.TZ = zone
      const events = parseICal(file, Date.UTC(2026, 2, 1), Date.UTC(2026, 3, 1))
      expect(events.map(e => [e.start, e.end])).toEqual([
        [Date.UTC(2026, 2, 1, 14), Date.UTC(2026, 2, 1, 14, 30)],
        [Date.UTC(2026, 2, 8, 13), Date.UTC(2026, 2, 8, 13, 30)],
      ])
    }
  })

  it('includes a floating occurrence in a narrow local window after travel east', () => {
    const file = calendar(['DTSTART:20261031T090000', 'DURATION:PT30M', 'RRULE:FREQ=DAILY;COUNT=3'])
    for (const [zone, hour] of [['America/New_York', 14], ['Asia/Tokyo', 0]] as const) {
      process.env.TZ = zone
      const at = Date.UTC(2026, 10, 1, hour)
      expect(parseICal(file, at + 60e3, at + 120e3).map(e => e.start), zone).toEqual([at])
    }
  })

  it('does not borrow an unrelated file’s private time zone definition', () => {
    process.env.TZ = 'UTC'
    const series = ['DTSTART;TZID=Office:20261101T090000', 'RRULE:FREQ=DAILY;COUNT=2']
    const hours = (zones?: string[]) => parseICal(calendar(series, zones), Date.UTC(2026, 10, 1), Date.UTC(2026, 10, 3))
      .map(e => new Date(e.start).getUTCHours())
    expect(hours(eastern)).toEqual([14, 14])
    expect(hours()).toEqual([9, 9])
  })
})
