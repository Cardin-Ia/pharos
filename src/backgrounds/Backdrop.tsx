import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { useDetail } from '../app/theme'
import { useSettings } from '../store/settings'
import type { BackgroundId } from '../theme/themes'
import { useWorld, watchWorld } from '../world/now'
import { canDraw } from './can'
import { getMedia } from './media'
import { slowTo } from './pace'
import { LENS2, RAYS2, SWIRL2 } from './pixel/shaders'
import { AURORA, CONTOURS, FLAGS, RADAR } from './shaders'
import './places/picker.css'

const places = {
  bedroom: lazy(() => import('./places/bedroom')),
  reef: lazy(() => import('./places/reef')),
  station: lazy(() => import('./places/station')),
  city: lazy(() => import('./places/city')),
  garden: lazy(() => import('./places/garden')),
  cabin: lazy(() => import('./places/cabin')),
  islands: lazy(() => import('./places/islands')),
  aquarium: lazy(() => import('./places/aquarium')),
  harbor: lazy(() => import('./places/harbor')),
}
const Lighthouse = lazy(() => import('./Lighthouse'))
const Lens = lazy(() => import('./Lens'))
const Quad = lazy(() => import('./Quad'))
const Paper = lazy(() => import('./Paper'))
const Lighthouse2d = lazy(() => import('./pixel/Lighthouse2d'))
const QUADS: Partial<Record<BackgroundId, string>> = { aurora: AURORA, contours: CONTOURS, radar: RADAR, flags: FLAGS }
/** What is a 3D scene or a finer shader otherwise, redrawn for pixels. */
const PIXEL: Partial<Record<BackgroundId, string>> = { lens: LENS2, godrays: RAYS2, mesh: SWIRL2 }

/** If a scene breaks or cannot be loaded, the page goes on without it, or with something plainer in its place. */
export class Safe extends Component<{ children: ReactNode; instead?: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() { return this.state.broken ? this.props.instead ?? null : this.props.children }
}

function Moving({ id, still, flat }: { id: BackgroundId; still: boolean; flat: boolean }) {
  if (Object.hasOwn(places, id)) {
    const Place = places[id as keyof typeof places]
    return <Place still={still} flat={flat || !canDraw()} />
  }
  // The pixel lighthouse needs no WebGL, so it also stands in where there is none.
  if (id === 'lighthouse' && (flat || !canDraw())) return <Lighthouse2d still={still} />
  const code = (flat && PIXEL[id]) || QUADS[id]
  // A new canvas each way. The old one gives its graphics memory back for good when it goes.
  if (code) return <Quad key={`${id} ${still}`} code={code} still={still} flat={flat} />
  if (id === 'lighthouse') return <Lighthouse still={still} />
  if (id === 'lens') return <Lens still={still} />
  if (id === 'godrays' || id === 'mesh') return <Paper key={id} kind={id} still={still} />
  return null
}

/** The person's own picture or clip, read from this device. */
function Mine({ kind, still }: { kind: 'image' | 'video'; still: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let u: string | null = null
    let gone = false
    void getMedia(kind).then((f) => { if (!f || gone) return; u = URL.createObjectURL(f); setUrl(u) }).catch(() => {})
    return () => { gone = true; if (u) URL.revokeObjectURL(u) }
  }, [kind])
  const clip = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const set = () => { const v = clip.current; if (!v) return; if (still || document.hidden) v.pause(); else void v.play().catch(() => {}) }
    set()
    document.addEventListener('visibilitychange', set)
    return () => document.removeEventListener('visibilitychange', set)
  }, [url, still])
  const slow = useWorld((s) => s.focus)
  useEffect(() => { if (clip.current) clip.current.playbackRate = slow ? 0.5 : 1 }, [url, slow])
  if (!url) return null
  return kind === 'image' ? <img src={url} alt="" /> : <video ref={clip} src={url} muted loop playsInline preload="auto" />
}

export function Backdrop() {
  const { background, calm, low, depth } = useDetail('sceneDetail')
  // A theme that asks for a gradient gets one from its own colors. Picked colors only count once a gradient was picked.
  const { backgroundDim, gradient, background: picked } = useSettings()
  const light = useWorld((s) => s.light)
  const focus = useWorld((s) => s.focus)
  useEffect(watchWorld, [])
  useEffect(() => { slowTo(focus ? 0.4 : 1); const d = document.documentElement.dataset; if (focus) d.focus = 'on'; else delete d.focus }, [focus])
  useEffect(() => { const d = document.documentElement.dataset; if (light) d.lamp = light.priority; else delete d.lamp }, [light])
  const place = Object.hasOwn(places, background)
  const flat = depth === '2d' || (low && (background === 'lighthouse' || place))
  return (
    <div className="backdrop" data-place={place || undefined} data-bg={background} aria-hidden style={picked === 'gradient' ? { background: `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.to})` } : undefined}>
      {(background === 'image' || background === 'video') && <Mine key={background} kind={background} still={calm || low} />}
      <Safe key={background + depth + flat}><Suspense><Moving id={background} still={calm || low} flat={flat} /></Suspense></Safe>
      <i className="dimmer" style={{ opacity: backgroundDim }} />
      <i className="iris" />
    </div>
  )
}
