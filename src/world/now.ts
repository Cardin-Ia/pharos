import { create } from 'zustand'
import { whileSeen } from '../buddies/awake'
import { quietNow } from '../core/notify'
import { alsoDated, alsoOn } from '../engine/everyday'
import { caps } from '../platform'
import { isDemo } from '../platform/storage'
import { withCloud } from '../core/tokens/cloud'
import { useBulk, useData } from '../store/data'
import { useLive } from '../store/live'
import { useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { echoes, raysOf, tideOf, type Ahead, type Echo, type Ray } from './day'
import { focusing } from './focus'
import { lightOf, type Light } from './light'
import { skyOf, type Sky } from './sky'

/** What the scenes react to right now. Each part is empty when it is switched off or when there is nothing true to show. */
export interface World {
  light: Light | null
  sky: Sky | null
  focus: boolean
  echoes: Echo[]
  rays: Ray[]
  tide: { today: number; times: number } | null
}
const EMPTY: World = { light: null, sky: null, focus: false, echoes: [], rays: [], tide: null }
export const useWorld = create<World>(() => EMPTY)

function ahead(): Ahead[] {
  const { deadlines, tasks, reminders } = useData.getState()
  const mine = useLive.getState().calendar.data?.events ?? []
  return [
    ...[...mine, ...alsoOn(mine)].filter((e) => !e.allDay).map((e) => ({ id: e.uid, at: e.start, due: false })),
    ...[...deadlines.filter((d) => !d.doneAt), ...alsoDated()].map((d) => ({ id: d.id, at: d.at, due: true })),
    ...tasks.filter((t) => !t.done && t.due && !t.dueDay).map((t) => ({ id: t.id, at: t.due!, due: true })),
    ...reminders.filter((r) => !r.firedAt && !r.before).map((r) => ({ id: r.id, at: r.at, due: false })),
  ]
}

export function look(now = Date.now()): World {
  const s = settings()
  const d = useData.getState()
  const live = useLive.getState()
  const day = s.world.day
  return {
    light: s.world.lamp ? lightOf({ ...d, list: useNotifs.getState().list, quiet: !!quietNow(s, new Date(now)) }, now) : null,
    sky: s.world.weather && s.place ? skyOf(live.weather.data, live.weather.okAt, now) : null,
    focus: s.world.focus && focusing(d.timer, now),
    echoes: day ? echoes(ahead(), now) : [],
    rays: day ? raysOf(d, now) : [],
    tide: day ? tideOf(withCloud(caps.logs || isDemo ? live.tokens.data?.buckets : useBulk.getState().imported?.buckets, isDemo ? undefined : useBulk.getState().cloud) ?? undefined, now) : null,
  }
}

/** Keeps it up to date for as long as somebody can see it. Parts that stay the same keep their identity, so nothing is drawn for them. */
export function watchWorld(): () => void {
  let soon = 0
  const put = () => {
    clearTimeout(soon); soon = 0
    const was = useWorld.getState(), is = look()
    const fresh = Object.fromEntries(Object.entries(is).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(was[k as keyof World])))
    if (Object.keys(fresh).length) useWorld.setState(fresh)
  }
  // Several things often change at once. A change while nobody looks is picked up on the way back.
  const later = () => { if (!document.hidden) soon ||= window.setTimeout(put, 60) }
  const offs = [
    useNotifs.subscribe(later), useSettings.subscribe(later), useBulk.subscribe(later),
    useData.subscribe(later),
    useLive.subscribe((a, b) => { if (a.weather !== b.weather || a.calendar !== b.calendar || a.tokens !== b.tokens) later() }),
    whileSeen(20_000, put),
  ]
  return () => { clearTimeout(soon); offs.forEach((off) => off()) }
}
