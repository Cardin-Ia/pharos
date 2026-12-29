import { createServer } from 'node:http'
import type { Browser } from '../src/connect/signin'
import { Trouble } from '../src/connect/types'

/** The system browser comes back once, to a fresh port on this computer alone. */
export function loopback(open: (url: string) => Promise<void>): Browser {
  return async ({ state, address, signal }, source) => {
    const server = createServer()
    try {
      await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve) })
      const host = (source === 'outlook' ? 'localhost:' : '127.0.0.1:') + (server.address() as { port: number }).port
      const path = source === 'gmailweb' || source === 'gcal' || source === 'outlook' ? '/' : '/signin'
      const url = await address('http://' + host + (path === '/' ? '' : path))
      signal.throwIfAborted()
      return await new Promise<URLSearchParams>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
        let done = false
        server.on('request', (req, res) => {
          const raw = req.url ?? ''
          const split = raw.indexOf('?')
          const at = raw.slice(0, split)
          const q = new URLSearchParams(raw.slice(split + 1))
          const mine = !done && req.method === 'GET' && req.headers.host === host && at === path && q.getAll('state').length === 1 && q.get('state') === state
          res.writeHead(mine ? 200 : 400, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'", 'referrer-policy': 'no-referrer', connection: 'close' })
          res.end(mine ? 'You can close this tab and return to Pharos.' : 'This is not the sign-in Pharos started.')
          if (mine) { done = true; resolve(q) }
        })
        void open(url).catch(() => reject(new Trouble('The browser could not be opened.')))
      })
    } finally { server.close(); server.closeIdleConnections() }
  }
}
