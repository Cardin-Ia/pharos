import { create } from 'zustand'
import { MAX_STEPS } from '../core/actions'
import type { Step } from '../core/types'
import { platform } from '../platform'
import { useData } from '../store/data'
import { useLayout } from '../store/layout'
import { useRules } from '../store/rules'
import { settings, useSettings } from '../store/settings'
import { ui } from '../store/ui'

/**
 * Records what the person does inside Pharos as the steps of a new button: buttons pressed, websites opened, themes,
 * layouts, modes, timers, rules and quiet. It never sees keys or clicks, and nothing of other apps. What comes out is only a
 * draft in the editor. It is saved and allowed there, the same way as any other button.
 */
export const useRecorder = create<{ board: string | null; steps: Step[] }>(() => ({ board: null, steps: [] }))
/** What a button does is already written down by its own steps, and what a rule or a paired device does is not the person's. */
let quiet = 0
/** How many buttons that the person pressed are still at it. */
let own = 0
/** When the person last touched this window. A change that comes without that came from elsewhere: another window, a phone, the clock. */
let hand = -Infinity
const BY_HAND = 1000
let stop: (() => void) | null = null

/** Of two in a row that set the same thing, only the last one matters. */
export function add(steps: Step[], s: Step): Step[] {
  const old = steps.at(-1)
  const same = old?.type === s.type && ['theme', 'profile', 'mode', 'dnd', 'volume'].includes(s.type)
  return [...(same ? steps.slice(0, -1) : steps), s].slice(0, MAX_STEPS)
}
export const record = (s: Step) => { if (useRecorder.getState().board) useRecorder.setState((r) => ({ steps: add(r.steps, s) })) }
/** Something in Pharos changed. It counts when the person just did something here. */
const byHand = () => !quiet && performance.now() - hand < BY_HAND
const changed = (s: Step) => { if (byHand()) record(s) }
/** Nothing that happens until the answer is called is recorded. */
export function quietly(): () => void {
  if (!useRecorder.getState().board) return () => {}
  quiet++
  // What was changed is heard of a moment later than it is done.
  return () => { setTimeout(() => { quiet-- }, 100) }
}
/** Called around a button the person pressed. Gives what to call when it is through. */
export function recordRun(steps: Step[]): () => void {
  for (const s of steps) record(structuredClone(s))
  const loud = quietly()
  own++
  return () => { loud(); setTimeout(() => { own-- }, 100) }
}

export function startRecording(board: string) {
  stop?.()
  useRecorder.setState({ board, steps: [] })
  let was = settings()
  let timer = useData.getState().timer?.id
  let layout = useLayout.getState().active
  let rules = useRules.getState().rules
  const openUrl = platform.openUrl
  const touch = (e: Event) => { if (e.isTrusted) hand = performance.now() }
  const TOUCHES = ['pointerdown', 'pointerup', 'click', 'keydown', 'input', 'change'] as const
  for (const t of TOUCHES) addEventListener(t, touch, true)
  platform.openUrl = (url) => { changed({ type: 'url', url }); openUrl(url) }
  const off = [
    useSettings.subscribe((s) => {
      if (s.theme !== was.theme) changed({ type: 'theme', theme: s.theme })
      if (s.dnd !== was.dnd) changed({ type: 'dnd', value: s.dnd ? 'on' : 'off' })
      const mode = s.mode !== was.mode
      was = s
      // The window changes with the mode, and this bar cannot come along, so it is always the last thing.
      if (mode && (own || byHand())) { changed({ type: 'mode', mode: s.mode }); setTimeout(() => { if (useRecorder.getState().board) { settings().set({ mode: 'dashboard' }); void platform.setMode('dashboard'); finish() } }, 400) }
    }),
    useData.subscribe(({ timer: t }) => {
      if (t?.id === timer) return
      timer = t?.id
      changed(t ? { type: 'timer', minutes: Math.max(1, Math.round(t.total / 60e3)), ...(t.label && { label: t.label }) } : { type: 'stop' })
    }),
    useLayout.subscribe((l) => { if (l.active !== layout) { layout = l.active; changed({ type: 'profile', profile: l.active }) } }),
    useRules.subscribe(({ rules: now }) => {
      if (now === rules) return
      for (const r of now) { const o = rules.find((x) => x.id === r.id); if (o && o.on !== r.on) changed({ type: 'rule', rule: r.id, name: r.name || undefined, value: r.on ? 'on' : 'off' }) }
      rules = now
    }),
  ]
  stop = () => { for (const f of off) f(); for (const t of TOUCHES) removeEventListener(t, touch, true); platform.openUrl = openUrl; stop = null }
}

/** Ends it, and opens the editor with what was recorded. */
export function finish(keep = true) {
  const { board, steps } = useRecorder.getState()
  stop?.()
  useRecorder.setState({ board: null, steps: [] })
  if (keep && board && steps.length) ui({ editSlot: { board, id: null, steps } })
}
