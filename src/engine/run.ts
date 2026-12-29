import { allActions, describeStep, DESKTOP_ONLY, isPrivileged, mustConfirm, needsApproval, needsDesktop } from '../core/actions'
import { playSound } from '../core/sound'
import type { Action, Step } from '../core/types'
import { caps, platform } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { activeProfile, useLayout } from '../store/layout'
import { notify } from '../store/notifs'
import { settings } from '../store/settings'
import { confirmBox, toast, ui } from '../store/ui'

export function setMode(mode: ReturnType<typeof settings>['mode']) {
  if (mode === 'tray' && !caps.tray) { toast('Hiding in the tray needs the desktop app.'); return }
  settings().set({ mode })
  ui({ sheet: 'none', palette: false, editing: false })
  void platform.setMode(mode)
}

export function toggleDnd(value: 'on' | 'off' | 'toggle', until?: number) {
  const dnd = value === 'toggle' ? !settings().dnd : value === 'on'
  settings().set({ dnd, dndUntil: dnd ? until : undefined })
  toast(dnd ? 'Do not disturb is on' : 'Do not disturb is off')
}

async function webRequest(s: Extract<Step, { type: 'request' }>): Promise<string> {
  const headers: Record<string, string> = {}
  for (const line of (s.headers ?? '').split('\n')) {
    const i = line.indexOf(':')
    if (i > 0) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim()
  }
  const r = await fetch(s.url, { method: s.method, headers, body: s.method === 'GET' ? undefined : s.body, signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(`The server answered ${r.status}.`)
  return `Answered ${r.status}`
}

/** Steps the app can do by itself. */
async function local(s: Step): Promise<void> {
  switch (s.type) {
    case 'url': platform.openUrl(s.url); return
    case 'sound': playSound(s.sound, settings().sound.volume); return
    case 'theme': settings().set({ theme: s.theme, background: null }); return
    case 'mode': setMode(s.mode); return
    case 'timer': useData.getState().startTimer(s.minutes, 'work', s.label); toast(`${s.minutes} minute timer started`); return
    case 'notify': notify({ title: s.title, body: s.body, source: 'Deck' }); return
    case 'dnd': toggleDnd(s.value); return
    case 'profile': {
      const l = useLayout.getState()
      const p = l.profiles.find((x) => x.id === s.profile || x.name.toLowerCase() === s.profile.toLowerCase())
      if (!p) throw new Error(`There is no layout called ${s.profile}.`)
      l.setProfile(p.id)
      toast(`Layout: ${p.name}`)
      return
    }
    case 'wait': await new Promise((r) => setTimeout(r, s.ms)); return
    case 'request': await webRequest(s); return
    default: throw new Error('This step needs the desktop app.')
  }
}

/**
 * Runs an action the person saved. Callers pass an id, never an action, so there is no path
 * from a notification, a webhook or a phone to a new command.
 */
export async function runAction(id: string, from: 'deck' | 'hotkey' | 'palette' | 'phone' = 'deck'): Promise<boolean> {
  const a = allActions(useDeck.getState()).find((x) => x.id === id)
  if (!a) { toast('That button no longer exists.', 'bad'); return false }
  if (from === 'phone' && !a.phone) return false
  if (!a.steps.length) { toast('This button has nothing to do yet. Edit it to add a step.'); return false }
  if (needsDesktop(a) && !caps.commands) { toast(`"${a.label}" needs the desktop app.`); return false }
  if (!isTrusted(a)) {
    if (from === 'phone') return false
    ui({ sheet: 'review' })
    return false
  }
  const native = caps.commands && needsApproval(a)
  if (mustConfirm(a) && !native) {
    const ok = await confirmBox({ title: `Run "${a.label}"?`, body: 'This one asks first every time.', code: a.steps.map(describeStep).join('\n'), yes: 'Run it', danger: true })
    if (!ok) return false
  }
  let run = ''
  if (native) {
    // The desktop side keeps its own copy of approved steps and asks about destructive ones itself.
    const r = await platform.deck.begin(a.id)
    if (!r.ok) { if (r.error) toast(r.error, 'bad'); return false }
    run = r.data
  }
  for (const [i, s] of a.steps.entries()) {
    try {
      if (caps.commands && isPrivileged(s)) {
        const r = await platform.deck.runStep(run, i)
        if (!r.ok) throw new Error(r.error)
        if (s.type === 'command' && s.showOutput) ui({ output: { title: a.label, text: r.data } })
      } else {
        if (DESKTOP_ONLY.has(s.type)) throw new Error('This step needs the desktop app.')
        await local(s)
      }
    } catch (e) {
      toast(`${a.label}, step ${i + 1}: ${(e as Error).message}`, 'bad')
      return false
    }
  }
  return true
}

/** Saves an action the person just wrote or reviewed. On desktop, system steps also need a yes outside the page. */
export async function approveAction(a: Action): Promise<boolean> {
  if (caps.commands && needsApproval(a) && !(await platform.deck.approve(a))) return false
  useDeck.getState().trust(a)
  return true
}

export const profileName = () => activeProfile(useLayout.getState()).name
