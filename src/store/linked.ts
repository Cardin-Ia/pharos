import { useEffect } from 'react'
import { create } from 'zustand'
import { connect, type Line, type Paired, type Said, type Status } from '../link/client'
import type { Hub, Verb } from '../link/words'
import { isDemo, PREFIX } from '../platform/storage'

/** The desktop app this browser is paired with: on this same computer, or on the home network. */
interface Linked { paired: Paired | null; hub: Partial<Hub>; ahead: number; status: Status; /** The whole phone view on top of the page. */ open: boolean }
const KEY = `${PREFIX}linked`
const known = (): Paired | null => { try { const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Paired | null; return p && !isDemo && typeof p.url === 'string' && typeof p.id === 'string' && /^[\w-]{43}$/.test(p.key) ? p : null } catch { return null } }
export const useLinked = create<Linked>(() => ({ paired: known(), hub: {}, ahead: 0, status: 'looking', open: false }))

export function setLinked(paired: Paired | null) {
  try { if (paired) localStorage.setItem(KEY, JSON.stringify(paired)); else localStorage.removeItem(KEY) } catch { /* Lasts until this tab is closed. */ }
  line?.stop(); line = null
  useLinked.setState({ paired, hub: {}, status: 'looking', ...(!paired && { open: false }) })
  if (paired && watching) start()
}
let line: Line | null = null
let watching = 0
function start() {
  const { paired } = useLinked.getState()
  if (line || !paired) return
  line = connect(paired, {
    state: (p, a) => useLinked.setState((s) => ({ hub: { ...s.hub, ...p }, ahead: Math.abs(a - s.ahead) > 500 ? a : s.ahead })),
    status: (status) => useLinked.setState({ status }),
  })
}
export const sayLinked = (v: Verb): Promise<Said> => line?.say(v) ?? Promise.resolve({ ok: false, error: 'Not connected to your computer.' })
export const wakeLinked = () => line?.wake()
/** One connection for the whole page, up only while something on screen shows it. */
export function useLinkedHub(on = true) {
  const s = useLinked()
  useEffect(() => {
    if (!on) return
    watching++
    start()
    return () => { if (!--watching) { line?.stop(); line = null; useLinked.setState({ status: 'looking' }) } }
  }, [on])
  return { ...s, say: sayLinked, wake: () => wakeLinked() }
}
/** Whether this browser lets the page ask an app on this computer, or one on the home network. */
export const canAsk = (where: 'here' | 'near') => location.protocol !== 'https:' || (where === 'here' ? !/^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent) && !/iPhone|iPad|iPod/.test(navigator.userAgent) : 'targetAddressSpace' in Request.prototype)
