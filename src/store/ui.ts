import { create } from 'zustand'
import type { Action, Step } from '../core/types'
import { hear, say } from '../platform/channel'

export type Sheet = 'none' | 'routines' | 'numbers' | 'harbor' | 'crew' | 'rules' | 'signals' | 'settings' | 'themes' | 'widgets' | 'tokens' | 'review' | 'brief' | 'modes' | 'today' | 'share' | 'shortcuts' | 'activity' | 'ask'
export interface Ask { title: string; body: string; code?: string; yes: string; danger?: boolean; done: (ok: boolean) => void }
export interface AskText { title: string; value: string; yes: string; /** How long it may be, 40 letters unless it says otherwise. */ max?: number; done: (v: string | null) => void }
export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'bad'; action?: { label: string; run: () => void } }

interface Ui {
  tour: number
  sheet: Sheet
  settingsTab: string
  /** A code for a theme or a layout that came with a link. It is only looked at until somebody says yes. */
  shared: string
  palette: boolean
  /** The simple home shows on a phone, and not one of the widget pages. */
  home: boolean
  editing: boolean
  ask: Ask | null
  askText: AskText | null
  toasts: Toast[]
  editSlot: { board: string; id: string | null; action?: Action; /** What was recorded, for a new button. */ steps?: Step[] } | null
  /** The widget whose settings are open, and its page unless it is in a mode. */
  editWidget: { page?: string; id: string } | null
  /** The connection that is being set up or looked at. */
  connect: { source: string; link?: string } | null
  /** Setup is being gone through once more, so nothing is suggested that would change what is there. */
  again: boolean
  /** Rises with each celebration so buddies and confetti can react. */
  cheer: number
  /** What the buddy was asked to say. The number tells the same words said twice apart. */
  /** What a rule wants said, oldest first. Several can come in one go. */
  spoken: { text: string; n: number; at: number }[]
  lowPower: boolean
  output: { title: string; text: string } | null
}

export const useUi = create<Ui>(() => ({
  tour: -1, sheet: 'none', settingsTab: 'general', shared: '', palette: false, home: true, editing: false, ask: null, askText: null, toasts: [], editSlot: null, editWidget: null, connect: null, again: false, cheer: 0, spoken: [], lowPower: false, output: null,
}))
export const ui = useUi.setState
export const openSettings = (tab: string) => ui({ sheet: 'settings', settingsTab: tab })
const bump = () => ui((s) => ({ cheer: s.cheer + 1 }))
/** Every window hears it, so a buddy that floats in its own window celebrates too. */
export const cheer = () => { bump(); say({ cheer: true }) }
const speakHere = (text: string) => ui((s) => ({ spoken: [...s.spoken, { text, n: (s.spoken.at(-1)?.n ?? 0) + 1, at: Date.now() }].slice(-8) }))
/** Puts words in the buddy's mouth, wherever it is standing. */
export const speak = (text: string) => { speakHere(text); say({ speak: text }) }
hear((w) => { if ('cheer' in w) bump(); if ('speak' in w && typeof w.speak === 'string') speakHere(w.speak.slice(0, 300)) })

let n = 0
export function toast(text: string, tone: Toast['tone'] = 'info', action?: Toast['action']) {
  const id = ++n
  ui((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, tone, action }] }))
  setTimeout(() => ui((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), Math.max(action ? 7000 : 4200, text.length * 75))
}
export const confirmBox = (a: Omit<Ask, 'done'>) =>
  new Promise<boolean>((resolve) => ui({ ask: { ...a, done: (ok) => { ui({ ask: null }); resolve(ok) } } }))
export const nameBox = (title: string, value = '', yes = 'Save') =>
  new Promise<string | null>((resolve) => ui({ askText: { title, value, yes, done: (v) => { ui({ askText: null }); resolve(v?.trim().slice(0, 40) || null) } } }))
