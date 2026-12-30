import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { whileSeen } from '../../buddies/awake'
import { useSettings } from '../../store/settings'
import { mix } from '../../theme/mix'
import { useWorld } from '../../world/now'
import { daylight, hourNow } from '../daylight'
import { pace } from '../pace'
import { details, type Paint, type Palette, type Put } from './draw'

const Solid = lazy(() => import('./Solid'))
export type View = { paint: Paint; still: boolean; portrait: HTMLImageElement | null }

function usePortrait() {
  const id = useSettings((s) => s.sceneBuddy && s.buddy.on && !s.roam?.hidden ? s.buddy.id : null)
  const [loaded, setLoaded] = useState<HTMLImageElement | null>(null)
  const src = id && './buddies/' + id + '.webp'
  useEffect(() => {
    if (!src) return
    const image = new Image()
    image.onload = () => setLoaded(image)
    image.src = src
    return () => { image.onload = null }
  }, [src])
  return loaded && loaded.getAttribute('src') === src ? loaded : null
}

function Flat({ paint, still, portrait }: View) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const elapsed = useRef(0)
  useEffect(() => {
    const el = canvas.current!, c = el.getContext('2d')!
    const put: Put = (kind, color, x, y, w, h, a = 0, _depth, scaleY = 1) => {
      if (kind === 'buddy') {
        if (portrait) c.drawImage(portrait, x - w / 2, y - h * scaleY / 2, w, h * scaleY)
        return
      }
      c.save()
      c.translate(x, y)
      if (scaleY !== 1) c.scale(1, scaleY)
      c.rotate(a)
      c.scale(w, h)
      c.fillStyle = c.strokeStyle = color
      if (kind === 'glow' || kind === 'mist') {
        const g = c.createRadialGradient(0, 0, 0, 0, 0, .5)
        g.addColorStop(0, color + (kind === 'mist' ? '5a' : '85'))
        g.addColorStop(1, color + '00')
        c.fillStyle = g
        if (kind === 'glow') c.globalCompositeOperation = 'lighter'
      }
      if (kind === 'peak') {
        c.beginPath()
        c.moveTo(-.5, .5); c.lineTo(0, -.5); c.lineTo(.5, .5); c.fill()
      } else if (kind === 'ball' || kind === 'ring' || kind === 'arc') {
        c.beginPath(); c.arc(0, 0, .5, 0, kind === 'arc' ? Math.PI : Math.PI * 2)
        c.lineWidth = .045
        if (kind === 'ring' || kind === 'arc') c.stroke()
        else c.fill()
      } else c.fillRect(-.5, -.5, 1, 1)
      c.restore()
    }
    const start = elapsed.current
    const draw = () => {
      if (document.hidden) return
      const w = el.width, h = el.height
      c.resetTransform()
      c.clearRect(0, 0, w, h)
      c.translate(w / 2, 0)
      c.scale(Math.min(h / 900, w / 760), h / 900)
      c.translate(-800, 0)
      paint(put, elapsed.current, details(put, w / h, portrait))
    }
    const fit = () => {
      const scale = Math.min(1, 960 / el.clientWidth, 600 / el.clientHeight)
      el.width = el.clientWidth * scale
      el.height = el.clientHeight * scale
      draw()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    document.addEventListener('visibilitychange', draw)
    const stop = still ? null : pace((s) => { elapsed.current = start + s; draw() }, undefined, () => 82, true)
    return () => { observer.disconnect(); stop?.(); document.removeEventListener('visibilitychange', draw) }
  }, [paint, still, portrait])
  return <canvas ref={canvas} style={{ width: '100%', height: '100%' }} />
}

export function place(night: Palette, noon: Palette, paint: Paint) {
  return function Place({ flat, still }: { flat: boolean; still: boolean }) {
    const sun = useWorld((s) => s.sky?.sun)
    const [hour, setHour] = useState(hourNow())
    useEffect(() => whileSeen(60000, () => setHour(hourNow())), [])
    const day = daylight(hour, sun).day
    const colors = night.map((c, i) => mix(c, noon[i], day))
    const props = { paint, still, portrait: usePortrait() }
    return <div className="scene" style={{ background: `linear-gradient(${colors[0]}, ${colors[1]} 57%, ${colors[2]})` }}>
      {flat ? <Flat {...props} /> : <Suspense><Solid {...props} /></Suspense>}
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 55% 42%, #0b102311 25%, #09082066 105%)' }} />
    </div>
  }
}
