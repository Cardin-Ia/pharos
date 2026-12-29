import { findAction } from '../core/actions'
import { closeTo, fill, fits, mayRun, onTime, type Happening } from '../core/rules'
import type { Rule } from '../core/types'
import { caps } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { useLayout } from '../store/layout'
import { useLive } from '../store/live'
import { notify, onArrival } from '../store/notifs'
import { useRules } from '../store/rules'
import { settings } from '../store/settings'
import { speak, toast } from '../store/ui'
import { findTheme } from '../theme/themes'
import { dueWords } from './index'
import { refresh } from './feeds'
import { runAction, setMode, toggleDnd } from './run'

/** A rule may act this often in a minute. More than that is two things setting each other off. */
const MOST = 6
const lately = new Map<string, number[]>()
export function mayAct(id: string, now: number): boolean {
  const past = (lately.get(id) ?? []).filter((t) => now - t < 60e3)
  if (past.length >= MOST) return false
  lately.set(id, [...past, now])
  return true
}

/** Does what a rule says. `said` is what set it off, only ever used as text. */
export async function carryOut(r: Rule, said: Record<string, string>, now = Date.now(), key?: string): Promise<void> {
  if (!mayAct(r.id, now)) return
  useRules.setState((s) => ({ ran: { ...Object.fromEntries(Object.entries(s.ran).filter(([, t]) => now - t < 120 * 86400e3)), [r.id]: now, ...(key && { [key]: now }) } }))
  // Only a rule by the clock is like a reminder the person set. The others wait during quiet hours like any signal.
  const own = r.when.type === 'time'
  for (const e of r.then) {
    switch (e.type) {
      case 'notify': notify({ title: fill(e.title, said) || r.name, body: e.body && fill(e.body, said), source: 'Rules', kind: 'info', priority: e.priority, own, rule: true, button: e.button }); break
      case 'say': speak(fill(e.text, said)); break
      case 'theme': if (findTheme(e.theme, settings().customThemes).id === e.theme) settings().set({ theme: e.theme, background: null }); break
      case 'profile': { const l = useLayout.getState(); const p = l.profiles.find((x) => x.id === e.profile); if (p && l.active !== p.id) { l.setProfile(p.id); toast(`${r.name}: ${p.name} layout`) } break }
      case 'mode': if (e.mode !== 'tray' || caps.tray) setMode(e.mode); break
      case 'dnd': if (settings().dnd !== (e.value === 'on')) toggleDnd(e.value); break
      case 'button': {
        const a = findAction(useDeck.getState(), e.id)
        if (!a) { notify({ title: `The rule "${r.name}" has lost its button`, body: 'It was deleted from the deck. Pick another one in Rules.', source: 'Rules', kind: 'warning', rule: true, dedupeKey: `rule-lost:${r.id}:${e.id}` }); break }
        // What came from outside never starts anything by itself. It is offered, and a press does it.
        if (mayRun(r.when, a) && isTrusted(a)) await runAction(a.id, 'rule')
        else notify({ title: `${r.name}: ready to press "${a.label}"`, body: said.title, source: 'Rules', kind: 'info', priority: 'high', rule: true, button: a.id })
      }
    }
  }
}

function happened(h: Happening, said: Record<string, string>) {
  for (const r of useRules.getState().rules) if (r.on && fits(r.when, h)) void carryOut(r, said).catch((e) => console.error(e))
}

let looked = 0
/** Rules that go by the clock or by a due date. Called once a second. */
export function checkRules(now: number) {
  const { rules, ran } = useRules.getState()
  if (!rules.length) return
  for (const r of rules) {
    if (!r.on) continue
    if (r.when.type === 'time' && onTime(r.when, now, Math.max(ran[r.id] ?? 0, ran[`${r.id}:set`] ?? 0))) void carryOut(r, {}, now)
    if (r.when.type === 'deadline') for (const x of closeTo(r as Parameters<typeof closeTo>[0], useData.getState(), now)) if (!ran[x.key]) void carryOut(r, { title: x.title, left: dueWords(x.at, now) }, now, x.key)
  }
  // Nobody else may be asking what is playing, so a rule that waits for a song does.
  if (caps.nowPlaying && now - looked > 5000 && rules.some((r) => r.on && r.when.type === 'song')) { looked = now; void refresh('media') }
}

/** Listens for the things rules can wait for. Runs in the one window that leads. */
export function watchRules() {
  onArrival((n) => { if (!n.rule) happened({ type: 'signal', n }, { title: n.title, source: n.source }) })
  let song = ''
  useLive.subscribe((s) => {
    const m = s.media.data
    const id = m?.playing ? `${m.title}\n${m.artist}` : ''
    if (!id || id === song) return
    song = id
    happened({ type: 'song', title: m!.title, artist: m!.artist ?? '' }, { title: m!.title, artist: m!.artist ?? '' })
  })
  useData.subscribe((s, was) => {
    if (s.timer?.kind === 'work' && s.timer.id !== was.timer?.id && s.timer.endsAt) happened({ type: 'focus', what: 'start' }, { title: s.timer.label ?? 'Focus' })
    if (s.focusLog.length > was.focusLog.length && Date.now() - (s.focusLog.at(-1)?.at ?? 0) < 5 * 60e3) happened({ type: 'focus', what: 'end' }, { title: s.focusLog.at(-1)!.label ?? 'Focus' })
    if (s.tasks !== was.tasks) for (const t of s.tasks) if (t.done && t.doneAt && Date.now() - t.doneAt < 5000 && was.tasks.some((o) => o.id === t.id && !o.done)) happened({ type: 'task', title: t.title }, { title: t.title })
  })
  happened({ type: 'open' }, {})
}
