import { Pencil, Plus, Shell, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Fish } from '../../../core/life'
import { alter, fresh, put, take, useLife } from '../../../store/life'
import { useCalm } from '../../../ui/calm'
import { Button, Dialog, IconButton } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../aquarium'
import { Tints } from './bits'
import { useFrames } from './life-bits'

const COLORS = [['#ffcf5c', '#ff8f3f'], ['#ff8a5c', '#ffe9d6'], ['#5cc8ff', '#2566d8'], ['#ff7fb0', '#b04bd8'], ['#8af0c0', '#159a86'], ['#f4f0e6', '#e0563a']] as const
const KINDS = ['Clownfish', 'Angelfish', 'Guppy', 'Pufferfish']
interface Swim { x: number; y: number; vx: number; vy: number; tx: number; ty: number; wait: number; beat: number; face: number }
interface Bit { x: number; y: number; vy: number; age: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a)

function drawFish(c: CanvasRenderingContext2D, f: Fish, s: Swim, size: number, t: number, calm: boolean) {
  const [a, b] = COLORS[f.tint] ?? COLORS[0]
  const wag = calm ? 0.2 : Math.sin(s.beat) * 0.55
  c.save()
  c.translate(s.x, s.y)
  c.scale(s.face * size, size)
  c.rotate(Math.max(-0.35, Math.min(0.35, (s.vy / (Math.abs(s.vx) + 12)) * 0.5)))
  const puff = f.kind === 3, tall = f.kind === 1, guppy = f.kind === 2
  const [w, h] = puff ? [15, 13] : tall ? [14, 15] : guppy ? [14, 6.5] : [18, 9.5]
  // Tail first, so the body lies over it.
  c.fillStyle = b
  c.save(); c.translate(-w * 0.82, 0); c.scale(Math.cos(wag), 1)
  c.beginPath(); c.moveTo(3, 0)
  const tail = guppy ? 20 : 11, th = guppy ? 15 : puff ? 6 : 9
  c.bezierCurveTo(-tail * 0.4, -th * 0.4, -tail * 0.8, -th, -tail, -th * 0.86); c.quadraticCurveTo(-tail * 0.7, 0, -tail, th * 0.86); c.bezierCurveTo(-tail * 0.8, th, -tail * 0.4, th * 0.4, 3, 0); c.fill(); c.restore()
  c.globalAlpha = 0.9
  c.beginPath()
  if (tall) { c.moveTo(4, -h * 0.7); c.quadraticCurveTo(-5, -h * 1.9, -13, -h * 1.75); c.quadraticCurveTo(-7, -h, -8, -h * 0.5); c.moveTo(4, h * 0.7); c.quadraticCurveTo(-5, h * 1.9, -13, h * 1.75); c.quadraticCurveTo(-7, h, -8, h * 0.5) }
  else { c.moveTo(6, -h * 0.8); c.quadraticCurveTo(-1, -h * 1.75, -10, -h * 1.05); c.lineTo(-9, -h * 0.4); c.moveTo(1, h * 0.8); c.quadraticCurveTo(-4, h * 1.5, -8, h * 1.1); c.lineTo(-6, h * 0.5) }
  c.fill(); c.globalAlpha = 1
  const g = c.createLinearGradient(0, -h, 0, h)
  g.addColorStop(0, a); g.addColorStop(0.62, a); g.addColorStop(1, puff ? '#fff6df' : b)
  c.fillStyle = g
  c.beginPath(); c.moveTo(w, 0); c.bezierCurveTo(w * 0.72, -h * 1.15, -w * 0.35, -h * 1.2, -w, 0); c.bezierCurveTo(-w * 0.35, h * 1.2, w * 0.72, h * 1.15, w, 0); c.closePath(); c.fill()
  c.save(); c.clip()
  c.fillStyle = b
  if (f.kind === 0) for (const x of [5, -5, -14]) { c.fillStyle = '#fff'; c.globalAlpha = 0.92; c.beginPath(); c.ellipse(x, 0, 2.5, h * 1.2, 0.12, 0, 7); c.fill() }
  if (tall) { c.globalAlpha = 0.65; for (const x of [6, -2]) { c.beginPath(); c.ellipse(x, 0, 1.9, h * 1.2, 0, 0, 7); c.fill() } }
  if (guppy) { c.globalAlpha = 0.55; c.fillRect(-14, -1, 20, 2.4) }
  if (puff) { c.globalAlpha = 0.6; for (const [x, y] of [[-3, -7], [3, -5], [-8, -3], [-1, -2]] as const) { c.beginPath(); c.arc(x, y, 1.5, 0, 7); c.fill() } }
  c.globalAlpha = 0.28; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(1, -h * 0.62, w * 0.6, h * 0.22, 0, 0, 7); c.fill()
  c.restore(); c.globalAlpha = 1
  c.fillStyle = b; c.globalAlpha = 0.85
  c.save(); c.translate(1, h * 0.25); c.rotate(0.5 + (calm ? 0 : Math.sin(t * 6 + s.beat * 0.2) * 0.35)); c.beginPath(); c.ellipse(-4, 1, 5.5, 2.5, 0, 0, 7); c.fill(); c.restore(); c.globalAlpha = 1
  c.fillStyle = '#fff'; c.beginPath(); c.arc(w * 0.56, -h * 0.2, 2.7, 0, 7); c.fill()
  c.fillStyle = '#10222c'; c.beginPath(); c.arc(w * 0.61, -h * 0.2, 1.6, 0, 7); c.fill()
  c.fillStyle = '#fff'; c.beginPath(); c.arc(w * 0.65, -h * 0.28, 0.55, 0, 7); c.fill()
  c.restore()
}

export function Aquarium() {
  const o = useMine(options)
  const fish = useLife((s) => s.fish)
  const calm = useCalm()
  const box = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const swims = useRef(new Map<string, Swim>())
  const food = useRef<Bit[]>([])
  const air = useRef<{ x: number; y: number; r: number; v: number }[]>([])
  const size = useRef({ w: 0, h: 0 })
  const [edit, setEdit] = useState(false)
  const [fed, setFed] = useState('')
  const hour = new Date().getHours()
  const night = o.light === 'night' || (o.light === 'auto' && (hour < 7 || hour > 19))
  const drop = (x: number, n = 5) => {
    for (let i = 0; i < n; i++) food.current.push({ x: Math.min(size.current.w - 8, Math.max(8, x + rnd(-14, 14))), y: rnd(2, 12), vy: rnd(13, 22), age: 0 })
    food.current = food.current.slice(-40)
    useLife.setState({ fedAt: Date.now() }); setFed((f) => (f === 'They come for the food.' ? 'More food.' : 'They come for the food.'))
    if (calm) { for (const [i, s] of [...swims.current.values()].entries()) { s.x = Math.min(size.current.w - 24, Math.max(24, x + (i - 1) * 34)); s.y = size.current.h * (0.3 + (i % 3) * 0.12); s.face = i % 2 ? -1 : 1 } food.current = []; paint(0, 0) }
  }
  const paint = (t: number, dt: number) => {
    const el = cv.current, c = el?.getContext('2d')
    const { w, h } = size.current
    if (!el || !c || !w) return
    const r = Math.min(2, devicePixelRatio)
    if (el.width !== Math.round(w * r)) { el.width = Math.round(w * r); el.height = Math.round(h * r) } else if (el.height !== Math.round(h * r)) el.height = Math.round(h * r)
    c.setTransform(r, 0, 0, r, 0, 0)
    c.clearRect(0, 0, w, h)
    const floor = h - Math.max(16, h * 0.1)
    c.globalCompositeOperation = 'screen'
    for (let i = 0; i < 5; i++) { const x = w * (0.08 + i * 0.22) + Math.sin(t * 0.17 + i * 2) * 18; const g = c.createLinearGradient(0, 0, 0, h * 0.95); g.addColorStop(0, night ? 'rgba(130,170,255,.11)' : 'rgba(255,255,235,.27)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 18 + i * 5, 0); c.lineTo(x + 74, h); c.lineTo(x - 26, h); c.fill() }
    c.globalCompositeOperation = 'source-over'
    const sand = c.createLinearGradient(0, floor - 10, 0, h)
    sand.addColorStop(0, night ? '#5a6b87' : '#f3dcae'); sand.addColorStop(1, night ? '#38465f' : '#d6b57e')
    if (o.plants) for (let i = 0; i < Math.max(5, w / 42); i++) {
      const x = ((i * 97) % 100) / 100 * w, tall = h * (0.18 + ((i * 53) % 37) / 100), n = 9
      c.strokeStyle = [night ? '#1f6b62' : '#1f9d6d', night ? '#27566e' : '#3cb98a', night ? '#6b3b70' : '#e0708f'][i % 3]!; c.lineCap = 'round'
      c.beginPath(); c.moveTo(x, floor + 8)
      for (let k = 1; k <= n; k++) c.lineTo(x + Math.sin(t * 0.8 + i + k * 0.55) * k * 1.25, floor + 8 - (tall * k) / n)
      c.lineWidth = 5; c.globalAlpha = 0.85; c.stroke(); c.lineWidth = 1.2; c.globalAlpha = 0.5; c.strokeStyle = '#d8ffe8'; c.stroke(); c.globalAlpha = 1
    }
    c.fillStyle = sand; c.beginPath(); c.moveTo(0, floor + 5); c.bezierCurveTo(w * 0.3, floor - 11, w * 0.55, floor + 14, w, floor - 2); c.lineTo(w, h); c.lineTo(0, h); c.fill()
    for (const [x, rad, col] of [[0.16, 9, night ? '#4d5a76' : '#9db0b5'], [0.21, 6, night ? '#65708c' : '#c3cfcf'], [0.8, 11, night ? '#46536f' : '#a89a95']] as const) { c.fillStyle = col; c.beginPath(); c.ellipse(w * x, floor + 6, rad * 1.5, rad, 0, Math.PI, 0); c.fill() }
    if (o.bubbles && !calm) {
      if (Math.random() < dt * 1.1) air.current.push({ x: w * 0.82 + rnd(-4, 4), y: floor, r: rnd(1.3, 3.8), v: rnd(24, 44) })
      air.current = air.current.filter((b) => b.y > 0)
      for (const b of air.current) { b.y -= b.v * dt; b.x += Math.sin(t * 3 + b.v) * dt * 9; c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.stroke(); c.fillStyle = 'rgba(255,255,255,.75)'; c.beginPath(); c.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.22, 0, 7); c.fill() }
    }
    for (const f of food.current) { f.y = Math.min(floor + 3, f.y + f.vy * dt); f.age += dt; f.x += Math.sin(t * 2 + f.vy) * dt * 5; c.globalAlpha = Math.max(0, Math.min(1, 24 - f.age)); c.fillStyle = '#b8562c'; c.beginPath(); c.arc(f.x, f.y, 2.2, 0, 7); c.fill(); c.globalAlpha = 1 }
    food.current = food.current.filter((f) => f.age < 24)
    const scale = Math.min(1.25, Math.max(0.72, Math.min(w / 420, h / 230)))
    for (const f of fish) {
      let s = swims.current.get(f.id)
      if (!s) { const n = [...f.id].reduce((a, x) => a * 31 + x.charCodeAt(0), 7) >>> 0; s = { x: w * (0.15 + ((n % 70) / 100)), y: h * (0.2 + (((n >> 5) % 48) / 100)), vx: 0, vy: 0, tx: w / 2, ty: h / 2, wait: 0, beat: n % 7, face: n % 2 ? 1 : -1 }; swims.current.set(f.id, s) }
      const near = food.current.reduce<Bit | null>((a, b) => (!a || Math.hypot(b.x - s.x, b.y - s.y) < Math.hypot(a.x - s.x, a.y - s.y) ? b : a), null)
      if (near) { s.tx = near.x; s.ty = near.y; if (Math.hypot(near.x - s.x - s.face * 13 * scale, near.y - s.y) < 11 || Math.hypot(near.x - s.x, near.y - s.y) < 12) food.current = food.current.filter((b) => b !== near) }
      else if ((s.wait -= dt) < 0 || Math.hypot(s.tx - s.x, s.ty - s.y) < 16) { s.tx = rnd(26, w - 26); s.ty = rnd(h * 0.14, floor - 16); s.wait = rnd(4, 10) }
      const d = Math.hypot(s.tx - s.x, s.ty - s.y) || 1, go = near ? 92 : 17 + (f.kind === 3 ? 0 : 9)
      const k = Math.min(1, dt * (near ? 3 : 1.1))
      s.vx += (((s.tx - s.x) / d) * go - s.vx) * k; s.vy += (((s.ty - s.y) / d) * go * 0.65 - s.vy) * k
      s.x = Math.min(w - 14, Math.max(14, s.x + s.vx * dt)); s.y = Math.min(floor - 6, Math.max(14, s.y + s.vy * dt))
      s.beat += dt * (4 + Math.hypot(s.vx, s.vy) * 0.14)
      const want = Math.abs(s.vx) > 3 ? Math.sign(s.vx) : Math.sign(s.face) || 1
      s.face = calm ? want : Math.max(-1, Math.min(1, s.face + want * dt * 5)); if (Math.abs(s.face) < 0.1) s.face = 0.1 * want
      drawFish(c, f, s, scale, t, calm)
    }
  }
  useFrames(!calm, box, paint)
  const latest = useRef(paint)
  latest.current = paint
  useEffect(() => {
    const el = box.current!
    const r = new ResizeObserver(() => { size.current = { w: el.clientWidth, h: el.clientHeight }; latest.current(0, 0) })
    r.observe(el)
    return () => r.disconnect()
  }, [])
  useEffect(() => { if (calm) latest.current(0, 0) }, [calm, fish, night, o.plants])
  return (
    <div className="life tank" data-night={night || undefined} ref={box}>
      <canvas ref={cv} role="img" aria-label={`An aquarium with ${fish.map((f) => f.title).join(', ') || 'no fish yet'}`} onPointerDown={(e) => { const r = e.currentTarget.getBoundingClientRect(); drop(((e.clientX - r.left) / r.width) * size.current.w) }} />
      <span className="sr" aria-live="polite">{fed}</span>
      <div className="tank-keys"><button type="button" onClick={() => drop(rnd(size.current.w * 0.25, size.current.w * 0.75), 8)}><Shell size={14} aria-hidden /> Feed</button><button type="button" aria-label="Choose the fish" onClick={() => setEdit(true)}><Pencil size={13} aria-hidden /> Fish</button></div>
      {edit && <Dialog open onClose={() => setEdit(false)} title="Your fish" className="editor" footer={<><span className="grow" /><Button tone="main" onClick={() => setEdit(false)}>Done</Button></>}>
        <ul className="tank-list">{fish.map((f) => <li key={f.id}><input aria-label="Name" value={f.title} maxLength={24} onChange={(e) => alter('fish', f.id, { title: e.target.value })} onBlur={() => { if (!f.title.trim()) alter('fish', f.id, { title: KINDS[f.kind]! }) }} /><select aria-label={`Kind of ${f.title}`} value={f.kind} onChange={(e) => alter('fish', f.id, { kind: +e.target.value })}>{KINDS.map((k, i) => <option key={k} value={i}>{k}</option>)}</select><IconButton label={`Let ${f.title} go`} onClick={() => take('fish', f.id)}><Trash2 size={14} /></IconButton><div className="fish-tints"><Tints label={`Color of ${f.title}`} value={f.tint} set={(tint) => alter('fish', f.id, { tint })} /></div></li>)}</ul>
        <Button small disabled={fish.length >= 16} onClick={() => put('fish', fresh({ title: ['Coral', 'Bubbles', 'Ziggy', 'Miso', 'Tide', 'Pepper', 'Kelp', 'Olive'][fish.length % 8]!, kind: fish.length % 4, tint: fish.length % 6 }), true)}><Plus size={14} /> Add a fish</Button>
      </Dialog>}
    </div>
  )
}
