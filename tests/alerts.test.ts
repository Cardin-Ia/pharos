// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const shown: { title: string; body?: string; onclick?: () => void }[] = []
let permission = 'default'
class Note {
  static get permission() { return permission }
  static requestPermission = vi.fn(async () => permission)
  onclick?: () => void
  close() {}
  constructor(public title: string, public options: { body?: string }) { shown.push(this) }
  get body() { return this.options.body }
}
const load = async () => {
  vi.resetModules()
  return { ...(await import('../src/platform/alerts')), platform: (await import('../src/platform')).platform, ui: (await import('../src/store/ui')).useUi }
}
const looking = (yes: boolean) => vi.spyOn(document, 'hasFocus').mockReturnValue(yes)
const settle = () => new Promise((r) => setTimeout(r, 5))

beforeEach(() => { localStorage.clear(); shown.length = 0; permission = 'default'; vi.stubGlobal('Notification', Note); vi.stubGlobal('isSecureContext', true) })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); delete (window as { pharos?: unknown }).pharos })

describe('system notifications in the browser', () => {
  it('knows where it stands', async () => {
    expect((await load()).alertState()).toBe('ask')
    permission = 'denied'
    expect((await load()).alertState()).toBe('blocked')
    // Allowed once, but never turned on here: allowed is not the same as wanted.
    permission = 'granted'
    expect((await load()).alertState()).toBe('off')
    vi.stubGlobal('Notification', undefined)
    expect((await load()).alertState()).toBe('unsupported')
  })
  it('turning it on asks first, and a no stays a no', async () => {
    const a = await load()
    Note.requestPermission.mockImplementationOnce(async () => (permission = 'denied'))
    expect(await a.turnOn()).toBe('blocked')
    permission = 'default'
    Note.requestPermission.mockImplementationOnce(async () => (permission = 'granted'))
    expect(await a.turnOn()).toBe('on')
    expect(localStorage.getItem('pharos:alerts.system')).toBe('on')
    expect((await load()).alertState()).toBe('on')
    await a.turnOff()
    expect(a.alertState()).toBe('off')
  })
  it('only speaks up when it is on and nobody is looking, and says plain text', async () => {
    permission = 'granted'
    const a = await load()
    looking(false)
    a.platform.notify({ title: 'off', silent: true }); await settle()
    await a.turnOn()
    looking(true)
    a.platform.notify({ title: 'in sight', silent: true }); await settle()
    expect(shown).toEqual([])
    looking(false)
    a.platform.notify({ title: 'Essay\u0007 is due', body: 'x'.repeat(900), silent: true }); await settle()
    expect(shown.map((n) => [n.title, n.body!.length])).toEqual([['Essay  is due', 400]])
    shown[0]!.onclick!()
    expect(a.ui.getState().sheet).toBe('signals')
  })
  it('goes through the worker when there is one, because phones allow no other way', async () => {
    permission = 'granted'
    const showNotification = vi.fn(async () => {})
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { serviceWorker: { getRegistration: async () => ({ active: {}, showNotification }) } }))
    const a = await load()
    await a.turnOn()
    expect(await a.tryAlert()).toBe('shown')
    expect(showNotification).toHaveBeenCalledWith('This is Pharos', expect.objectContaining({ silent: false }))
    expect(shown).toEqual([])
  })
  it('sends nothing in the demo', async () => {
    permission = 'granted'
    localStorage.setItem('pharos:demo', '1'); localStorage.setItem('pharos-demo:alerts.system', 'on')
    const a = await load()
    looking(false)
    a.platform.notify({ title: 'made up', silent: true }); await settle()
    expect(a.alertState()).toBe('unsupported')
    expect(shown).toEqual([])
  })
})

it('in the desktop app it is the same switch as the one in the desktop settings', async () => {
  let on = true
  ;(window as { pharos?: unknown }).pharos = { caps: {}, settings: { get: async () => ({ nativeNotifications: on }), set: async (p: { nativeNotifications: boolean }) => { on = p.nativeNotifications } } }
  const a = await load()
  await a.checkAlerts()
  expect(a.alertState()).toBe('on')
  await a.turnOff()
  expect([on, a.alertState()]).toEqual([false, 'off'])
  expect(await a.turnOn()).toBe('on')
  expect(on).toBe(true)
})
