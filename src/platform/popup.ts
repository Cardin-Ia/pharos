import type { Browser } from '../connect/signin'
import { Trouble } from '../connect/types'

export function redirectFor(source: string, desktop: boolean) {
  if (desktop && source === 'outlook') return 'http://localhost'
  if (desktop) return source === 'gmailweb' || source === 'gcal' ? '' : 'http://127.0.0.1:4273/signin'
  const url = new URL('./signin.html', location.href)
  if (source === 'spotify' && url.hostname === 'localhost') url.hostname = '127.0.0.1'
  return url.href
}

const waiting = new Map<string, Window>()
function openTab() {
  if (!window.isSecureContext) throw new Trouble('Open Pharos over https or on localhost to sign in.')
  const tab = window.open('about:blank', '_blank', 'popup,width=540,height=720')
  if (!tab) throw new Trouble('The browser blocked the pop-up. Allow pop-ups for this site and try again.')
  return tab
}

/** Safari needs the window during the click. Only the tab that gets the lock may navigate it. */
export async function lockedSignIn(link: string, start: () => Promise<void>) {
  const tab = openTab()
  try {
    await navigator.locks.request('pharos:signin:' + link, { ifAvailable: true }, async (lock) => {
      if (!lock) throw new Trouble('A sign-in for this connection is open in another tab.')
      waiting.set(link, tab)
      try { await start() } finally { waiting.delete(link) }
    })
  } finally { if (!tab.closed) tab.close() }
}

export const popup: Browser = async ({ link, address, signal }, source) => {
  if (!window.isSecureContext) throw new Trouble('Open Pharos over https or on localhost to sign in.')
  const back = redirectFor(source, false)
  const origin = new URL(back).origin
  let clean = () => {}
  const tab = waiting.get(link ?? '') ?? openTab()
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
