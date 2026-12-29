import { fetchGitHub } from '../core/github'
import { safeUrl } from '../core/notify'
import { fillHeaders } from '../core/secrets'
import { accounts } from '../connect/accounts'
import { createSignIns } from '../connect/signin'
import { popup } from './popup'
import { packKey, trial } from '../connect/gate'
import { Trouble } from '../connect/types'
import { parseICal } from '../core/ical'
import { alertAway } from './alerts'
import { hear } from './channel'
import { PREFIX } from './storage'
import type { Account, Caps, Platform, Result, Role } from './types'

const NEEDS_DESKTOP = 'This needs the Pharos desktop app.'
const no = <T>(error = NEEDS_DESKTOP): Promise<Result<T>> => Promise.resolve({ ok: false, error })
const caps: Caps = {
  desktop: false, secureSecrets: false, tray: false, hotkeys: false, commands: false, stats: false, nowPlaying: false,
  logs: false, webhook: false, phone: false, system: false, gmail: false, usageApi: false,
}

// Browser secrets live for this tab only, unless the person ticks "remember".
const KEY = `${PREFIX}secret:`
const read = (n: string) => sessionStorage.getItem(KEY + n) ?? localStorage.getItem(KEY + n)

export function webPlatform(role: Role = 'main'): Platform {
  const auth = createSignIns({
    ...accounts, desktop: false, visit: popup, fetch: (url, init) => fetch(url, init),
    read: (id) => read('signin.' + id),
    save: (id, value, remember) => {
      const name = KEY + 'signin.' + id
      const keep = remember ?? (sessionStorage.getItem(name) === null && localStorage.getItem(name) !== null)
      try {
        ;(keep ? localStorage : sessionStorage).setItem(name, value)
        ;(keep ? sessionStorage : localStorage).removeItem(name)
      } catch { throw new Trouble('This browser could not save the sign-in. Check your storage settings.') }
    },
    clear: (id) => { for (const s of [sessionStorage, localStorage]) s.removeItem(KEY + 'signin.' + id) },
  })
  // Session storage belongs to a tab. A disconnect elsewhere must forget that tab's copy too.
  const changes = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(PREFIX + 'signin')
  if (changes) changes.onmessage = ({ data }) => {
    if (typeof data !== 'string' || !/^[\w-]{1,40}$/.test(data)) return
    sessionStorage.removeItem(KEY + 'signin.' + data)
    void auth.signOut(trial(data))
  }
  return {
    signIn: auth.signIn, control: auth.control,
    finishSignIn: async (id, remember) => {
      const result = await auth.finishSignIn(id, remember)
      if (result.ok) changes?.postMessage(id)
      return result
    },
    signOut: async (id) => {
      await auth.signOut(id)
      if (!id.endsWith('-try')) changes?.postMessage(id)
    },
    os: 'web', role, caps,
    openUrl: (url) => { const u = safeUrl(url); if (u) window.open(u, '_blank', 'noopener,noreferrer') },
    setMode: async () => {},
    floating: () => {},
    erase: async () => { auth.stop(); for (const s of [sessionStorage, localStorage]) for (const k of Object.keys(s)) if (k.startsWith(KEY)) s.removeItem(k) },
    secrets: {
      set: async (n, v, remember) => {
        ;(remember ? localStorage : sessionStorage).setItem(KEY + n, v)
        return { ok: true, data: true }
      },
      clear: async (n) => { sessionStorage.removeItem(KEY + n); localStorage.removeItem(KEY + n) },
      present: async (): Promise<Record<Account, boolean>> => ({ github: !!read('github'), ical: !!read('ical'), anthropicAdmin: false, openaiAdmin: !!read('openaiAdmin'), xaiManagement: false, gmail: false }),
    },
    deck: { approve: async () => true, approvals: async () => ({}), sync: () => {}, begin: () => no(), runStep: () => no() },
    ask: async (link, ask) => {
      let host = 'It'
      try {
        if (URL.canParse(ask.url)) host = new URL(ask.url).hostname
        return { ok: true, data: await auth.ask(link, ask, read) }
      } catch (e) {
        if (e instanceof Trouble) return { ok: false, error: e.message }
        if ((e as Error).name === 'TimeoutError') return { ok: false, error: `${host} took too long to answer.` }
        return { ok: false, error: navigator.onLine ? `${host} cannot be reached, or it does not let a browser read this. The desktop app may still manage.` : 'You seem to be offline.' }
      }
    },
    keep: async (name, v, hosts, remember) => { for (const s of [sessionStorage, localStorage]) s.removeItem(KEY + name); (remember ? localStorage : sessionStorage).setItem(KEY + name, packKey(v, hosts)); return { ok: true, data: true } },
    request: async (s) => {
      try {
        const r = await fetch(s.url, { method: s.method, headers: fillHeaders(s.headers, read), body: s.method === 'GET' ? undefined : s.body, signal: AbortSignal.timeout(20_000) })
        return r.ok ? { ok: true, data: `Answered ${r.status}` } : { ok: false, error: `The server answered ${r.status}.` }
      } catch (e) {
        return { ok: false, error: e instanceof TypeError ? 'That address could not be reached, or it does not allow requests from a browser.' : (e as Error).message }
      }
    },
    calendar: async (from, to) => {
      const url = read('ical')
      if (!url) return { ok: false, error: 'No calendar connected.' }
      try {
        const r = await fetch(url.replace(/^webcal:/, 'https:'), { signal: AbortSignal.timeout(20_000) })
        if (!r.ok) return { ok: false, error: `The calendar answered ${r.status}.` }
        return { ok: true, data: parseICal(await r.text(), from, to) }
      } catch {
        return { ok: false, error: 'This calendar does not allow browsers to read it. Add the .ics file instead, or use the desktop app.' }
      }
    },
    github: async (user) => {
      try { return { ok: true, data: await fetchGitHub(user, read('github')) } } catch (e) { return { ok: false, error: e instanceof TypeError ? 'GitHub could not be reached.' : (e as Error).message } }
    },
    mail: { connect: () => no(), fetch: () => no() },
    tokens: () => no(),
    officialUsage: async (who, days) => {
      if (who !== 'codex') return no()
      const { createUsage } = await import('../../electron/usage')
      return createUsage({ fetch: (...a) => fetch(...a), key: read })(who, days)
    },
    stats: () => no(),
    media: { read: () => no(), send: async () => {} },
    volume: () => no(),
    watchFront: () => {},
    settings: { get: async () => null, set: () => no() },
    hotkeys: async () => [],
    webhookToken: async () => null,
    phone: { info: async () => null, revoke: async () => {}, publish: () => {} },
    notify: alertAway,
    // From a pop-out, the tab it came from comes forward.
    win: (cmd) => { if (role === 'pop' && cmd === 'show') try { (window.opener ?? window.parent.opener)?.focus() } catch { /* That tab is gone. */ } },
    solid: () => {},
    // A tab in the background is slowed down. A pop-out in sight keeps the time for it.
    on: (event: string, cb: (x?: any) => void) => (event === 'tick' ? hear((w) => { if ('tick' in w) cb() }) : () => {}),
  }
}
