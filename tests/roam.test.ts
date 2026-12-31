import { expect, it, vi } from 'vitest'
import { cleanRoam, ROAM, windowLedge, roamBox, roamScreens } from '../src/core/roam'
import { cleanRule, fits, mayRun, whenText } from '../src/core/rules'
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
