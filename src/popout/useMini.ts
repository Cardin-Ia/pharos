import { useSettings } from '../store/settings'
import { bringBack, MINI, usePopped } from './pops'

/** Whether the mini player is anywhere to be seen, and the switch for it. One that is out in a window comes back to the page. */
export function useMini(): [boolean, () => void] {
  const [on, out] = [useSettings((s) => s.mini), usePopped(MINI)]
  return [on || out, () => { if (out) bringBack(MINI); useSettings.setState({ mini: out || !on }) }]
}
