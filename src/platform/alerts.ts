import { useEffect } from 'react'
import { create } from 'zustand'
import { ui } from '../store/ui'
import { isDemo, PREFIX } from './storage'
import type { Platform } from './types'

/**
 * Notifications from the system itself, for when Pharos is out of sight. The browser's permission belongs to this
 * browser, so the choice that goes with it stays here too and is never part of an export.
 */
export type AlertState = 'unsupported' | 'ask' | 'on' | 'off' | 'blocked'
export interface Alert { title: string; body?: string; silent?: boolean }

const KEY = `${PREFIX}alerts.system`
// The bridge itself, because ./index already needs ./web, which needs this file.
const desktop = () => (typeof window === 'undefined' ? undefined : (window as { pharos?: Platform }).pharos)

function look(): AlertState {
  if (isDemo || typeof Notification === 'undefined' || !isSecureContext) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  const choice = localStorage.getItem(KEY)
  if (choice === 'off') return 'off'
  if (Notification.permission === 'default') return 'ask'
  return choice === 'on' ? 'on' : 'off'
}

const useState = create<{ state: AlertState }>(() => ({ state: desktop() && !isDemo ? 'off' : look() }))
const show = (state: AlertState) => { if (useState.getState().state !== state) useState.setState({ state }) }
/** Looks again. The person can change the permission in the browser, or the switch in another window. */
export async function checkAlerts() {
  const d = desktop()
  if (d && !isDemo) { const s = await d.settings.get(); if (s) show(s.nativeNotifications ? 'on' : 'off') } else show(look())
}
export const alertState = () => useState.getState().state

export function useAlerts(): AlertState {
  useEffect(() => {
    const again = () => { void checkAlerts() }
    again()
    addEventListener('focus', again)
    addEventListener('storage', again)
    // Not every browser can tell when a permission changes. Coming back to the page is the other moment to look.
    const ask = navigator.permissions?.query({ name: 'notifications' }).then((p) => { p.addEventListener('change', again); return p }, () => null)
    return () => {
      removeEventListener('focus', again)
      removeEventListener('storage', again)
      void ask?.then((p) => p?.removeEventListener('change', again))
    }
  }, [])
  return useState((s) => s.state)
}

/** Only from a click, or the browser will not ask. Gives the state it ends up in. */
export async function turnOn(): Promise<AlertState> {
  const d = desktop()
  if (d && !isDemo) await d.settings.set({ nativeNotifications: true })
  else if (look() !== 'unsupported' && (Notification.permission === 'granted' || (await Notification.requestPermission()) === 'granted')) localStorage.setItem(KEY, 'on')
  await checkAlerts()
  return alertState()
}
export async function turnOff() {
  const d = desktop()
  if (d && !isDemo) await d.settings.set({ nativeNotifications: false })
  else localStorage.setItem(KEY, 'off')
  await checkAlerts()
}

const plain = (s: string, most: number) => s.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, most)

/** Shows one now, whatever is in sight. False when the browser would not. */
export async function showAlert(n: Alert): Promise<boolean> {
  if (look() !== 'on') return false
  const title = plain(n.title, 140)
  const options = { body: plain(n.body ?? '', 400), silent: !!n.silent, icon: new URL('./icon-192.png', document.baseURI).href }
  try {
    // Phones only allow it this way. The worker also answers a click after the page is gone, see sw.js.
    const worker = await navigator.serviceWorker?.getRegistration()
    if (worker?.active) { await worker.showNotification(title, options); return true }
    const note = new Notification(title, options)
    note.onclick = () => { note.close(); window.focus(); ui({ sheet: 'signals' }) }
    return true
  } catch {
    return false
  }
}
/** The browser's side of platform.notify: only for someone who is looking at something else. */
export const alertAway = (n: Alert) => { if (document.hidden || !document.hasFocus()) void showAlert(n) }

/** One to look at. On the desktop these only come while another window is in front, so there is time to go there. */
export async function tryAlert(): Promise<'shown' | 'soon' | 'failed'> {
  const n = { title: 'This is Pharos', body: 'Reminders and signals will look like this.' }
  const d = desktop()
  if (d) { setTimeout(() => d.notify({ ...n, silent: false }), 5000); return 'soon' }
  return (await showAlert(n)) ? 'shown' : 'failed'
}
