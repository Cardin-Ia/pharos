import { recordActivity } from '../store/activity'
import { findAction } from '../core/actions'
import { closeTo, fill, fits, forFrontApp, mayRun, onTime, type Happening } from '../core/rules'
import { BUDDIES } from '../buddies/list'
import { quietNow } from '../core/notify'
import type { Action, Rule } from '../core/types'
import { caps, platform } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { useLayout } from '../store/layout'
import { notify, onArrival } from '../store/notifs'
import { transact } from '../store/persist'
import { useRules } from '../store/rules'
import { settings } from '../store/settings'
import { speak, toast } from '../store/ui'
import { findTheme } from '../theme/themes'
import { dueWords } from './index'
import { heard, listen, nowOn, onMusic } from './player'
import { quietly } from './recorder'
import { freeForPhone, runAction, setMode, toggleDnd } from './run'

/** A rule may act this often in a minute. More than that is two things setting each other off. */
const MOST = 6
const lately = new Map<string, number[]>()
export function mayAct(id: string, now: number): boolean {
  const past = (lately.get(id) ?? []).filter((t) => now - t < 60e3)
  if (past.length >= MOST) return false
  lately.set(id, [...past, now])
  return true
}

/** Something a rule should do that is no longer there. Said once, so it does not fail without a word. */
const lost = (r: Rule, what: string, id: string) => notify({ title: `The rule "${r.name}" has lost its ${what}`, body: `It was deleted. Pick another one in Rules.`, source: 'Rules', kind: 'warning', rule: true, reason: `Rule “${r.name}”.`, dedupeKey: `rule-lost:${r.id}:${what}:${id}` })

/** A device switched this rule on while it was allowed to press the button, and by now it is not. Said once for each button, until the rule is switched on again. */
const held = (r: Rule, a: Action) => notify({ title: `The rule "${r.name}" did not press "${a.label}"`, body: 'The rule was switched on from a paired device, and that may not run this button by itself any more. Switch the rule off and on here to let it.', source: 'Rules', kind: 'warning', rule: true, reason: `Rule “${r.name}”.`, dedupeKey: `rule-held:${r.id}:${a.id}:${useRules.getState().ran[`${r.id}:set`] ?? 0}` })

const marked = (ran: Record<string, number>, id: string, now: number, key?: string) => ({ ...Object.fromEntries(Object.entries(ran).filter(([, t]) => now - t < 120 * 86400e3)), [id]: now, ...(key && { [key]: now }) })
const isTime = (r: Rule, ran: Record<string, number>, now: number) => r.when.type === 'time' && onTime(r.when, now, Math.max(ran[r.id] ?? 0, ran[`${r.id}:set`] ?? 0))
const asking = new Set<string>()
/** For what comes by the clock. While one tab hands over to another both may see that it is time, so the first one to write it down does it. */
async function onceOnly(r: Rule, said: Record<string, string>, now: number, key?: string) {
  const what = key ?? r.id
  if (asking.has(what) || !mayAct(r.id, now)) return
  asking.add(what)
  try {
    const first = await transact([useRules], (s) => {
      const free = s.rules.some((x) => x.id === r.id && x.on) && (key ? !s.ran[key] : isTime(r, s.ran, now))
      return [[free ? { ran: marked(s.ran, r.id, now, key) } : null], free]
    })
    if (first) await act(r, said, r.when.type === 'time', now)
  } finally { asking.delete(what) }
}

/** Does what a rule says. `said` is what set it off, only ever used as text. */
export async function carryOut(r: Rule, said: Record<string, string>, now = Date.now(), key?: string): Promise<void> {
  if (!mayAct(r.id, now)) return
  useRules.setState((s) => ({ ran: marked(s.ran, r.id, now, key) }))
  // Only a rule by the clock is like a reminder the person set. The others wait during quiet hours like any signal.
  await act(r, said, r.when.type === 'time', now)
}
/** The person wants to see what it does. That is no reason to hold back, and it does not count as having run. */
export const tryOut = (r: Rule, said: Record<string, string>) => act(r, said, true, Date.now(), true)

async function act(r: Rule, said: Record<string, string>, own: boolean, now: number, trying = false) {
  const results: string[] = []
  try {
    await effects(r, said, own, now, trying, results)
  } catch (e) {
    results.push('Failed')
    throw e
  } finally {
    if (!trying) recordActivity(`Rule · ${r.name}`, results.join(' · ') || 'Completed')
  }
}

async function effects(r: Rule, said: Record<string, string>, own: boolean, now: number, trying: boolean, results: string[]) {
  // Somebody who is trying a rule out is looking, and wants to be told each time.
  const gone = (what: string, id: string) => { results.push(`Missing ${what}`); lost(r, what, trying ? `${id}:${now}` : id) }
  for (const e of r.then) {
    if (forFrontApp(e) && !(r.when.type === 'app' && r.when.what === 'front')) continue
    // Nobody pressed this, so it is not part of what somebody is recording.
    const loud = e.type === 'button' || e.type === 'widget' ? () => {} : quietly()
    switch (e.type) {
      case 'notify': notify({ title: fill(e.title, said) || r.name, body: e.body && fill(e.body, said), source: 'Rules', kind: 'info', priority: e.priority, own, rule: true, reason: `Rule “${r.name}”.`, button: e.button }); break
      case 'say': if (own || !quietNow(settings(), new Date(now))) speak(fill(e.text, said)); else results.push('Speech skipped during quiet time'); break
      case 'theme': if (findTheme(e.theme, settings().customThemes).id === e.theme) settings().set({ theme: e.theme, background: null }); else gone('look', e.theme); break
      case 'hideCrew': break // Follows the front app in App, including when the rule is turned off.
      case 'buddy': {
        if (!BUDDIES.some(b => b.id === e.id)) { gone('buddy', e.id); break }
        const { buddy, set } = settings()
        if (!buddy.on || buddy.id !== e.id) set({ buddy: { ...buddy, on: true, id: e.id } })
        break
      }
      case 'widget': {
        if (!platform.pop) { results.push('Desktop required'); break }
        const { openRuleWidget } = await import('../popout/pops')
        if (!await openRuleWidget(e.id)) gone('widget', e.id)
        break
      }
      case 'profile': { const l = useLayout.getState(); const p = l.profiles.find((x) => x.id === e.profile); if (!p) gone('layout', e.profile); else if (l.active !== p.id) { l.setProfile(p.id); toast(`${r.name}: ${p.name} layout`) } break }
      case 'mode': if (e.mode !== 'tray' || caps.tray) setMode(e.mode); else results.push('Tray unavailable'); break
      case 'dnd': if (settings().dnd !== (e.value === 'on')) toggleDnd(e.value); break
      case 'button': {
        const a = findAction(useDeck.getState(), e.id)
        if (!a) { gone('button', e.id); break }
        // What came from outside never starts anything by itself. It is offered, and a press does it.
        const runs = mayRun(r.when, a) && isTrusted(a)
        // Somebody who tries it out here is not the device that switched it on.
        const away = !!r.away && !trying
        if (runs && away && !freeForPhone(a)) { results.push('Button blocked'); held(r, a) }
        else if (runs) {
          const ok = await runAction(a.id, 'rule', { byClock: own, away, ruleName: r.name })
          recordActivity(`Button · ${a.label}`, ok ? 'Completed' : 'Did not finish')
          if (!ok) results.push('Button did not finish')
        } else {
          results.push('Waiting for approval')
          notify({ title: isTrusted(a) ? `${r.name}: ready to press "${a.label}"` : `${r.name}: look at "${a.label}" before it can run`, body: said.title, source: 'Rules', kind: 'info', priority: 'high', rule: true, reason: `Rule “${r.name}”.`, button: a.id })
        }
      }
    }
    loud()
  }
}

function happened(h: Happening, said: Record<string, string>) {
  for (const r of useRules.getState().rules) if (r.on && fits(r.when, h)) void carryOut(r, said).catch(oops)
}

/** How long after the page was opened taking the lead still counts as opening it. */
const OPENING = 30e3
let looked = 0
const oops = (e: unknown) => console.error(e)
/** Rules that go by the clock or by a due date. Called once a second. */
export function checkRules(now: number) {
  const { rules, ran } = useRules.getState()
  if (!rules.length) return
  for (const r of rules) {
    if (!r.on) continue
    if (isTime(r, ran, now)) void onceOnly(r, {}, now).catch(oops)
    if (r.when.type === 'deadline') for (const x of closeTo(r as Parameters<typeof closeTo>[0], useData.getState(), now)) if (!ran[x.key]) void onceOnly(r, { title: x.title, left: dueWords(x.at, now) }, now, x.key).catch(oops)
  }
  // Nobody else may be asking what is playing, so a rule that waits for a song does.
  if (now - looked > 5000 && rules.some((r) => r.on && r.when.type === 'song')) { looked = now; void listen() }
}

/** Listens for the things rules can wait for. Runs in the one window that leads. */
export function watchRules() {
  // One that was put off has set its rules off already, when it first came in.
  onArrival((n) => { if (!n.rule && !n.woken) happened({ type: 'signal', n }, { title: n.title, source: n.source }) })
  // What is already playing when Pharos opens did not just start.
  let song: string | null = null
  onMusic(() => {
    if (!heard().some((h) => h.okAt)) return
    const m = nowOn()
    const id = m?.playing ? `${m.title}\n${m.artist}` : ''
    const first = song === null
    if (first) song = id
    if (first || !id || id === song) return
    song = id
    happened({ type: 'song', title: m!.title, artist: m!.artist ?? '' }, { title: m!.title, artist: m!.artist ?? '' })
  })
  platform.on('front', (app) => { if (app) happened({ type: 'app', what: 'front', app }, { title: app }) })
  platform.on('ended', (app) => happened({ type: 'app', what: 'end', app }, { title: app }))
  let begun = useData.getState().timer?.id
  // A time ahead of the clock can only come from a file, and is not something that just happened.
  const justNow = (at: number, ago: number) => { const t = Date.now() - at; return t > -1000 && t < ago }
  useData.subscribe((s, was) => {
    if (s.timer?.kind === 'work' && s.timer.id !== was.timer?.id && s.timer.id !== begun && s.timer.endsAt) { begun = s.timer.id; happened({ type: 'focus', what: 'start' }, { title: s.timer.label ?? 'Focus' }) }
    // Not by how many there are, because a full list stays as long as it was.
    const last = s.focusLog.at(-1)
    if (last && last !== was.focusLog.at(-1) && last.at !== was.focusLog.at(-1)?.at && justNow(last.at, 5 * 60e3)) happened({ type: 'focus', what: 'end' }, { title: last.label ?? 'Focus' })
    if (s.tasks !== was.tasks) for (const t of s.tasks) if (t.done && t.doneAt && justNow(t.doneAt, 5000) && was.tasks.some((o) => o.id === t.id && !o.done)) happened({ type: 'task', title: t.title }, { title: t.title })
  })
  // A tab can take the lead long after it was opened, when another one closes. Loading the page again is not opening it either.
  const how = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type
  if (performance.now() < OPENING && how !== 'reload') happened({ type: 'open' }, {})
}
