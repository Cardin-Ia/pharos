import { quietNow } from '../core/notify'
import { playSound, setSea } from '../core/sound'
import { useData, type Timer } from '../store/data'
import { settings, useSettings, type Settings } from '../store/settings'
import { useUi } from '../store/ui'

/** Which groups of sounds there are. The sea is one of its own and off until somebody wants it. */
export const GROUPS = { signals: 'Signals', done: 'Things done', focus: 'Focus', deck: 'Deck buttons', panels: 'Opening and closing' } as const
export type Group = keyof typeof GROUPS

export interface Scene { cheer: number; timer: Timer | null; open: boolean }
/** What there is to hear about a change. The end of a timer comes with a signal, and that has a sound already. */
export function cueFor(was: Scene, now: Scene): [Group, string] | null {
  if (now.timer?.kind === 'work' && now.timer.endsAt && now.timer.id !== was.timer?.id) return ['focus', 'wave']
  if (now.cheer > was.cheer) return ['done', 'tick']
  if (now.open !== was.open) return ['panels', now.open ? 'open' : 'close']
  return null
}
export const mayPlay = (s: Settings, g: Group, at = new Date()) => s.sound.on && s.sounds[g] && !quietNow(s, at)
export const seaWanted = (s: Settings, t: Timer | null, hidden: boolean) => s.sound.on && s.sound.volume > 0 && s.sounds.sea && !hidden && t?.kind === 'work' && !!t.endsAt

export function startCues() {
  const look = (): Scene => { const u = useUi.getState(); return { cheer: u.cheer, timer: useData.getState().timer, open: u.sheet !== 'none' || u.palette } }
  let was = look()
  const play = (g: Group, id: string) => { const s = settings(); if (document.hasFocus() && mayPlay(s, g)) playSound(id, s.sound.volume) }
  // The bar closes and the next thing opens in one go, so it waits until things have settled and plays one sound for all of it.
  let soon = false, bell = 0
  const heard = () => { if (soon) return; soon = true; queueMicrotask(() => { soon = false; 
    const now = look(), c = cueFor(was, now)
    // A block that came to its end is announced by its signal, so the cheer that goes with it is left out.
    if (was.timer?.endsAt && !now.timer && was.timer.endsAt <= Date.now()) bell = Date.now() + 1500
    was = now
    if (c && !(c[0] === 'done' && Date.now() < bell)) play(...c)
   }) }
  const tide = () => setSea(seaWanted(settings(), useData.getState().timer, document.hidden), settings().sound.volume)
  useUi.subscribe(heard)
  useData.subscribe(() => { heard(); tide() })
  useSettings.subscribe(tide)
  document.addEventListener('visibilitychange', tide)
  // A browser is silent until the page has been touched once.
  addEventListener('pointerdown', tide, { once: true })
  document.addEventListener('click', (e) => { if ((e.target as Element | null)?.closest?.('button.key')) play('deck', 'key') }, true)
  tide()
}
