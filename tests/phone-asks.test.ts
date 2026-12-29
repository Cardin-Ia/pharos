// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { hubNow, obey } from '../src/engine/phones'
import { cleanHub, editPages, PAGES } from '../src/link/words'
import { atOf, dayText, lateNow } from '../src/phone/dates'
import { useData } from '../src/store/data'
import { setFeed, useLive } from '../src/store/live'
import { clearSaved, readSaved } from '../src/store/persist'
import { usePhone } from '../src/store/phone'
import { useSettings } from '../src/store/settings'
import { useThings } from '../src/store/things'

const disk = async () => (await readSaved(['data'])).data?.state as { tasks: { title: string }[]; notes: { text: string }[]; reminders: { title: string }[] } | undefined
beforeEach(async () => { vi.restoreAllMocks(); await clearSaved(); useData.setState({ tasks: [], notes: [], reminders: [], deadlines: [] }); usePhone.setState({ pages: PAGES }) })

it('says that something was added only when it is on the disk', async () => {
  expect(await obey({ do: 'task', text: 'Milk' })).toBeNull()
  expect(await obey({ do: 'note', text: 'Room 4' })).toBeNull()
  expect(await obey({ do: 'remind', text: 'Call home', at: Date.now() + 1e6 })).toBeNull()
  expect(await disk()).toMatchObject({ tasks: [{ title: 'Milk' }], notes: [{ text: 'Room 4' }], reminders: [{ title: 'Call home' }] })
  // Nobody waits for this one any more, and the phone has said so.
  expect(await obey({ do: 'task', text: 'Late' }, Date.now() - 1)).toMatch(/arrive/)
  vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => { throw new Error('disk full') })
  expect(await obey({ do: 'task', text: 'Lost' })).toMatch(/could not be saved/)
  vi.restoreAllMocks()
  expect(useData.getState().tasks.map((t) => t.title)).toEqual(['Milk'])
  expect((await disk())!.tasks.map((t) => t.title)).toEqual(['Milk'])
})

it('keeps what two phones change about the pages at the same time', async () => {
  const made = await Promise.all([
    obey({ do: 'page', edit: { id: 'today', to: 'name', name: 'Now' } }), obey({ do: 'page', edit: { id: 'today', to: 'up', card: 'tasks' } }),
    obey({ do: 'page', edit: { id: 'more', to: 'off', card: 'weather' } }), obey({ do: 'page', edit: { id: 'new', to: 'add', name: 'Trip' } }),
  ])
  expect(made).toEqual([null, null, null, null])
  expect(usePhone.getState().pages).toEqual([
    { id: 'today', name: 'Now', cards: ['next', 'tasks', 'timer', 'dates'] }, PAGES[1], { id: 'more', name: 'More', cards: ['signals', 'playing', 'notes', 'reminders'] }, { id: 'new', name: 'Trip', cards: [] },
  ])
  expect(await obey({ do: 'page', edit: { id: 'fifth', to: 'add', name: 'One more' } })).toMatch(/changed/)
  expect(await obey({ do: 'page', edit: { id: 'gone', to: 'on', card: 'deck' } })).toMatch(/changed/)
  expect(editPages([PAGES[0]!], { id: 'today', to: 'remove' })).toBeNull()
})

it('says where a date comes from that cannot be ticked, and does not pretend to tick it', async () => {
  const soon = new Date(Date.now() + 3 * 86400e3), day = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`
  useThings.setState({ jobs: [{ id: 'j', company: 'Acme', role: 'Designer', stage: 'saved', due: day, dates: {} } as never] })
  useData.getState().addDeadline({ title: 'Essay', at: +soon })
  const { dates } = cleanHub(hubNow())
  const [mine, theirs] = [dates.find((d) => d.title === 'Essay')!, dates.find((d) => d.title === 'Apply to Acme')!]
  expect(mine.from).toBeUndefined()
  expect(theirs).toMatchObject({ from: 'Applications', day })
  expect(await obey({ do: 'tick', id: theirs.id, done: true })).toMatch(/cannot be ticked/)
  expect(await obey({ do: 'tick', id: mine.id, done: true })).toBeNull()
  expect(useData.getState().deadlines[0]!.doneAt).toBeTruthy()
  useThings.setState({ jobs: [] })
})

it('sends a date without a time as its day, and the weather with the time it was read', () => {
  const start = new Date(2030, 0, 5).getTime()
  setFeed('calendar', { data: { events: [{ uid: 'a', title: 'Regatta', start, end: start + 86400e3, allDay: true }, { uid: 'b', title: 'Lunch', start: start + 12 * 3600e3, end: start + 13 * 3600e3, allDay: false }], from: 0, to: 1e14 } })
  useData.getState().addTask('Pack', start, true)
  useData.getState().addTask('Call', start + 9 * 3600e3)
  useSettings.setState({ place: { name: 'Ghent', lat: 51, lon: 3.7 } as never })
  setFeed('weather', { data: { now: { temp: 12, code: 0 } } as never, okAt: 1234 })
  const hub = cleanHub(hubNow(start))
  expect(hub.dates.map((d) => [d.title, d.day])).toEqual([['Regatta', '2030-01-05'], ['Lunch', undefined]])
  expect(hub.tasks.map((t) => [t.title, t.day])).toEqual([['Call', undefined], ['Pack', '2030-01-05']])
  expect(hub.weather).toMatchObject({ place: 'Ghent', at: 1234 })
  expect(cleanHub({ dates: [{ id: 'x', title: 'X', at: 5, day: '2030-13-05' }] }).dates[0]!.day).toBeUndefined()
  useLive.setState(useLive.getInitialState())
})

it('shows a day as the same day west of the computer', () => {
  const zone = process.env.TZ
  try {
    process.env.TZ = 'Europe/Brussels'
    const at = new Date(2030, 0, 5).getTime()
    process.env.TZ = 'America/Los_Angeles'
    const now = new Date(2030, 0, 5, 9).getTime()
    expect(dayText(at, now)).toBe('Yesterday')
    expect(dayText(atOf(at, '2030-01-05'), now)).toBe('Today')
    expect(lateNow(at, { day: '2030-01-05', dueDay: true }, now)).toBe(false)
    expect(lateNow(at, { day: '2030-01-04' }, now)).toBe(true)
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone }
})
