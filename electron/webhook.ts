import { createHash, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { parseWebhook } from '../src/core/notify'
import type { NewNotif } from '../src/core/types'

interface WebhookOptions {
  port?: number
  /** Read the current value in main so rotation takes effect without restarting. */
  token(): string | null
  incoming(body: NewNotif & { key?: string }): void | Promise<void>
  now?: () => number
  timeoutMs?: number
}

const maxBytes = 16 * 1024
const digest = (value: string) => createHash('sha256').update(value).digest()

function authorized(req: IncomingMessage, token: () => string | null) {
  const auth = req.headersDistinct.authorization
  const supplied = auth?.length === 1 && /^Bearer +([!-~]+)$/i.exec(auth[0])?.[1]
  if (!supplied) return false
  try {
    const expected = token()
    return !!expected && timingSafeEqual(digest(supplied), digest(expected))
  } catch {
    // A locked or unavailable credential store cannot authorize a request.
    return false
  }
}

function localHost(hosts: string[] | undefined) {
  if (hosts?.length !== 1) return false
  const match = /^(?:127\.0\.0\.1|localhost)(?::([0-9]{1,5}))?$/i.exec(hosts[0])
  return !!match && (!match[1] || (+match[1] > 0 && +match[1] <= 65535))
}

/** Start only while enabled. The sole output is a sanitized incoming notification. */
export async function startWebhook({
  port = 4271, token, incoming, now = () => performance.now(), timeoutMs = 5000,
}: WebhookOptions) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new RangeError('Invalid webhook port')
  const requests: number[] = []

  function handle(req: IncomingMessage, res: ServerResponse) {
    const reply = (status: number) => {
      res.writeHead(status, { Connection: 'close', 'Content-Length': 0 })
      res.end()
    }
    // Web pages are turned away before counting, so one cannot use up the limit and silence real scripts.
    const headers = req.headersDistinct
    if (headers.origin || !localHost(headers.host)) return reply(403)
    const time = now()
    while (requests.length && time - requests[0] >= 60_000) requests.shift()
    if (requests.length >= 30) return reply(429)
    requests.push(time)
    if (req.url !== '/notify') return reply(404)
    if (req.method !== 'POST') return reply(405)
    if (!authorized(req, token)) return reply(401)
    if (Number(req.headers['content-length']) > maxBytes) return reply(413)
    if (req.headers.expect) res.writeContinue()

    const chunks: Buffer[] = []
    let size = 0
    req.on('error', () => res.destroy())
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) {
        if (!res.writableEnded) reply(413)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', async () => {
      if (res.writableEnded || res.destroyed) return
      if (req.rawTrailers.length) return reply(400)
      // Rotation can invalidate a request while its body is still arriving.
      if (!authorized(req, token)) return reply(401)
      let body: unknown
      try {
        body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)))
      } catch {
        return reply(400)
      }
      const notification = parseWebhook(body)
      if ('error' in notification) return reply(400)
      // The renderer parses incoming again. Restore only the cleaned key in wire format.
      const { dedupeKey, ...fields } = notification
      const key = dedupeKey?.slice(`hook:${fields.source}:`.length)
      try {
        await incoming(key ? { ...fields, key } : fields)
        reply(204)
      } catch {
        reply(500)
      }
    })
  }

  const server = createServer({ maxHeaderSize: 8192 }, handle)
  // Do not silently truncate the header list before checking Origin and duplicate headers.
  server.maxHeadersCount = 0
  server.maxConnections = 32
  server.maxRequestsPerSocket = 1
  server.on('checkContinue', handle)
  server.on('connection', socket => {
    // A hard deadline includes partial headers and bodies even if bytes keep arriving.
    const timer = setTimeout(() => socket.destroy(), timeoutMs)
    socket.once('close', () => clearTimeout(timer))
  })
  server.listen({ host: '127.0.0.1', port })
  await once(server, 'listening')
  return {
    port: (server.address() as AddressInfo).port,
    close: () => new Promise<void>(resolve => {
      server.close(() => resolve())
      server.closeAllConnections()
    }),
  }
}
