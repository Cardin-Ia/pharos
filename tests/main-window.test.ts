// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterAll, expect, it, vi } from 'vitest'

// This file is the main window of the desktop app. A small window is played by the channel below.
vi.mock('../src/platform', async (original) => {
  const real = await original<typeof import('../src/platform')>()
  return { ...real, caps: { ...real.caps, desktop: true }, platform: { ...real.platform, role: 'main' } }
})
await import('../src/engine/feeds')
const { useBulk } = await import('../src/store/data')
const { PREFIX } = await import('../src/platform/storage')

const small = new BroadcastChannel(`${PREFIX}windows`)
afterAll(() => small.close())

it('loads the day that a small window looks at from a calendar file', async () => {
  const year = new Date().getFullYear() + 1
  useBulk.setState({ icsFile: { name: 'mine.ics', text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Next summer', `DTSTART:${year}0615T100000Z`, `DTEND:${year}0615T110000Z`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') } } as never)
  const got: any[] = []
  small.onmessage = ({ data: w }) => { if (w.have === 'calendar') got.push(w.feed.data) }
  small.postMessage({ want: 'calendar', force: false })
  await vi.waitFor(() => expect(got).toHaveLength(1)); expect(got[0].events).toEqual([])
  small.postMessage({ want: 'calendar', force: false, day: new Date(year, 5, 14).getTime() })
  await vi.waitFor(() => expect(got).toHaveLength(2)); expect(got[1].events).toMatchObject([{ title: 'Next summer' }])
  // Nonsense changes nothing.
  small.postMessage({ want: 'calendar', force: true, day: 'soon' })
  await vi.waitFor(() => expect(got).toHaveLength(3)); expect(got[2]).toMatchObject({ from: got[1].from, to: got[1].to })
})
