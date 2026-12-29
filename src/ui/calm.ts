import { useSyncExternalStore } from 'react'
import { useSettings } from '../store/settings'

const query = typeof matchMedia === 'undefined' ? null : matchMedia('(prefers-reduced-motion: reduce)')
const watch = (cb: () => void) => { query?.addEventListener('change', cb); return () => query?.removeEventListener('change', cb) }

/** True when things should hold still: the person asked for that here, or their computer does and they left it to decide. */
export function useCalm(): boolean {
  const motion = useSettings((s) => s.motion)
  const system = useSyncExternalStore(watch, () => !!query?.matches, () => false)
  return motion === 'reduced' || (motion === 'system' && system)
}
