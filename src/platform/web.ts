import { fetchGitHub } from '../core/github'
import { parseICal } from '../core/ical'
import type { Caps, Platform, Result, Role, SecretName } from './types'

const NEEDS_DESKTOP = 'This needs the Pharos desktop app.'
const no = <T>(error = NEEDS_DESKTOP): Promise<Result<T>> => Promise.resolve({ ok: false, error })
const caps: Caps = {
  desktop: false, secureSecrets: false, tray: false, hotkeys: false, commands: false, stats: false, nowPlaying: false,
  logs: false, webhook: false, phone: false, gmail: false, usageApi: false,
}

// Browser secrets live for this tab only, unless the person ticks "remember".
const KEY = 'pharos:secret:'
const read = (n: SecretName) => sessionStorage.getItem(KEY + n) ?? localStorage.getItem(KEY + n)

export function webPlatform(role: Role = 'main'): Platform {
  return {
    os: 'web', role, caps,
    openUrl: (url) => void window.open(url, '_blank', 'noopener,noreferrer'),
    setMode: async () => {},
    secrets: {
      set: async (n, v, remember) => {
        ;(remember ? localStorage : sessionStorage).setItem(KEY + n, v)
        return { ok: true, data: true }
      },
      clear: async (n) => { sessionStorage.removeItem(KEY + n); localStorage.removeItem(KEY + n) },
      present: async () => ({ github: !!read('github'), ical: !!read('ical'), anthropicAdmin: false, openaiAdmin: false, gmail: false }),
    },
    deck: { approve: async () => true, approvals: async () => ({}), begin: () => no(), runStep: () => no() },
    calendar: async (from, to) => {
      const url = read('ical')
      if (!url) return { ok: false, error: 'No calendar connected.' }
      try {
        const r = await fetch(url.replace(/^webcal:/, 'https:'))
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
    officialUsage: () => no(),
    stats: () => no(),
    media: { read: () => no(), send: async () => {} },
    settings: { get: async () => null, set: () => no() },
    hotkeys: async () => [],
    webhookToken: async () => null,
    phone: { info: async () => null, revoke: async () => {}, publish: () => {} },
    notify: () => {},
    win: () => {},
    solid: () => {},
    on: () => () => {},
  }
}
