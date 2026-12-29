// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

// This file is a small window of the desktop app. The main window is played by the channel below.
vi.mock('../src/platform', async (original) => {
  const real = await original<typeof import('../src/platform')>()
  return { ...real, caps: { ...real.caps, desktop: true }, platform: { ...real.platform, role: 'pop' } }
})
const { reachTo, refresh } = await import('../src/engine/feeds')
const { loadLink } = await import('../src/engine/links')
const { useLinks } = await import('../src/store/links')
const { useLive } = await import('../src/store/live')
const { PREFIX } = await import('../src/platform/storage')

const DAY = 86400e3
const event = (id: string, at: number) => ({ uid: id, title: id, start: at, end: at + 3600e3, allDay: false })
const main = new BroadcastChannel(`${PREFIX}windows`)
const asked: any[] = []
beforeAll(() => {
  const now = Date.now()
  main.onmessage = ({ data: w }) => {
    if (!w.want) return
    asked.push(w)
    const events = [event(w.link ? 'from the account' : 'from the file', now)]
    main.postMessage({ have: w.want, ...(w.link && { link: true }), feed: { data: { from: now - DAY, to: now + 30 * DAY, events }, error: null, note: null, busy: false, at: now, okAt: now } })
  }
  useLinks.setState({ links: [{ id: 'g', source: 'gcal', set: {}, on: true, keys: [], added: 1 }] })
})
afterAll(() => main.close())
const shown = () => (useLive.getState().calendar.data?.events ?? []).map((e) => e.title).sort()

it('shows the calendar from a file and the one from an account, whichever comes last', async () => {
  await refresh('calendar'); await loadLink('g')
  expect(shown()).toEqual(['from the account', 'from the file'])
  await refresh('calendar', true)
  expect(shown()).toEqual(['from the account', 'from the file'])
})
it('tells the main window which day somebody looks at', async () => {
  await loadLink('g', true, 123)
  expect(asked.at(-1)).toMatchObject({ want: 'g', link: true, force: true, day: 123 })
})
it('sends the day along for a calendar from a file too, also when it asks again later', async () => {
  const day = new Date(new Date().getFullYear() + 1, 5, 1).getTime()
  reachTo(day)
  await vi.waitFor(() => expect(asked.at(-1)).toMatchObject({ want: 'calendar', force: true, day }))
  await refresh('calendar')
  expect(asked.at(-1)).toMatchObject({ want: 'calendar', force: false, day })
})
