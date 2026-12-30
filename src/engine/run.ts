import { copyTextToClipboard } from '../platform/copy'
import { asksPhone, describeStep, findAction, fingerprint, halfOf, isPrivileged, mustConfirm, needsApproval, needsDesktop, slideMinutes, stepNeedsDesktop, stepsOf } from '../core/actions'
import { appLink } from '../core/applinks'
import { pressedBy, thenText, whenText } from '../core/rules'
import { splitSecrets } from '../core/secrets'
import { playSound } from '../core/sound'
import type { Action, Rule, Step } from '../core/types'
import { caps, platform } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck, withSlot } from '../store/deck'
import { useKeys, useSystem } from '../store/keys'
import { useLayout } from '../store/layout'
import { notify } from '../store/notifs'
import { quietNow } from '../core/notify'
import { readSaved, transact, uid } from '../store/persist'
import { useRules } from '../store/rules'
import { settings } from '../store/settings'
import { confirmBox, toast, ui } from '../store/ui'
import { findTheme } from '../theme/themes'
import { keyNow, setVolume } from './keys'
import { command } from './player'
import { quietly, recordRun } from './recorder'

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

type From = 'deck' | 'hotkey' | 'palette' | 'phone' | 'signal' | 'rule'
/** Whether a paired device may run this button without anybody being asked. */
export const freeForPhone = (a: Action | null) => !!a?.phone && isTrusted(a) && !asksPhone(a)
/**
 * Why a rule may not be switched on from there, if so. A rule presses buttons later on, when nobody knows any more who
 * switched it on, so a device only gets to switch on what it could press by itself, and another rule nothing that runs.
 */
function kept(r: Rule, from: From, away: boolean): string | null {
  const all = pressedBy(r).map((id) => findAction(useDeck.getState(), id))
  if (away && !all.every(freeForPhone)) return `"${r.name || 'This rule'}" presses a button that a paired device may not run by itself. Switch it on here.`
  if (from === 'rule' && all.some((a) => a && needsApproval(a))) return `"${r.name || 'This rule'}" presses a button that runs something on your computer. Only you can switch it on.`
  return null
}

/** What a rule is called now, or nothing when there is no such rule. */
export const ruleName = (id: string) => { const r = useRules.getState().rules.find((x) => x.id === id); return r && (r.name || 'A rule') }
/** A step in words, with the name a rule has right now. The one in the step is only what it was called once. */
export const sayStep = (s: Step) => describeStep(s.type === 'rule' ? { ...s, name: ruleName(s.rule) ?? 'one that is not here' } : s)
/** What the rules in these steps are called and do right now, as it is saved. The question of the desktop app shows this. One that is gone is not in it. */
async function rulesIn(steps: Step[]): Promise<Record<string, string> | undefined> {
  const ids = steps.flatMap((s) => (s.type === 'rule' ? [s.rule] : []))
  if (!ids.length) return undefined
  const { rules } = await readSaved([useRules.entry.name]).then((d) => ({ ...useRules.getInitialState(), ...useRules.entry.read(d.rules ?? undefined) }), () => useRules.getState()) as { rules: Rule[] }
  const s = settings()
  const names = {
    profile: (id: string) => useLayout.getState().profiles.find((p) => p.id === id)?.name, button: (id: string) => { const a = findAction(useDeck.getState(), id); return a ? `"${a.label}"` : undefined },
    theme: (id: string) => { const t = findTheme(id, s.customThemes); return t.id === id ? t.name : undefined },
  }
  return Object.fromEntries(rules.filter((r) => ids.includes(r.id)).map((r) => [r.id, `"${r.name || 'A rule'}". ${whenText(r.when, s.clock24)}, ${r.then.map((e) => thenText(e, names)).join(', then ')}.`]))
}
/** The button with every rule in it called by its real name, or null when one of them is not here. What is read is what will run. */
function named(a: Action): Action | null {
  let gone = false
  const real = (s: Step): Step => { if (s.type !== 'rule') return s; const name = ruleName(s.rule); if (!name) gone = true; return name === s.name ? s : { ...s, name } }
  const b = { ...a, steps: a.steps.map(real), ...(a.off && { off: a.off.map(real) }) }
  if (gone) toast(`"${a.label}" switches a rule that is not here. Edit it and pick another one.`, 'bad')
  return gone ? null : b
}

/** Steps the app can do by itself. */
async function local(s: Step, how: { own?: true; rule?: true; reason?: string }, from: From, away: boolean): Promise<void> {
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
    case 'stop': useData.getState().stopTimer(); return
    case 'media': { const trouble = await command(s.cmd); if (trouble) throw new Error(trouble); return }
    case 'volume': await setVolume({ value: s.to / 100 }); return
    case 'mute': await setVolume({ muted: s.value === 'toggle' ? !(await setVolume()).muted : s.value === 'on' }); return
    case 'rule': {
      const { rules, turn } = useRules.getState()
      const r = rules.find((x) => x.id === s.rule)
      if (!r) throw new Error('That rule is gone.')
      const on = s.value === 'toggle' ? !r.on : s.value === 'on'
      const no = on && !r.on && kept(r, from, away)
      if (no) throw new Error(no)
      turn(r.id, on, away)
      toast(`${r.name || 'The rule'} is ${on ? 'on' : 'off'}`)
      return
    }
    case 'copy': try { await copyTextToClipboard(s.text) } catch { throw new Error('This browser did not let Pharos copy that.') } return
    case 'request': { const r = await platform.request(s); if (!r.ok) throw new Error(r.error); return }
    default: throw new Error('This step needs the desktop app.')
  }
}

interface How {
  ruleName?: string
  /** For a rule: it goes by the clock, so it is like a reminder the person set. */
  byClock?: boolean
  /** A paired device is behind it: it pressed the button, or switched on the rule that does. */
  away?: boolean
  /** That device. */
  by?: string
  /** The number the desktop side gave to a press that was not made here. */
  press?: number
}
interface Mark { by?: string; over?: true }
/** What is going on right now, and which paired device started it. */
const going = new Set<Mark>()
/** These devices have no access any more, so nothing of theirs goes on. The desktop side refuses its own steps by itself. */
export const endRuns = (devices: string[]) => { for (const t of going) if (t.by !== undefined && devices.includes(t.by)) t.over = true }

/**
 * Runs an action the person saved. Callers pass an id, never an action, so there is no path
 * from a notification, a webhook or a phone to a new command.
 */
export async function runAction(id: string, from: From = 'deck', how: How = {}): Promise<boolean> {
  const a = findAction(useDeck.getState(), id)
  if (!a) { toast('That button no longer exists.', 'bad'); return false }
  // A phone or a hotkey only reaches buttons that were given to it, even when its own list is out of date.
  if ((from === 'phone' && !a.phone) || (from === 'hotkey' && !a.hotkey)) return false
  if (a.slide && isTrusted(a)) { toast(needsDesktop(a) && !caps.commands ? `"${a.label}" needs the desktop app.` : 'This is a slider. Move it on the deck.'); return false }
  // A switch that is on does its other half, when it has one.
  const was = a.shows && keyNow(a)
  const half = a.off && was?.on ? 'off' : undefined
  const steps = halfOf(a, half)
  if (!steps.length && !a.slide) { toast('This button has nothing to do yet. Edit it to add a step.'); return false }
  if (needsDesktop(a) && !caps.commands) { toast(`"${a.label}" needs the desktop app.`); return false }
  if (!isTrusted(a)) {
    if (from === 'phone' || from === 'rule') return false
    ui({ sheet: 'review' })
    return false
  }
  const mark: Mark = { by: how.by }
  going.add(mark)
  try { if (!(await go(a, steps, half, from, how, mark))) return false } finally { going.delete(mark) }
  if (a.shows?.of === 'last') useKeys.getState().press(a.id, !was?.on)
  return true
}
async function go(a: Action, steps: Step[], half: 'off' | undefined, from: From, { byClock, ruleName, away = from === 'phone', press }: How, mark: Mark): Promise<boolean> {
  const native = caps.commands && steps.some(isPrivileged)
  if ((from === 'phone' ? asksPhone(a) : mustConfirm(a)) && !native) {
    // The question has to be in sight, also when the press came from a phone.
    if (from === 'phone' || from === 'hotkey') platform.win('show')
    const ok = await confirmBox({ title: `Run "${a.label}"?`, body: 'This one asks first every time.', code: steps.map(sayStep).join('\n'), yes: 'Run it', danger: true })
    if (!ok) return false
  }
  let run = ''
  const rules = native ? await rulesIn(steps) : undefined
  if (native) {
    // The desktop side keeps its own copy of approved steps and asks about destructive ones itself.
    const r = await platform.deck.begin(a.id, half, from === 'phone' || from === 'hotkey' ? { kind: from, press: press ?? 0 } : undefined, rules)
    if (!r.ok) { if (r.error) toast(r.error, 'bad'); return false }
    run = r.data
  }
  // A paired device or a rule may press something while the person records. That is not theirs, so it is kept out step by step.
  const mine = from !== 'phone' && from !== 'rule'
  const done = mine ? recordRun(steps) : () => {}
  try {
    for (const [i, s] of steps.entries()) {
      // Deleted, changed or erased while a question was open or a step was running: it no longer has a yes.
      if (!isTrusted(a) || mark.over) return false
      const loud = mine || s.type === 'wait' ? () => {} : quietly()
      try {
        if (caps.commands && isPrivileged(s)) {
          const r = await platform.deck.runStep(run, i)
          if (!r.ok) throw new Error(r.error)
          if (s.type === 'command' && s.showOutput) ui({ output: { title: a.label, text: r.data } })
        } else {
          if (stepNeedsDesktop(s) && !caps.commands) throw new Error('This step needs the desktop app.')
          // The question named the rule and what it does. If that is something else by now, nobody said yes to it.
          if (s.type === 'rule' && rules && (await rulesIn([s]))![s.rule] !== rules[s.rule]) throw new Error('That rule was changed just now. Press again.')
          const reason = ruleName ? `Rule “${ruleName}” ran “${a.label}”.` : `Button “${a.label}”.`
          await local(s, { reason, ...(from === 'rule' ? { rule: true, ...(byClock && { own: true }) } : from === 'phone' ? {} : { own: true }) }, from, away)
        }
      } catch (e) {
        toast(`${a.label}, step ${i + 1}: ${(e as Error).message}`, 'bad')
        return false
      } finally { loud() }
    }
  } finally { done() }
  return true
}

let timer: ReturnType<typeof setTimeout> | undefined
/** Moves a slider. A timer waits a moment, because with the arrow keys it goes step by step. */
export function slideAction(id: string, value: number, from: 'deck' | 'phone' = 'deck'): boolean {
  const a = findAction(useDeck.getState(), id)
  if (!a?.slide || !(value >= 0 && value <= 1) || (from === 'phone' && !a.phone) || !isTrusted(a)) return false
  const s = settings()
  switch (a.slide) {
    case 'volume':
      if (!caps.system) return false
      void setVolume({ value }).catch((e: Error) => toast(e.message, 'bad'))
      return true
    case 'sounds': s.set({ sound: { on: value > 0, volume: value || s.sound.volume } }); return true
    case 'dim': s.set({ backgroundDim: Math.round(value * 100) / 100 }); return true
    case 'timer':
      useSystem.setState({ sliding: value })
      clearTimeout(timer)
      timer = setTimeout(() => {
        useSystem.setState({ sliding: null })
        const d = useData.getState()
        const m = slideMinutes(value)
        const loud = from === 'phone' ? quietly() : () => {}
        if (m) d.startTimer(m, 'work', a.label); else d.stopTimer()
        loud()
      }, 500)
      return true
  }
}

/**
 * Saves an action the person just wrote or reviewed. On desktop, system steps also need a yes outside the page.
 * A browser cannot run desktop buttons, so it does not record a yes for them either.
 */
export async function approveAction(given: Action): Promise<boolean> {
  const a = named(given)
  if (!a) return false
  if (fingerprint(a) !== fingerprint(given)) useDeck.setState((s) => ({ boards: Object.fromEntries(Object.entries(s.boards).map(([k, b]) => [k, { ...b, slots: b.slots.map((x) => (x.kind === 'action' && x.action.id === a.id ? { ...x, action: a } : x)) }])) }))
  if (needsDesktop(a) && !caps.commands) { useDeck.getState().untrust(a.id); return true }
  if (!(await allowed(a))) return false
  useDeck.getState().trust(a)
  return true
}
const allowed = async (a: Action) => !(caps.commands && needsApproval(a)) || platform.deck.approve(a, await rulesIn(stepsOf(a)))

/** Saves a button from the editor. Keys typed into headers go to the key store first, so the deck never holds them. */
export async function saveAction(board: string, slot: string | null, given: Action): Promise<boolean> {
  const draft = named(given)
  if (!draft) return false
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
