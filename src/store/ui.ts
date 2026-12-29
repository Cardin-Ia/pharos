import { create } from 'zustand'
import type { Action } from '../core/types'
import { hear, say } from '../platform/channel'

export type Sheet = 'none' | 'signals' | 'settings' | 'themes' | 'widgets' | 'tokens' | 'review' | 'brief'
export interface Ask { title: string; body: string; code?: string; yes: string; danger?: boolean; done: (ok: boolean) => void }
export interface AskText { title: string; value: string; yes: string; done: (v: string | null) => void }
export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'bad' }

interface Ui {
  sheet: Sheet
  settingsTab: string
  palette: boolean
  editing: boolean
  ask: Ask | null
  askText: AskText | null
  toasts: Toast[]
  editSlot: { board: string; id: string | null; action?: Action } | null
  /** Setup is being gone through once more, so nothing is suggested that would change what is there. */
  again: boolean
  /** Rises with each celebration so buddies and confetti can react. */
  cheer: number
  lowPower: boolean
  output: { title: string; text: string } | null
}

export const useUi = create<Ui>(() => ({
  sheet: 'none', settingsTab: 'general', palette: false, editing: false, ask: null, askText: null, toasts: [], editSlot: null, again: false, cheer: 0, lowPower: false, output: null,
}))
export const ui = useUi.setState
export const openSettings = (tab: string) => ui({ sheet: 'settings', settingsTab: tab })
const bump = () => ui((s) => ({ cheer: s.cheer + 1 }))
/** Every window hears it, so a buddy that floats in its own window celebrates too. */
export const cheer = () => { bump(); say({ cheer: true }) }
hear((w) => { if ('cheer' in w) bump() })

let n = 0
export function toast(text: string, tone: Toast['tone'] = 'info') {
  const id = ++n
  ui((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone }] }))
  setTimeout(() => ui((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), Math.max(4200, text.length * 75))
}
export const confirmBox = (a: Omit<Ask, 'done'>) =>
  new Promise<boolean>((resolve) => ui({ ask: { ...a, done: (ok) => { ui({ ask: null }); resolve(ok) } } }))
export const nameBox = (title: string, value = '', yes = 'Save') =>
  new Promise<string | null>((resolve) => ui({ askText: { title, value, yes, done: (v) => { ui({ askText: null }); resolve(v?.trim().slice(0, 40) || null) } } }))
