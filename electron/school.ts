import { BrowserWindow, session, type Cookie } from 'electron'
import { isNear } from '../src/connect/gate'
import { SCHOOL } from '../src/connect/school'
import { Trouble } from '../src/connect/types'
import type { Result } from '../src/platform/types'

/** The sign-in that is kept lives in this, and no window does. It is in memory only. */
export const PARTITION = 'school'
/** Where a new sign-in runs until it is kept, so that trying another one never touches the one that works. */
export const TRIAL = 'school-trial'
interface Kept { origin: string; cookies: Pick<Cookie, 'name' | 'value' | 'domain' | 'hostOnly' | 'path' | 'secure' | 'httpOnly' | 'sameSite'>[] }
interface Dependencies { vault: { get(name: string): string | null; set(name: string, value: string): Result<true>; clear(name: string): Result<true> } }
const fine = (u: URL) => u.protocol === 'https:' || (u.protocol === 'http:' && isNear(u.hostname))

/**
 * Signing in to Canvas on the school's own page, in a window of its own. Pharos sees neither the name nor the password, only
 * the cookies Canvas sets, which are kept encrypted like every other key. With them it reads the same addresses a token would.
 */
export function createSchool({ vault }: Dependencies) {
  let at = ''
  /** A sign-in that got through and is not kept yet. */
  let trial = ''
  /** A new number for each sign-in, so that a late one cannot come back after it was dropped. */
  let turn = 0
  let win: BrowserWindow | null = null
  let soon: ReturnType<typeof setTimeout> | undefined
  let up: Promise<Electron.Session> | null = null
  const quiet = (name: string) => {
    const ses = session.fromPartition(name)
    ses.setPermissionRequestHandler((_, _p, answer) => answer(false))
    ses.setPermissionCheckHandler(() => false)
    return ses
  }
  const calm = new Set<Electron.Session>()
  const trying = () => { const ses = quiet(TRIAL); if (!calm.has(ses)) { calm.add(ses); ses.on('will-download', (e) => e.preventDefault()) } return ses }
  const wake = () => (up ??= (async () => {
    const ses = quiet(PARTITION)
    ses.on('will-download', (e) => e.preventDefault())
    try {
      const k = JSON.parse(vault.get('school') ?? 'null') as Kept | null
      if (k && fine(new URL(k.origin))) {
        at = k.origin
        for (const { hostOnly, domain, ...c } of k.cookies) await ses.cookies.set({ url: at + (c.path ?? '/'), ...c, ...(!hostOnly && { domain }) }).catch(() => {})
      }
    } catch { /* Nothing readable was kept. */ }
    // Canvas renews its cookie now and then.
    ses.cookies.on('changed', () => { clearTimeout(soon); if (at) soon = setTimeout(() => void keep(), 1500) })
    return ses
  })())
  async function keep() {
    clearTimeout(soon)
    if (!at) return
    const list = await (await wake()).cookies.get({ url: at + '/api/v1/' })
    const cookies = list.map(({ name, value, domain, hostOnly, path, secure, httpOnly, sameSite }) => ({ name, value, domain, hostOnly, path, secure, httpOnly, sameSite }))
    if (at) return vault.set('school', JSON.stringify({ origin: at, cookies } satisfies Kept))
  }
  async function read(url: string, signal?: AbortSignal | null) {
    const own = await wake(), u = new URL(url), test = !!trial && u.origin === trial, ses = test ? trying() : own
    if (!(test || (at && u.origin === at)) || !u.pathname.startsWith('/api/v1/')) throw new Trouble('Sign in to Canvas again. This sign-in is for another address.')
    return ses.fetch(u.href, { headers: { Accept: 'application/json' }, credentials: 'include', redirect: 'error', signal: signal ?? AbortSignal.timeout(20_000) })
  }
  const inside = async (origin: string, ses: Electron.Session) => { try { const r = await ses.fetch(origin + '/api/v1/users/self', { headers: { Accept: 'application/json' }, credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(20_000) }); return r.ok && /"id":/.test(await r.text()) } catch { return false } }
  async function drop() {
    turn++
    trial = ''
    win?.destroy()
    await trying().clearStorageData()
  }
  async function leave() {
    clearTimeout(soon)
    at = ''
    await drop()
    await (await wake()).clearStorageData()
    vault.clear('school')
  }
  return {
    /** Requests that carry the stand-in for a token go out with the school's cookies. All others go the usual way. */
    through: (usual: typeof fetch): typeof fetch => (async (url: string, init?: RequestInit) =>
      new Headers(init?.headers).get('authorization') === `Bearer ${SCHOOL}` ? read(url, init?.signal) : usual(url, init)) as typeof fetch,
    leave,
    /** Keeps the sign-in that was tried, in place of the one before, or forgets it and leaves that one alone. */
    async settle(yes: boolean): Promise<Result<true>> {
      if (yes && trial) {
        const next = trial, cookies = await trying().cookies.get({ url: next + '/api/v1/' }), ses = await wake()
        at = ''
        await ses.clearStorageData()
        for (const { hostOnly, domain, session: _, ...c } of cookies) await ses.cookies.set({ url: next + (c.path ?? '/'), ...c, ...(!hostOnly && { domain }) }).catch(() => {})
        at = next
        const saved = await keep()
        await drop()
        return saved ?? { ok: true, data: true }
      }
      await drop()
      return { ok: true, data: true }
    },
    async signIn(host: unknown): Promise<Result<true>> {
      let u: URL
      try { u = new URL(String(host)); if (!fine(u)) throw 0 } catch { return { ok: false, error: 'Type the address of your school\'s Canvas, like canvas.school.edu.' } }
      if (win) { win.focus(); return { ok: false, error: 'The sign-in window is already open.' } }
      if (u.origin === at && await inside(at, await wake())) return { ok: true, data: true }
      await drop()
      const mine = turn, ses = trying()
      return new Promise((done) => {
        const w = (win = new BrowserWindow({ width: 960, height: 760, title: u.host, autoHideMenuBar: true, backgroundColor: '#ffffff', webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } }))
        let over = false
        const finish = (r: Result<true>) => { if (over) return; over = true; win = null; if (!w.isDestroyed()) w.destroy(); done(r) }
        const c = w.webContents
        const ok = (url: string) => { try { return fine(new URL(url)) } catch { return false } }
        // The address stands where it can be seen, since this window has no address bar.
        w.on('page-title-updated', (e) => e.preventDefault())
        const where = async (url: string) => {
          if (over || !ok(url)) return
          const now = new URL(url)
          w.setTitle(now.host)
          if (now.origin === u.origin && await inside(u.origin, ses) && !over && mine === turn) { trial = u.origin; finish({ ok: true, data: true }) }
        }
        c.on('will-navigate', (e, url) => { if (!ok(url)) e.preventDefault() })
        c.on('will-redirect', (e, url) => { if (!ok(url)) e.preventDefault() })
        c.setWindowOpenHandler(({ url }) => { if (ok(url)) void c.loadURL(url).catch(() => {}); return { action: 'deny' } })
        c.on('did-navigate', (_, url) => void where(url))
        c.on('did-finish-load', () => void where(c.getURL()))
        c.on('did-fail-load', (_, code, _d, _u, main) => { if (main && code !== -3) finish({ ok: false, error: 'That page could not be opened. Check the address and your connection.' }) })
        w.on('closed', () => finish({ ok: false, error: 'The window was closed before Canvas let you in.' }))
        void c.loadURL(u.origin + '/login').catch(() => {})
      })
    },
  }
}
