import { create } from 'zustand'
import { caps } from '../platform'
// Listens for the browser's offer to install, which can come before anything that shows it has loaded.
import '../platform/install'
import { settled, unsaved } from '../store/persist'
import { toast, ui } from '../store/ui'

/** True once a newer version has been fetched and only waits for the person to say so. */
export const useNewVersion = create<{ ready: boolean }>(() => ({ ready: false }))

let going = false
/** Switches to the new version. What was changed until now is saved first. */
export async function loadNewVersion() {
  if (going) return
  going = true
  await settled()
  if (unsaved()) {
    going = false
    toast('Your last changes could not be saved, and switching would lose them. Make some room and try again.', 'bad')
    return
  }
  const next = (await navigator.serviceWorker?.getRegistration())?.waiting
  const load = () => location.reload()
  // Another tab may have switched already. Then there is nothing to wait for.
  if (!next) { load(); return }
  navigator.serviceWorker.addEventListener('controllerchange', load, { once: true })
  next.postMessage({ type: 'take' })
  setTimeout(load, 4000)
}

/** Asks the worker that is waiting whether this page is already its version. */
const same = (w: ServiceWorker) => new Promise<boolean>((ok) => {
  const { port1, port2 } = new MessageChannel()
  port1.onmessage = (e) => ok(e.data === true)
  setTimeout(() => ok(false), 3000)
  w.postMessage({ type: 'same', entry: document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src }, [port2])
})

async function offer(w: ServiceWorker) {
  if (await same(w)) w.postMessage({ type: 'take', alone: true })
  else useNewVersion.setState({ ready: true })
}

/**
 * Makes the website work without a connection. Only the built website does this: while developing it would keep
 * serving old files, and the desktop app has all of its files with it anyway.
 */
export async function startOffline() {
  if (!import.meta.env.PROD || caps.desktop || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  sw.addEventListener('message', (e) => { if (e.data?.type === 'signals') ui({ sheet: 'signals' }) })
  try {
    const reg = await sw.register(new URL('./sw.js', document.baseURI))
    const watch = (w: ServiceWorker | null) => {
      if (!w) return
      // Without a worker in charge this is the first visit, and there is nothing newer to offer.
      const done = () => { if (w.state === 'installed' && sw.controller) void offer(w) }
      w.addEventListener('statechange', done)
      done()
    }
    watch(reg.waiting)
    watch(reg.installing)
    reg.addEventListener('updatefound', () => watch(reg.installing))
    // An installed app can stay open for weeks, and a browser only looks for news when a page is opened.
    setInterval(() => { if (navigator.onLine) void reg.update().catch(() => {}) }, 3600e3)
    // The rest of the app is fetched once this page has gone quiet, unless the person asked to save data.
    const { active } = await sw.ready
    if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
    const fill = () => active?.postMessage({ type: 'fill' })
    setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(fill, { timeout: 10_000 }) : fill()), 4000)
  } catch {
    // Some browsers and private windows do not allow this. Pharos then simply needs a connection.
  }
}
