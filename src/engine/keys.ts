import { useEffect, useMemo } from 'react'
import { allActions, SLIDES } from '../core/actions'
import { cleanRoam } from '../core/roam'
import type { Action, Deck } from '../core/types'
import type { KeyNow } from '../link/words'
import { caps, platform } from '../platform'
import type { Volume } from '../platform/types'
import { isDemo } from '../platform/storage'
import { useData } from '../store/data'
import { useDeck } from '../store/deck'
import { useKeys, useSystem } from '../store/keys'
import { useLayout } from '../store/layout'
import { broughtBy, useBrought } from '../store/links'
import { useLive } from '../store/live'
import { useRules } from '../store/rules'
import { settings, useSettings } from '../store/settings'
import { facts } from './links'
import { heard, listen, nowOn } from './player'

/** Reads the volume, or changes it first. What is known about it is kept for the keys that show it. */
let turn: Promise<unknown> = Promise.resolve()
let last: object | undefined
export function setVolume(cmd?: { value: number } | { muted: boolean }): Promise<Volume> {
  if (cmd) last = cmd
  const old = useSystem.getState().volume
  if (cmd && 'value' in cmd && old) useSystem.setState({ volume: { ...old, value: cmd.value } })
  const run = turn.then(async () => {
    // While a slider moves, only where it ended up counts.
    if (cmd && 'value' in cmd && last !== cmd) return useSystem.getState().volume ?? { value: cmd.value, muted: false }
    const r = await platform.volume(cmd)
    if (!r.ok) { useSystem.setState({ volume: null }); throw new Error(r.error || 'The volume could not be read.') }
    if (last === cmd || !cmd) useSystem.setState({ volume: r.data })
    return r.data
  })
  turn = run.catch(() => {})
  return run
}

/** How a switch or a slider is right now, or null when there is nothing to show. `off` says that nobody can tell. */
export function keyNow(a: Pick<Action, 'id' | 'shows' | 'slide'>): KeyNow | null {
  const { volume, sliding } = useSystem.getState()
  if (a.slide) {
    const s = settings()
    const t = useData.getState().timer
    const v = a.slide === 'volume' ? volume?.value : a.slide === 'sounds' ? (s.sound.on ? s.sound.volume : 0) : a.slide === 'dim' ? s.backgroundDim
      : sliding ?? (t ? Math.min(1, (t.endsAt ? Math.max(0, t.endsAt - Date.now()) : (t.left ?? 0)) / 7200e3) : 0)
    return v === undefined ? { off: true } : { value: Math.min(1, Math.max(0, v)), ...(a.slide === 'timer' && { mins: true as const }), text: SLIDES[a.slide].text(v) }
  }
  const x = a.shows
  if (!x) return null
  switch (x.of) {
    case 'last': return { on: !!useKeys.getState().last[a.id], soft: true }
    case 'dnd': return { on: settings().dnd }
    case 'timer': { const t = useData.getState().timer; return { on: !!t, ...(t?.endsAt && { until: t.endsAt }) } }
    case 'playing': return heard().some((h) => h.okAt) ? { on: !!nowOn()?.playing } : { off: true }
    case 'muted': return volume ? { on: volume.muted } : { off: true }
    case 'theme': return { on: settings().theme === x.id }
    case 'profile': { const l = useLayout.getState(); return { on: l.profiles.some((p) => p.id === l.active && (p.id === x.id || p.name.toLowerCase() === x.id.toLowerCase())) } }
    case 'rule': { const r = useRules.getState().rules.find((q) => q.id === x.id); return r ? { on: r.on } : { off: true } }
    case 'link': { const top = broughtBy(x.id).data === null ? undefined : facts().find((f) => f.id.startsWith(`${x.id}:`)); return top ? { text: top.text } : { off: true } }
  }
}

const NEEDS_VOLUME = (a: Action) => a.slide === 'volume' || a.shows?.of === 'muted'
/** Looks at what these keys show, for the two things nobody tells Pharos about. */
export function look(keys: Action[]) {
  if (caps.system && !isDemo && keys.some(NEEDS_VOLUME)) void setVolume().catch(() => {})
  if (keys.some((a) => a.shows?.of === 'playing')) void listen()
}
const eager = (a: Action) => NEEDS_VOLUME(a) || a.shows?.of === 'playing'

/** The state of one key, kept fresh while the key is on screen. */
export function useKeyNow(a: Action | null): KeyNow | null {
  const [s, k, sys, d, l, live, rules, brought] = [useSettings(), useKeys(), useSystem(), useData((x) => x.timer), useLayout((x) => x.active), useLive((x) => x.media), useRules((x) => x.rules), useBrought()]
  const needs = !!a && eager(a)
  useEffect(() => {
    if (!needs || !a) return
    look([a])
    const t = setInterval(() => { if (!document.hidden) look([a]) }, 4000)
    return () => clearInterval(t)
  }, [needs, a])
  // Every store above is read by keyNow, so any change in one of them is a reason to look again.
  return useMemo(() => (a ? keyNow(a) : null), [a, s, k, sys, d, l, live, rules, brought]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** The page that goes with the app in front, if there is one. */
export const frontPage = (d: Deck, app: string | null): string | null => {
  const is = app?.toLowerCase()
  return is ? (Object.values(d.boards).find((b) => b.apps?.some((n) => n.toLowerCase() === is))?.id ?? null) : null
}

/** Runs where the engine runs: listens for the app in front while a page wants to know, and keeps shared keys fresh for phones. */
export function watchSystem() {
  platform.on('phones', (n) => useSystem.setState({ phones: n }))
  platform.on('current', app => useSystem.setState({ current: app || null }))
  platform.on('front', (app) => useSystem.setState((s) => ({ front: app || null, apps: app ? [app, ...s.apps.filter((x) => x !== app)].slice(0, 8) : [] })))
  let watching = ''
  const need = () => {
    const on = caps.system && (useSystem.getState().choosing || Object.values(useDeck.getState().boards).some((b) => b.apps) || cleanRoam(settings().roam).aware || useRules.getState().rules.some((r) => r.on && r.when.type === 'app'))
    const ending = on && (cleanRoam(settings().roam).aware || useRules.getState().rules.some((r) => r.on && r.when.type === 'app' && r.when.what === 'end'))
    const now = `${on}${ending}`
    if (now === (watching || 'falsefalse')) return
    watching = now
    platform.watchFront(on, ending)
    if (!on) useSystem.setState({ front: null, current: null, apps: [] })
  }
  need()
  useDeck.subscribe(need)
  useSystem.subscribe(need)
  useRules.subscribe(need)
  useSettings.subscribe((s, was) => { if (s.roam !== was.roam) need() })
  setInterval(() => { if (useSystem.getState().phones) look(allActions(useDeck.getState()).filter((a) => a.phone)) }, 4000)
}
