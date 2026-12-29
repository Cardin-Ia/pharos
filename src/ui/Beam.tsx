import { useEffect, useState } from 'react'
import type { Notif } from '../core/types'
import { onArrival } from '../store/notifs'

/** When a signal lands, the lamp sweeps once across the whole screen. Urgent ones sweep three times. */
export function Beam() {
  const [n, setN] = useState<Notif | null>(null)
  useEffect(() => onArrival((x) => { if (!x.held) setN(x) }), [])
  if (!n) return null
  return <div key={n.id} className={`beam ${n.priority}`} aria-hidden onAnimationEnd={(e) => { if (e.target === e.currentTarget) setN(null) }}><i /></div>
}

export function Confetti({ n }: { n: number }) {
  if (!n) return null
  return <div key={n} className="confetti" aria-hidden>{Array.from({ length: 34 }, (_, i) => <i key={i} style={{ '--a': `${(i / 34) * 360 + (i % 3) * 7}deg`, '--d': `${90 + ((i * 53) % 190)}px`, '--c': `var(--viz-${(i % 6) + 1})`, '--r': `${(i * 97) % 720}deg` } as React.CSSProperties} />)}</div>
}

/** Pop-up cards for new signals, used when no buddy is there to bring them. */
export function useArrivals(max = 3, keep = 7000) {
  const [list, setList] = useState<Notif[]>([])
  useEffect(() => onArrival((n) => {
    if (n.held) return
    setList((l) => [n, ...l].slice(0, max))
    if (n.priority !== 'urgent') setTimeout(() => setList((l) => l.filter((x) => x.id !== n.id)), keep)
  }), [max, keep])
  return [list, (id: string) => setList((l) => l.filter((x) => x.id !== id))] as const
}
