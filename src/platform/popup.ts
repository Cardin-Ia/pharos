import type { Browser } from '../connect/signin'
import { Trouble } from '../connect/types'

export function redirectFor(source: string, desktop: boolean) {
  if (desktop) return source === 'gmailweb' ? '' : 'http://127.0.0.1:4273/signin'
  const url = new URL('./signin.html', location.href)
  if (source === 'spotify' && url.hostname === 'localhost') url.hostname = '127.0.0.1'
  return url.href
}

export const popup: Browser = async ({ address, signal }, source) => {
  if (!window.isSecureContext) throw new Trouble('Open Pharos over https or on localhost to sign in.')
  const back = redirectFor(source, false)
  const origin = new URL(back).origin
  // Open during the click, before waiting for the proof to be made.
  let clean = () => {}
  const tab = window.open('about:blank', '_blank', 'popup,width=540,height=720')
  if (!tab) throw new Trouble('The browser blocked the pop-up. Allow pop-ups for this site and try again.')
  try {
    const url = await address(back)
    signal.throwIfAborted()
    return await new Promise<URLSearchParams>((resolve, reject) => {
      const closed = () => reject(new Trouble('The sign-in window closed. Check the Client ID and redirect address, then try again.'))
      const timer = setInterval(() => { if (tab.closed) closed() }, 500)
      const receive = (e: MessageEvent) => {
        if (e.origin !== origin || e.source !== tab) return
        if (e.data === 'pharos:ready') tab.postMessage('pharos:receive', origin)
        else if (typeof e.data?.pharosSignIn === 'string') resolve(new URLSearchParams(e.data.pharosSignIn))
      }
      const abort = () => reject(signal.reason)
      window.addEventListener('message', receive)
      signal.addEventListener('abort', abort, { once: true })
      clean = () => {
        clearInterval(timer)
        window.removeEventListener('message', receive)
        signal.removeEventListener('abort', abort)
      }
      if (tab.closed) closed()
      else tab.location.replace(url)
    })
  } finally { clean(); tab.close() }
}
