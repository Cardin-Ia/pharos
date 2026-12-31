import { expect, it, vi } from 'vitest'
import { FEET } from '../src/buddies/space'
import { surfaceSeats, cleanRoam, ROAM, windowSeats, windowLedge, roamBox, roamScreens } from '../src/core/roam'
import { cleanRule, hideForApp, fits, mayRun, whenText } from '../src/core/rules'
import { createSystem, macApps } from '../electron/volume'

const area = { x: 100, y: 40, width: 1200, height: 900 }
it('walks along the bottom of the main screen unless told otherwise, as before', () => {
  expect(cleanRoam(undefined)).toEqual(ROAM)
  expect(roamBox(ROAM, area)).toEqual({ x: 100, y: 480, width: 1200, height: 460 })
  expect(cleanRoam({ area: 'moon', screens: [1, 'a'], parts: [9, 2, 2], makeWay: 'yes', key: 7 })).toEqual({ ...ROAM, screens: ['a'], parts: [2] })
})
it('keeps to the chosen part, or covers all of it', () => {
  expect(roamBox({ area: 'off', parts: [] }, area)).toBeNull()
  expect(roamBox({ area: 'full', parts: [] }, area)).toEqual(area)
  expect(roamBox({ area: 'areas', parts: [2, 5] }, area)).toEqual({ x: 900, y: 40, width: 400, height: 900 })
  expect(roamBox({ area: 'areas', parts: [3] }, area)).toEqual({ x: 100, y: 490, width: 400, height: 450 })
})
it('lets one screen talk, the main one when it is there', () => {
  const [a, b, c] = [{ id: 1 }, { id: 2 }, { id: 3 }]
  expect(roamScreens({ screens: [] }, [a, b], a)).toEqual({ on: [a], talks: a })
  expect(roamScreens({ screens: ['2', '1'] }, [a, b, c], a)).toEqual({ on: [a, b], talks: a })
  expect(roamScreens({ screens: ['2', '3'] }, [a, b, c], a).talks).toBe(b)
  // Unplugged.
  expect(roamScreens({ screens: ['9'] }, [a, b], a)).toEqual({ on: [a], talks: a })
})
it('waits for one app by name, and never starts anything because of it', () => {
  const t = { type: 'app', what: 'front', app: 'code.exe' } as const
  expect(fits(t, { type: 'app', what: 'front', app: 'Code' })).toBe(true)
  expect(fits(t, { type: 'app', what: 'end', app: 'Code' })).toBe(false)
  expect(fits({ ...t, app: '' }, { type: 'app', what: 'front', app: '' })).toBe(false)
  expect(mayRun(t, { steps: [{ type: 'command', command: 'x' }] })).toBe(false)
  expect(mayRun(t, { steps: [{ type: 'timer', minutes: 25 }] })).toBe(true)
  expect(cleanRule({ when: t, then: [{ type: 'dnd', value: 'on' }] })?.when).toEqual(t)
  expect(cleanRule({ when: { type: 'app', what: 'front' }, then: [{ type: 'dnd', value: 'on' }] })).toBeNull()
  expect(whenText({ ...t, what: 'end', app: 'Spotify' })).toBe('When Spotify is closed')
})
it('hears which app is in front on a Mac, and when it is gone', async () => {
  expect(macApps(' 1) "Finder" ASN:0x0-0x1:\n    bundleID="x"\n 2) "Safari" ASN:0x0-0x2:')).toEqual(['Finder', 'Safari'])
  let open = ['Finder', 'Safari']
  const [front, closed] = [vi.fn(), vi.fn()]
  const s = createSystem({ platform: 'darwin', front, closed, every: 5, run: async (_, a) => (a[0] === 'front' ? 'ASN' : a[0] === 'info' ? '"LSDisplayName"="Safari"' : open.map((n, i) => ` ${i}) "${n}" ASN:0x0`).join('\n')) })
  s.watch(true, true)
  await vi.waitFor(() => expect(front).toHaveBeenCalledWith('Safari'))
  expect(closed).not.toHaveBeenCalled()
  open = ['Finder', 'Mail']
  await vi.waitFor(() => expect(closed).toHaveBeenCalledWith('Safari'))
  s.stop()
})

it('only uses the clear strip above a window on a selected screen', () => {
  const front = { x: 0, y: 400, width: 800, height: 300 }
  expect(cleanRoam({ area: 'window' }).area).toBe('window')
  expect(roamBox({ ...ROAM, area: 'window' }, area)).toBeNull()
  expect(windowLedge(area, front)).toEqual({ x: 100, y: 40, width: 700, height: 360 })
  for (const change of [{ y: 230 }, { x: 1300 }, { width: 320 }, { y: 950 }, { height: 10 }])
    expect(windowLedge(area, { ...front, ...change })).toBeNull()
})

it('keeps the crew on the moving ledge and clear of the lead and taskbar', () => {
  const work = { x: -1200, y: 0, width: 1200, height: 850 }
  const window = { x: -1100, y: 500, width: 850, height: 420 }
  const first = windowLedge(work, window)!
  const next = windowLedge(work, { ...window, x: -1050, y: 540 })!
  expect(next).toEqual({ ...first, x: first.x + 50, y: first.y + 40 })
  expect(windowLedge(work, { ...window, y: 850 })).toBeNull()
  expect(windowLedge(work, { ...window, y: 200 })).toBeNull()
  const seats = windowSeats(first.width, 122, 7, { left: 300, right: 500 })
  expect(seats).toEqual([0, 130, 508, 638])
  expect(windowSeats(400, 122, 7, { left: 100, right: 300 })).toEqual([])
  expect(windowSeats(850, 122, 1, { left: 0, right: 300 })).toEqual([308])
})

it('accepts saved app actions only for the foreground trigger and hides only while matched', () => {
  const when = { type: 'app', app: 'Sailing.exe', what: 'front' }
  const then = [{ type: 'buddy', id: 'wisp' }, { type: 'widget', id: 'clock@page' }, { type: 'hideCrew' }]
  const cleaned = cleanRule({ when, then: [...then, { type: 'buddy', id: 'unknown' }, { type: 'widget', id: 'bad' }] })!
  expect(cleaned.then).toEqual(then)
  expect(cleaned.on).toBe(false)
  expect(cleanRule({ when: { ...when, what: 'end' }, then })).toBeNull()
  expect(cleanRule({ when: { type: 'signal' }, then })).toBeNull()
  const rule = { ...cleaned, id: 'game' }
  expect(hideForApp([rule], 'Sailing')).toBe(false)
  rule.on = true
  expect(hideForApp([rule], 'sailing')).toBe(true)
  expect(hideForApp([rule], 'Mail')).toBe(false)
  expect(hideForApp([rule], null)).toBe(false)
})

it('clears game focus in Pharos without changing the app used by the deck', async () => {
  let name = 'Game'
  const front = vi.fn(), current = vi.fn()
  const s = createSystem({ platform: 'darwin', front, current, every: 10, run: async (_, args) =>
    args[0] === 'front' ? 'ASN' : `"LSDisplayName"="${name}"` })
  try {
    s.watch(true)
    await vi.waitFor(() => expect(current).toHaveBeenCalledWith('Game'))
    name = 'Pharos'
    await vi.waitFor(() => expect(current).toHaveBeenLastCalledWith(''))
    expect(s.front()).toBe('Game')
    name = 'Game'
    await vi.waitFor(() => expect(current).toHaveBeenLastCalledWith('Game'))
    expect(front).toHaveBeenCalledTimes(1)
  } finally { s.stop() }
})

it('keeps 3.1.0 roaming intact and accepts only whole desktop counts', () => {
  const saved = { area: 'areas', parts: [1, 4], screens: ['7'], hidden: false, alone: true, aware: true, key: 'Alt+B', makeWay: false }
  expect(cleanRoam(saved)).toEqual(saved)
  for (const count of [0, 1, 3, 8]) expect(cleanRoam({ ...saved, count })).toEqual({ ...saved, count })
  for (const count of [null, '0', -1, 1.2, 9]) expect(cleanRoam({ ...saved, count })).toEqual(saved)
})

it('sits on the work area edge above the taskbar, even on a display to the left', () => {
  expect(roamBox({ area: 'surfaces', parts: [0] }, { ...area, x: -1200 }))
    .toEqual({ x: -1200, y: 480, width: 1200, height: 460 })
})
it('fits the visible surface, keeps feet on the edge and drops trailing seats first', () => {
  let last = 0
  for (const width of [70, 120, 420, 1440]) {
    const edge = { x: 12, y: 180, width }
    const seats = surfaceSeats(edge, 8, FEET)
    expect(seats[0]!.width).toBeGreaterThan(last)
    last = seats[0]!.width
    expect(seats.length).toBe(width === 70 ? 1 : width === 120 ? 2 : width === 420 ? 5 : 8)
    let end = edge.x
    for (const s of seats) {
      expect(s.x).toBeGreaterThanOrEqual(end)
      expect(s.y + FEET * s.height).toBeCloseTo(edge.y)
      end = s.x + s.width
      expect(end).toBeLessThanOrEqual(edge.x + width)
    }
    expect(surfaceSeats(edge, 1, FEET)).toHaveLength(1)
    expect(surfaceSeats(edge, 0, FEET)).toEqual([])
  }
  expect(surfaceSeats({ x: 0, y: 8, width: 300 }, 2, FEET)).toEqual([])
})
