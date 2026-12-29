import { type ReactNode, useEffect, useRef, useState } from 'react'
import { minutesAt, type Key, type KeyNow } from '../link/words'
import { Icon } from './Icon'

/** The looks of a deck button, the same on the computer and on a phone. It knows nothing about what a button does. */
export const inkOn = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#101418' : '#ffffff'
}
/** "24:59", or "1:59:59" for a long one. */
export const leftText = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); const two = (n: number) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}` }
/** Now, once a second, for as long as somebody needs it. `ahead` is how much further the clock of the computer is. */
export function useSecond(on: boolean, ahead = 0): number {
  const [now, set] = useState(() => Date.now() + ahead)
  useEffect(() => { if (!on) return; const go = () => { if (!document.hidden) set(Date.now() + ahead) }; go(); const t = setInterval(go, 1000); return () => clearInterval(t) }, [on, ahead])
  return on ? now : Date.now() + ahead
}

interface Props {
  k: Pick<Key, 'kind' | 'label' | 'icon' | 'color'>
  now?: KeyNow | null
  className?: string
  /** More to say to a screen reader, like "needs the desktop app". */
  also?: string
  title?: string
  tag?: ReactNode
  children?: ReactNode
  disabled?: boolean
  ahead?: number
  onPress: () => void
  onSlide?: (value: number, done: boolean) => void
}
export function KeyFace({ k, now, className = '', also = '', title, tag, children, disabled, ahead, onPress, onSlide }: Props) {
  const time = useSecond(!!now?.until, ahead)
  const style = { '--key': k.color, '--key-ink': inkOn(k.color), ...(k.kind === 'slider' && { '--v': now?.value ?? 0 }) } as React.CSSProperties
  const word = now?.off ? 'Not known' : now?.until ? leftText(now.until - time) : (now?.text ?? (k.kind === 'switch' ? (now?.on ? 'On' : 'Off') : ''))
  if (k.kind === 'slider' && onSlide) return <Slide k={k} now={now} style={style} className={className} also={also} title={title} tag={tag} disabled={disabled || !!now?.off} onSlide={onSlide}>{children}</Slide>
  const said = k.kind === 'folder' ? ', folder' : now?.soft ? ', shows what was pressed last' : now?.on === undefined && word ? `, ${word}` : ''
  return (
    <button type="button" className={`key ${{ button: '', folder: 'folder', switch: 'two-way', slider: 'slide' }[k.kind]} ${k.kind === 'switch' && now?.on !== undefined ? (now.on ? 'lit' : 'dark') : ''} ${now?.soft ? 'soft' : ''} ${className}`} style={style} disabled={disabled}
      onClick={onPress} aria-label={`${k.label}${said}${also}`} aria-pressed={k.kind === 'switch' && now?.on !== undefined ? now.on : undefined} title={title}>
      <span className="key-cap"><Icon name={k.icon} size={26} stroke={1.9} /></span>
      <span className="key-label">{k.label}{(k.kind === 'switch' || k.kind === 'slider') && word && <small className="key-now">{word}</small>}</span>
      {tag}{children}
    </button>
  )
}

/** Moves sideways with a finger, a mouse or the arrow keys. It holds on to the finger, so a page underneath does not swipe along. */
function Slide({ k, now, style, className, also, title, tag, children, disabled, onSlide }: Omit<Props, 'onPress'> & { style: React.CSSProperties; onSlide: NonNullable<Props['onSlide']> }) {
  const box = useRef<HTMLDivElement>(null)
  /** Where the finger has it, until the computer says the same. */
  const [own, setOwn] = useState<number | null>(null)
  const sent = useRef(0)
  const held = useRef(false)
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined)
  const v = own ?? now?.value ?? 0
  useEffect(() => () => clearTimeout(rest.current), [])
  const go = (value: number, done: boolean) => {
    const x = Math.round(Math.min(1, Math.max(0, value)) * 100) / 100
    setOwn(x)
    clearTimeout(rest.current)
    if (done) rest.current = setTimeout(() => setOwn(null), 1500)
    // A timer starts where the slider is let go and nowhere on the way there.
    else if (now?.mins) return
    if (!done && Date.now() - sent.current < 90) return
    sent.current = Date.now()
    onSlide(x, done)
  }
  const drop = () => { held.current = false; setOwn(null) }
  /** Let go beside it, with some room for a finger that slides past the end. */
  const beside = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return e.clientX < r.left - 24 || e.clientX > r.right + 24 || e.clientY < r.top - 24 || e.clientY > r.bottom + 24 }
  const at = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return (e.clientX - r.left - 14) / (r.width - 28) }
  const word = now?.off ? 'Not known' : own !== null ? now?.mins ? (minutesAt(own) ? `${minutesAt(own)} min` : 'Off') : `${Math.round(own * 100)} %` : (now?.text ?? '')
  return (
    <div ref={box} role="slider" tabIndex={disabled ? -1 : 0} className={`key slide ${disabled ? 'dark' : ''} ${className}`} style={{ ...style, '--v': v } as React.CSSProperties} title={title}
      aria-label={`${k.label}${also}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)} aria-valuetext={word} aria-disabled={disabled || undefined}
      onPointerDown={(e) => { if (disabled || e.button) return; held.current = true; e.currentTarget.setPointerCapture(e.pointerId); go(at(e), false) }}
      onPointerMove={(e) => { if (held.current) go(at(e), false) }}
      onPointerUp={(e) => { if (!held.current) return; if (now?.mins && beside(e)) { drop(); return } held.current = false; go(at(e), true) }} onPointerCancel={drop}
      onKeyDown={(e) => { if (e.key === 'Escape' && held.current && now?.mins) { e.preventDefault(); e.stopPropagation(); drop(); return } const by = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05, PageUp: 0.2, PageDown: -0.2, Home: -1, End: 1 }[e.key]; if (by && !disabled && !e.altKey) { e.preventDefault(); e.stopPropagation(); go(v + by, true) } }}>
      <span className="key-cap"><Icon name={k.icon} size={26} stroke={1.9} /></span>
      <span className="key-label">{k.label}<small className="key-now">{word}</small></span>
      {tag}{children}
    </div>
  )
}
