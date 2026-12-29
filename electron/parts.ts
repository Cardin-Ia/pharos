import { randomBytes } from 'node:crypto'
import type { DesktopSettings, Platform, Result } from '../src/platform/types'
import { jsonFile } from './files'
import { createPhone, lanAddress } from './phone'
import { phonePage } from './phone-page'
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
  /** Only for tests, on machines without a home network. */
  phoneHost?: string
}
const later = async (): Promise<Result<never>> => ({ ok: false, error: 'Not built yet.' })
interface Server { port: number; close(): Promise<void> }

/** The modules behind the desktop features, put together in one place. */
export function createParts({ data, vault, self, fetch, incoming, press, phoneHost }: Dependencies) {
  const secrets = createSecrets({ path: data('keys.json'), vault })
  const media = createMedia({ platform: process.platform })
  const stats = createStats({ self, folder: data('.') })
  const devices = jsonFile<Parameters<Parameters<typeof createPhone>[0]['store']['save']>[0]>(data('phones.json'), [])
  const phone = createPhone({ page: phonePage, press, host: phoneHost, store: { load: devices.load, save: devices.save } })
  let phoneServer: Server | null = null
  let phoneAt: string | undefined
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
    const next = want.enabled ? await start(want.port).catch((e: NodeJS.ErrnoException) => { throw new Error(e.message.startsWith('No private') ? 'This computer is not on a network a phone could reach.' : e.code === 'EADDRINUSE' ? `Port ${want.port} is used by another program.` : `Port ${want.port} could not be opened.`) }) : null
    await server?.close()
    return next
  }

  async function openPhone(port: number) {
    const server = await phone.start(port)
    phoneAt = lanAddress()
    return server
  }

  return {
    secrets,
    media, stats,
    phone: {
      ...phone,
      /** Settings asks while the page is open, so a new network is noticed there and the address shown is one that works. */
      async info(fresh: boolean) {
        const run = busy.then(async () => {
          if (!phoneServer || lanAddress() === phoneAt) return
          const { port } = phoneServer
          await phoneServer.close()
          phoneServer = null
          phoneServer = await openPhone(port)
        })
        busy = run.catch(() => {})
        await busy
        return phone.info(fresh)
      },
    },
    tokens: later as Platform['tokens'], officialUsage: createUsage({ fetch, key: secrets.get }),
    webhookToken: async (rotate: boolean) => (webhook ? token(rotate) : null),
    /** One change at a time, so two quick clicks cannot leave a server behind. */
    serve(s: DesktopSettings) {
      const run = busy.then(async () => {
        if (s.webhook.enabled && !token()) throw new Error('This computer has no safe place for the webhook token.')
        webhook = await match(webhook, s.webhook, (port) => startWebhook({ port, token: () => secrets.own.get('webhook'), incoming }))
        phoneServer = await match(phoneServer, s.phone, openPhone)
      })
      busy = run.catch(() => {})
      return run
    },
    erase: async () => { secrets.erase(); phone.erase() },
    stop: () => { media.stop(); void webhook?.close(); void phoneServer?.close() },
  }
}
