import { randomBytes } from 'node:crypto'
import type { DesktopSettings, Platform, Result } from '../src/platform/types'
import { createSecrets } from './secrets'
import { createMedia, createStats, type Self } from './stats'
import { createUsage } from './usage'
import { startWebhook } from './webhook'

interface Dependencies {
  data(name: string): string
  vault: Parameters<typeof createSecrets>[0]['vault']
  self(): Self
  fetch: typeof fetch
  incoming(body: unknown): void
  press(id: string): void
}
const later = async (): Promise<Result<never>> => ({ ok: false, error: 'Not built yet.' })
interface Server { port: number; close(): Promise<void> }

/** The modules behind the desktop features, put together in one place. */
export function createParts({ data, vault, self, fetch, incoming }: Dependencies) {
  const secrets = createSecrets({ path: data('keys.json'), vault })
  const media = createMedia({ platform: process.platform })
  const stats = createStats({ self, folder: data('.') })
  let webhook: Server | null = null
  let busy: Promise<unknown> = Promise.resolve()

  function token(rotate = false): string | null {
    const old = rotate ? null : secrets.own.get('webhook')
    if (old) return old
    const next = randomBytes(24).toString('base64url')
    return secrets.own.set('webhook', next).ok ? next : null
  }
  /** Opens, moves or closes one server so that it matches the settings. */
  async function match(server: Server | null, want: { enabled: boolean; port: number }, start: (port: number) => Promise<Server>) {
    if (server && want.enabled && server.port === want.port) return server
    // The new one first: if its port is taken, the old one keeps running.
    const next = want.enabled ? await start(want.port).catch((e: NodeJS.ErrnoException) => { throw new Error(e.code === 'EADDRINUSE' ? `Port ${want.port} is used by another program.` : `Port ${want.port} could not be opened.`) }) : null
    await server?.close()
    return next
  }

  return {
    secrets,
    media, stats,
    phone: { info: async (_f: boolean) => null, revoke: async (_id: string) => {}, publish: (_s: unknown) => {} },
    tokens: later as Platform['tokens'], officialUsage: createUsage({ fetch, key: secrets.get }),
    webhookToken: async (rotate: boolean) => (webhook ? token(rotate) : null),
    /** One change at a time, so two quick clicks cannot leave a server behind. */
    serve(s: DesktopSettings) {
      const run = busy.then(async () => {
        if (s.webhook.enabled && !token()) throw new Error('This computer has no safe place for the webhook token.')
        webhook = await match(webhook, s.webhook, (port) => startWebhook({ port, token: () => secrets.own.get('webhook'), incoming }))
      })
      busy = run.catch(() => {})
      return run
    },
    erase: async () => { secrets.erase() },
    stop: () => { media.stop(); void webhook?.close() },
  }
}
