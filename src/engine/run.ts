import { describeStep, findAction, fingerprint, isPrivileged, mustConfirm, needsApproval, needsDesktop, stepNeedsDesktop } from '../core/actions'
import { appLink } from '../core/applinks'
import { splitSecrets } from '../core/secrets'
import { playSound } from '../core/sound'
import type { Action, Step } from '../core/types'
import { caps, platform } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck, withSlot } from '../store/deck'
import { useLayout } from '../store/layout'
import { notify } from '../store/notifs'
import { quietNow } from '../core/notify'
import { transact, uid } from '../store/persist'
import { settings } from '../store/settings'
import { confirmBox, toast, ui } from '../store/ui'

export function setMode(mode: ReturnType<typeof settings>['mode']): boolean {
  if (mode === 'tray' && !caps.tray) { toast('Hiding in the tray needs the desktop app.'); return false }
  settings().set({ mode })
  ui({ sheet: 'none', palette: false, editing: false })
  void platform.setMode(mode)
  return true
}

export function toggleDnd(value: 'on' | 'off' | 'toggle', until?: number) {
  const dnd = value === 'toggle' ? !settings().dnd : value === 'on'
  settings().set({ dnd, dndUntil: dnd ? until : undefined })
  toast(dnd ? 'Do not disturb is on' : 'Do not disturb is off')
}

/** Starts a focus block, or stops the one that is running. */
export function toggleFocus() {
  const d = useData.getState()
  const old = d.timer
  if (old) {
    d.stopTimer()
    toast('Timer stopped', 'info', { label: 'Undo', run: () => { if (!useData.getState().timer && (!old.endsAt || old.endsAt > Date.now())) useData.setState({ timer: old }) } })
    return
  }
  const m = settings().focus.work
  d.startTimer(m, 'work'); toast(`${m} minutes of focus`, 'good')
}

/** Ends whichever quiet is on. Quiet hours start again the next time they come round. */
export function endQuiet() {
  const s = settings()
  const now = Date.now()
  if (quietNow(s, new Date(now))?.by === 'dnd') s.set({ dnd: false, dndUntil: undefined })
  const left = quietNow(settings(), new Date(now))
  if (left?.until) s.set({ quietSkip: left.until })
  toast('Signals come through again')
}

/** Chromium hands the link over and stays on this page. Others may put an error page in its place, so there it goes to a new tab. */
function openApp(url: string) {
  if ('userAgentData' in navigator) location.href = url
  else window.open(url, '_blank', 'noopener')
}

/** Steps the app can do by itself. */
async function local(s: Step, how: { own?: true; rule?: true }): Promise<void> {
  switch (s.type) {
    case 'url': platform.openUrl(s.url); return
    case 'app': {
      const l = s.args ? null : appLink(s.target)
      if (!l) throw new Error('This step needs the desktop app.')
      openApp(l.url)
      // A browser never says whether there was an app for it.
      toast(`Asked your browser to open ${l.app}. If nothing happens, it is not installed here.`)
      return
    }
    case 'sound': playSound(s.sound, settings().sound.volume); return
    case 'theme': settings().set({ theme: s.theme, background: null }); return
    case 'mode': if (!setMode(s.mode)) throw new Error('This step needs the desktop app.'); return
    case 'timer': useData.getState().startTimer(s.minutes, 'work', s.label); toast(`${s.minutes} minute timer started`); return
    case 'notify': notify({ title: s.title, body: s.body, source: 'Deck', ...how }); return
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
    case 'request': { const r = await platform.request(s); if (!r.ok) throw new Error(r.error); return }
    default: throw new Error('This step needs the desktop app.')
  }
}

/**
 * Runs an action the person saved. Callers pass an id, never an action, so there is no path
 * from a notification, a webhook or a phone to a new command.
 */
export async function runAction(id: string, from: 'deck' | 'hotkey' | 'palette' | 'phone' | 'signal' | 'rule' = 'deck', /** For a rule: it goes by the clock, so it is like a reminder the person set. */ byClock = false): Promise<boolean> {
  const a = findAction(useDeck.getState(), id)
  if (!a) { toast('That button no longer exists.', 'bad'); return false }
  // A phone or a hotkey only reaches buttons that were given to it, even when its own list is out of date.
  if ((from === 'phone' && !a.phone) || (from === 'hotkey' && !a.hotkey)) return false
  if (!a.steps.length) { toast('This button has nothing to do yet. Edit it to add a step.'); return false }
  if (needsDesktop(a) && !caps.commands) { toast(`"${a.label}" needs the desktop app.`); return false }
  if (!isTrusted(a)) {
    if (from === 'phone' || from === 'rule') return false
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
    // Deleted, changed or erased while a question was open or a step was running: it no longer has a yes.
    if (!isTrusted(a)) return false
    try {
      if (caps.commands && isPrivileged(s)) {
        const r = await platform.deck.runStep(run, i)
        if (!r.ok) throw new Error(r.error)
        if (s.type === 'command' && s.showOutput) ui({ output: { title: a.label, text: r.data } })
      } else {
        if (stepNeedsDesktop(s) && !caps.commands) throw new Error('This step needs the desktop app.')
        await local(s, from === 'rule' ? { rule: true, ...(byClock && { own: true }) } : from === 'phone' ? {} : { own: true })
      }
    } catch (e) {
      toast(`${a.label}, step ${i + 1}: ${(e as Error).message}`, 'bad')
      return false
    }
  }
  return true
}

/**
 * Saves an action the person just wrote or reviewed. On desktop, system steps also need a yes outside the page.
 * A browser cannot run desktop buttons, so it does not record a yes for them either.
 */
export async function approveAction(a: Action): Promise<boolean> {
  if (needsDesktop(a) && !caps.commands) { useDeck.getState().untrust(a.id); return true }
  if (!(await allowed(a))) return false
  useDeck.getState().trust(a)
  return true
}
const allowed = async (a: Action) => !(caps.commands && needsApproval(a)) || platform.deck.approve(a)

/** Saves a button from the editor. Keys typed into headers go to the key store first, so the deck never holds them. */
export async function saveAction(board: string, slot: string | null, draft: Action): Promise<boolean> {
  const { action, secrets } = splitSecrets(draft, uid)
  for (const [k, v] of Object.entries(secrets)) {
    const r = await platform.secrets.set(k as `deck.${string}`, v, true)
    if (!r.ok) { toast(r.error, 'bad'); return false }
  }
  const forget = () => { for (const k of Object.keys(secrets)) void platform.secrets.clear(k); return false }
  if (!(await allowed(action))) return forget()
  try {
    // The button and its yes land together. If they cannot, the values stored for it go again.
    await transact([useDeck], (s) => {
      const { [action.id]: _, ...trusted } = s.trusted
      if (!needsDesktop(action) || caps.commands) trusted[action.id] = fingerprint(action)
      return [[{ boards: withSlot(s, board, { kind: 'action', id: slot ?? action.id, action }), trusted }], null]
    })
  } catch { toast('That button could not be saved. Nothing was changed.', 'bad'); return forget() }
  return true
}
