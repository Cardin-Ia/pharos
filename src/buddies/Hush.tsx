import { MessageCircleOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { clockText } from '../core/when'
import { platform } from '../platform'
import { unhush } from '../store/buddy'
import { useSettings } from '../store/settings'

/** On the buddy itself for as long as it was asked to keep quiet. Pressing it is the way out. */
export function HushMark({ until, name }: { until: number; name: string }) {
  const h24 = useSettings((s) => s.clock24)
  const [over, setOver] = useState(false)
  useEffect(() => { setOver(false); const t = setTimeout(() => setOver(true), Math.min(2 ** 31 - 1, Math.max(0, until - Date.now()))); return () => clearTimeout(t) }, [until])
  if (over) return null
  const text = `${name} is quiet until ${clockText(until, h24)}. Let ${name} talk again.`
  const solid = platform.role === 'buddy' ? { onPointerEnter: () => platform.solid(true), onPointerLeave: () => platform.solid(false) } : {}
  return <button type="button" className="hush-mark" aria-label={text} title={text} onClick={unhush} {...solid}><MessageCircleOff size={15} aria-hidden /></button>
}
