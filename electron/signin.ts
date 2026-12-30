import { createServer, type IncomingMessage } from 'node:http'
import type { Browser } from '../src/connect/signin'
import { Trouble } from '../src/connect/types'

async function bodyOf(req: IncomingMessage) {
  let text = ''
  try { for await (const d of req) if ((text += d).length > 16_000) return '' } catch { return '' }
  return text
}

/** The system browser comes back once, to a fresh port on this computer alone. */
export function loopback(open: (url: string) => Promise<void>): Browser {
  return async (visit, source) => {
    const { address, bridge, signal } = visit
    const server = createServer()
    try {
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
      const { port } = server.address() as { port: number }
      const host = (!bridge && source === 'outlook' ? 'localhost:' : '127.0.0.1:') + port
      const path = source === 'gmailweb' || source === 'gcal' || source === 'outlook' ? '/' : '/signin'
      const url = bridge ? await bridge(port) : await address('http://' + host + (path === '/' ? '' : path))
      const { state } = visit
      signal.throwIfAborted()
      return await new Promise<URLSearchParams>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        let done = false
        server.on('request', async (req, res) => {
          const raw = req.url ?? ''
          const split = raw.indexOf('?')
          const at = split < 0 ? raw : raw.slice(0, split)
          // What comes by way of the website is posted, so that no token is ever in an address here.
          const q = new URLSearchParams(bridge ? await bodyOf(req) : raw.slice(split + 1))
          const mine = !done && req.method === (bridge ? 'POST' : 'GET') && req.headers.host === host && at === path && q.getAll('state').length === 1 && q.get('state') === state
          res.writeHead(mine ? 200 : 400, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'", 'referrer-policy': 'no-referrer', connection: 'close' })
          res.end(mine ? 'You can close this tab and return to Pharos.' : 'This is not the sign-in Pharos started.')
          if (mine) { done = true; resolve(q) }
        })
        void open(url).catch(() => reject(new Trouble('The browser could not be opened.')))
      })
    } finally { server.close(); server.closeIdleConnections() }
  }
}
