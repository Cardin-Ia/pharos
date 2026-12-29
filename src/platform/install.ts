import { create } from 'zustand'
import type { Platform } from './types'

/** What Chrome, Edge and most Android browsers send when the site may be installed. It is not in TypeScript's own list. */
interface InstallEvent extends Event { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> }

const inBrowser = typeof window !== 'undefined' && typeof matchMedia === 'function'
const desktop = inBrowser && !!(window as { pharos?: Platform }).pharos
/** An iPhone or iPad. Newer iPads say they are a Mac, but no Mac has a touch screen. */
export const onApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Where to find it in browsers that have no button for a page to press. */
function byHand(): string | null {
  if (!inBrowser || desktop) return null
  if (onApple()) return 'Press Share, then Add to Home Screen.'
  if (/Macintosh/.test(navigator.userAgent) && /Version\/[\d.]+ Safari/.test(navigator.userAgent)) return 'Open the File menu, then pick Add to Dock.'
  return null
}

interface Install {
  /** The browser is ready to ask, so `install` will do something. */
  canInstall: boolean
  /** Running as an app of its own right now, or installed a moment ago. */
  installed: boolean
  /** What to say when there is no button to press. Null when this browser offers no way we know of. */
  how: string | null
}
export const useInstall = create<Install>(() => ({
  canInstall: false, how: byHand(),
  installed: desktop || (inBrowser && (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true)),
}))

let waiting: InstallEvent | null = null
// This can come very early, so it is listened for as soon as this file loads.
if (inBrowser && !desktop) {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); waiting = e as InstallEvent; useInstall.setState({ canInstall: true }) })
  addEventListener('appinstalled', () => { waiting = null; useInstall.setState({ canInstall: false, installed: true }) })
}

/** Lets the browser ask. Only from a click, and each offer from the browser works once. */
export async function install(): Promise<boolean> {
  const e = waiting
  if (!e) return false
  waiting = null
  useInstall.setState({ canInstall: false })
  return (await e.prompt()).outcome === 'accepted'
}
