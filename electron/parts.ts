import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cpus } from 'node:os'
import type { DesktopSettings } from '../src/platform/types'
import { jsonFile } from './files'
import { createAppTime } from './apptime'
import { createLocal } from './local'
import { createLogs } from './logs'
import { createPhone, lanAddress, type SavedDevice } from './phone'
import { phonePage } from './phone-page'
import { createSecrets } from './secrets'
import { createSystem } from './volume'
import { createMedia, createStats, type Self } from './stats'
import { createRunning } from './system'
import { createUsage } from './usage'
import { startWebhook } from './webhook'

declare const __ASSETS__: Record<string, string>
const assets = typeof __ASSETS__ === 'undefined' ? {} : __ASSETS__

interface Dependencies {
  data(name: string): string
  vault: Parameters<typeof createSecrets>[0]['vault']
  self(): Self
  fetch: typeof fetch
  incoming(body: unknown): void
  /** What paired devices ask for, and what the person should hear about them. */
  link: Pick<Parameters<typeof createPhone>[0], 'act' | 'allow' | 'joined' | 'gone' | 'watching' | 'sites'>
  front(app: string): void
  current?(app: string): void
  closed?(app: string): void
  full?(on: boolean): void
  /** Seconds since somebody touched the computer, and whether Pharos itself is in front. */
  idle?(): number
  ourselves?(): boolean
  /** The picture a phone puts on its home screen. */
  icon: string
  /** Only for tests, on machines without a home network. */
  phoneHost?: string
}
interface Server { port: number; close(): Promise<void> }

const picture = (path: string) => { try { return readFileSync(path) } catch { return undefined } }

/** The modules behind the desktop features, put together in one place. */
export function createParts({ data, vault, self, fetch, incoming, link, front, current, closed, full, idle, ourselves, icon, phoneHost }: Dependencies) {
  const secrets = createSecrets({ path: data('keys.json'), vault })
  const logs = createLogs()
  const media = createMedia({ platform: process.platform })
  const system = createSystem({ platform: process.platform, front, current, closed, full })
  const appTime = createAppTime({ store: jsonFile(data('apptime.json'), { days: [] }), front: () => (ourselves?.() ? 'Pharos' : system.front()), idle: idle ?? (() => 0) })
  const local = createLocal()
  const stats = createStats({ self, folder: data('.') })
  const running = createRunning(cpus().length)
  const devices = jsonFile<SavedDevice[]>(data('phones.json'), [])
  const phone = createPhone({ page: phonePage, icon: picture(icon), vault, host: phoneHost, store: { load: devices.load, save: devices.save }, ...link })
  const mirror = createPhone({
    page: '', act: async () => 'Read only', vault, host: phoneHost ? lanAddress() ?? phoneHost : undefined,
    store: jsonFile<SavedDevice[]>(data('mirrors.json'), []),
    mirror: path => {
      const type = assets[path]
      if (!Object.hasOwn(assets, path)) return
      const body = picture(join(__dirname, 'mirror', path === '/' ? 'mirror.html' : path.slice(1)))
      return body && { body, type }
    },
  })
  let mirrorServer: Server | null = null
  let mirrorPort = 0
  let mirrorAt: string | undefined
  async function openMirror(port: number) {
    const server = await mirror.start(port)
    mirrorAt = lanAddress()
    return server
  }
  let phoneServer: Server | null = null
  let phoneAt: string | undefined
  /** Set while the phone deck should be up, also when the network is away and it cannot be. */
  let phonePort: number | null = null
  let webhook: Server | null = null
  let site: Server | null = null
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

  /** Follows the computer to another network, and tries again when there was none, as when it starts before the Wi-Fi does. */
  function mend() {
    busy = busy.then(async () => {
      if (mirrorPort && (!mirrorServer || mirrorAt !== lanAddress())) {
        await mirrorServer?.close()
        mirrorServer = await openMirror(mirrorPort).catch(() => null)
      }
      if (!phonePort || (phoneServer && lanAddress() === phoneAt)) return
      await phoneServer?.close()
      phoneServer = null
      phoneServer = await openPhone(phonePort)
    }).catch(() => {})
    return busy
  }
  const mending = setInterval(() => void mend(), 30_000)

  return {
    secrets, mirror,
    media, stats, running, system, local, appTime,
    phone: {
      ...phone,
      async info(fresh: boolean) {
        await mend()
        return phone.info(fresh)
      },
    },
    stopLogs: logs.stop, tokens: logs.tokens, officialUsage: createUsage({ fetch, key: secrets.get }),
    webhookToken: async (rotate: boolean) => (webhook ? token(rotate) : null),
    /** One change at a time, so two quick clicks cannot leave a server behind. */
    serve(s: Pick<DesktopSettings, 'phone' | 'site' | 'webhook'> & Partial<DesktopSettings>) {
      const run = busy.then(async () => {
        mirrorPort = s.mirror?.enabled ? s.mirror.port : 0
        mirrorServer = await match(mirrorServer, s.mirror ?? { enabled: false, port: 4274 }, openMirror)
        if (!mirrorPort) mirror.off('mirror')
        phonePort = s.phone.enabled ? s.phone.port : null
        if (s.webhook.enabled && !token()) throw new Error('This computer has no safe place for the webhook token.')
        webhook = await match(webhook, s.webhook, (port) => startWebhook({ port, token: () => secrets.own.get('webhook'), incoming }))
        phoneServer = await match(phoneServer, s.phone, openPhone)
        if (!s.phone.enabled) phone.off('phone')
        site = await match(site, s.site, (port) => phone.start(port, true))
        // Its devices may have come over the Wi-Fi, where the listener for phones is still open.
        if (!s.site.enabled) phone.off('web')
      })
      busy = run.catch(() => {})
      return run
    },
    erase: async () => { secrets.erase(); phone.erase(); mirror.erase(); appTime.clear() },
    stop: () => { clearInterval(mending); media.stop(); appTime.stop(); system.stop(); logs.stop(); void webhook?.close(); void mirrorServer?.close(); void phoneServer?.close(); void site?.close() },
  }
}
