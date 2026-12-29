import type { Account, DesktopSettings, Platform, Result, SecretName } from '../src/platform/types'

interface Dependencies {
  data(name: string): string
  fetch(url: string, init?: RequestInit): Promise<Response>
  incoming(body: unknown): void
  press(id: string): void
}
const later = async (): Promise<Result<never>> => ({ ok: false, error: 'Not built yet.' })

/** The modules behind the desktop features, put together in one place. */
export function createParts(_: Dependencies) {
  const present: Record<Account, boolean> = { github: false, ical: false, anthropicAdmin: false, openaiAdmin: false, xaiManagement: false, gmail: false }
  return {
    secrets: { get: (_name: string): string | null => null, set: async (_n: SecretName, _v: string): Promise<Result<true>> => later(), clear: async (_n: string) => {}, present: () => present },
    media: { read: later as Platform['media']['read'], send: async (_c: string) => {} },
    phone: { info: async (_f: boolean) => null, revoke: async (_id: string) => {}, publish: (_s: unknown) => {} },
    tokens: later as Platform['tokens'], stats: later as Platform['stats'], officialUsage: later as Platform['officialUsage'],
    webhookToken: async (_r: boolean): Promise<string | null> => null,
    serve: async (_s: DesktopSettings) => {},
    erase: async () => {},
    stop: () => {},
  }
}
