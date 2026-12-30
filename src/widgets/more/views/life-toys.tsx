import { Check, Eraser, RotateCcw, Timer, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useData } from '../../../store/data'
import { fresh, put, take, useLife } from '../../../store/life'
import { settings, useSettings } from '../../../store/settings'
import { cheer } from '../../../store/ui'
import { playSound } from '../../../core/sound'
import { useCalm } from '../../../ui/calm'
import { Button, Empty, Segmented } from '../../../ui/kit'
import { useMine } from '../../options'
import { options as toyOptions } from '../desktoys'
import { options as wheelOptions } from '../wheel'
import { AddLine } from './bits'
import { colorOf, useFrames } from './life-bits'

const click = (id: string, v = 0.4) => { const s = settings().sound; if (s.on) playSound(id, s.volume * v) }
/** Which of `n` parts is under the pointer at the top after a turn of `deg`. */
export const landsOn = (deg: number, n: number) => Math.floor(((((360 - deg) % 360) + 360) % 360) / (360 / n)) % n
export function Wheel() {
  const o = useMine(wheelOptions)
  const calm = useCalm()
  const own = useLife((s) => s.wheel)
  const tasks = useData((s) => s.tasks)
  const work = useSettings((s) => s.focus.work)
  const [from, setFrom] = useState<'tasks' | 'own' | null>(null)
  const [turn, setTurn] = useState(0)
  const [spin, setSpin] = useState(false)
  const [won, setWon] = useState<{ id: string; title: string } | null>(null)
  const src = from ?? (o.from as 'tasks' | 'own')
  const live = (src === 'tasks' ? tasks.filter((t) => !t.done) : own).slice(0, 16)
  // What is on the wheel stays as it was while it turns.
  const held = useRef(live)
  if (!spin) held.current = live
  const list = held.current
  const done = useRef<() => void>(() => {})
  const go = () => {
    if (spin || list.length < 2) return
    const r = crypto.getRandomValues(new Uint32Array(2))
    const n = r[0]! % list.length, part = 360 / list.length
    const inside = 0.15 + (r[1]! / 2 ** 32) * 0.7
    const to = turn + (((-turn % 360) + 360) % 360) + 360 * (calm ? 0 : 6) + 360 - (n + inside) * part
    setWon(null); setSpin(true); setTurn(to)
    const pick = list[landsOn(to, list.length)]!
    done.current = () => { done.current = () => {}; setSpin(false); setWon(pick); click('tick', 0.7) }
    setTimeout(() => done.current(), calm ? 60 : 4300)
  }
  const at = (deg: number, r: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}` }
  const part = 360 / Math.max(1, list.length)
  const isTask = won && tasks.some((t) => t.id === won.id && !t.done)
  return (
    <div className="life wheel">
      <Segmented label="What is on it" value={src} set={(v) => { if (!spin) { setFrom(v); setWon(null) } }} options={[{ id: 'tasks', name: 'My tasks' }, { id: 'own', name: 'My own list' }]} />
      {list.length < 2 ? <Empty title={src === 'tasks' ? 'It takes at least two tasks' : 'It takes at least two entries'}>{src === 'tasks' ? 'Add some to your tasks, or use a list of your own.' : 'Pizza, noodles, soup. Add them below.'}</Empty> : (
        <div className="wheel-box">
          <button type="button" className="wheel-disc" disabled={spin} onClick={go} aria-label={`Spin the wheel with ${list.length} choices`}>
            <svg viewBox="0 0 200 200" aria-hidden style={{ transform: `rotate(${turn}deg)`, transition: spin && !calm ? 'transform 4.2s cubic-bezier(0.12, 0.72, 0.08, 1)' : 'none' }}>
              {list.map((x, i) => <g key={x.id}><path className="slice" style={{ '--c': `var(--viz-${(i % 6) + 1})`, fillOpacity: i === list.length - 1 && list.length % 6 === 1 ? 0.6 : 1 } as React.CSSProperties} d={`M100 100 L${at(i * part, 94)} A94 94 0 ${part > 180 ? 1 : 0} 1 ${at((i + 1) * part, 94)} Z`} /><text transform={`rotate(${(i + 0.5) * part - 90} 100 100) translate(186 100)`} dy="0.35em" style={{ fontSize: list.length > 10 ? 7 : 8.5 }}>{x.title.length > 14 ? `${x.title.slice(0, 13).trim()}…` : x.title}</text></g>)}
              <circle className="rim" cx="100" cy="100" r="94" />{list.map((x, i) => <circle key={x.id} className="peg" r="2" cx={at(i * part, 94).split(' ')[0]} cy={at(i * part, 94).split(' ')[1]} />)}
            </svg>
            <span className="wheel-hub">{spin ? '' : 'Spin'}</span><i className="wheel-pin" />
          </button>
        </div>)}
      <div className="wheel-won" aria-live="polite">{won ? <><b>{won.title}</b><span className="btn-line">{isTask && <><Button small tone="main" onClick={() => useData.getState().startTimer(work, 'work', won.title)}><Timer size={13} /> Focus on it</Button><Button small onClick={() => { useData.getState().toggleTask(won.id); cheer(); setWon(null) }}><Check size={13} /> Done</Button></>}<Button small onClick={go}><RotateCcw size={13} /> Again</Button></span></> : list.length > 1 && <p className="quiet">{spin ? 'Round it goes' : `${list.length} choices, all equally likely.`}</p>}</div>
      {src === 'own' && <div className="wheel-own"><ul>{own.map((x) => <li key={x.id} className="chip">{x.title}<button type="button" aria-label={`Take ${x.title} off`} disabled={spin} onClick={() => take('wheel', x.id)}><X size={11} /></button></li>)}</ul><AddLine hint="Add a choice" label="Add a choice" add={(title) => put('wheel', fresh({ title: title.slice(0, 80) }), true)} /></div>}
    </div>
  )
}

export function Toys() {
  const o = useMine(toyOptions)
  const [tab, setTab] = useState<'wrap' | 'spin' | 'sand' | null>(null)
  const at = tab ?? (o.first as 'wrap' | 'spin' | 'sand')
  return <div className="life toys"><Segmented label="Toy" value={at} set={setTab} options={[{ id: 'wrap', name: 'Bubble wrap' }, { id: 'spin', name: 'Spinner' }, { id: 'sand', name: 'Sand' }]} />{at === 'wrap' ? <Wrap /> : at === 'spin' ? <Spinner /> : <Sand />}</div>
}
function Wrap() {
  const box = useRef<HTMLDivElement>(null)
  const [n, setN] = useState({ c: 7, r: 4 })
  const [out, setOut] = useState<Set<number>>(new Set())
  useEffect(() => { const el = box.current!; const r = new ResizeObserver(() => setN({ c: Math.max(4, Math.floor(el.clientWidth / 42)), r: Math.max(2, Math.floor(el.clientHeight / 38)) })); r.observe(el); return () => r.disconnect() }, [])
  const all = n.c * n.r
  const popped = [...out].filter((i) => i < all).length
  const pop = (i: number) => { if (out.has(i)) return; setOut(new Set(out).add(i)); click('drop'); navigator.vibrate?.(8) }
  return <>
    <div className="wrap" ref={box} role="group" aria-label={`Bubble wrap, ${popped} of ${all} popped. Arrow keys move.`} style={{ gridTemplateColumns: `repeat(${n.c}, 1fr)` }} onKeyDown={(e) => { const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n.c, ArrowDown: n.c }[e.key]; if (!by) return; e.preventDefault(); const l = [...e.currentTarget.querySelectorAll('button')]; l[l.indexOf(e.target as HTMLButtonElement) + by]?.focus() }}
      onPointerMove={(e) => { if (e.buttons === 1) { const i = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.dataset.bubble; if (i) pop(+i) } }}>
      {Array.from({ length: all }, (_, i) => <button key={i} type="button" data-bubble={i} tabIndex={i ? -1 : 0} aria-label={out.has(i) ? 'Popped' : 'Bubble'} aria-pressed={out.has(i)} onPointerDown={(e) => { e.currentTarget.releasePointerCapture?.(e.pointerId); pop(i) }} onClick={() => pop(i)} />)}</div>
    <div className="toy-foot"><small className="quiet">{popped === all ? 'All of them. Very good.' : `${all - popped} to go`}</small><Button small onClick={() => setOut(new Set())}><RotateCcw size={13} /> New sheet</Button></div>
  </>
}
function Spinner() {
  const calm = useCalm()
  const el = useRef<SVGSVGElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const s = useRef({ a: 0, v: 0, held: null as null | { a: number; t: number } })
  const [rpm, setRpm] = useState(0)
  const shown = useRef(0)
  const [awake, wake] = useState(false)
  const angle = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI }
  const push = (v: number) => { s.current.v = Math.max(-2600, Math.min(2600, s.current.v + (calm ? v / 8 : v))); wake(true) }
  useFrames(awake, box, (t, dt) => {
    const x = s.current
    if (!x.held) { x.a += x.v * dt; x.v *= Math.exp(-dt * (calm ? 1.6 : 0.28)); if (Math.abs(x.v) < 4) { x.v = 0; wake(false) } }
    if (el.current) el.current.style.transform = `rotate(${x.a}deg)`
    if (t - shown.current > 0.2 || !x.v) { shown.current = t; setRpm(Math.round(Math.abs(x.v) / 6)) }
  })
  return <>
    <div className="spinner" ref={box}><button type="button" aria-label="Spin it" onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); push(900) } }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); s.current.held = { a: angle(e), t: e.timeStamp }; s.current.v *= 0.35; wake(true) }}
      onPointerMove={(e) => { const h = s.current.held; if (!h) return; const a = angle(e); const d = ((a - h.a + 540) % 360) - 180; const dt = Math.max(1, e.timeStamp - h.t) / 1000; s.current.a += d; s.current.v = s.current.v * 0.6 + (d / dt) * 0.4; s.current.held = { a, t: e.timeStamp } }}
      onPointerUp={(e) => { const h = s.current.held; s.current.held = null; if (h && Math.abs(s.current.v) < 60) push(900); else push(0); void e }} onPointerCancel={() => { s.current.held = null }}>
      <svg ref={el} viewBox="-60 -60 120 120" aria-hidden>{[0, 120, 240].map((a, i) => <g key={a} transform={`rotate(${a})`}><path className="arm" d="M-13 -4 C -12 -18 -20 -22 -20 -35 A20 20 0 0 1 20 -35 C 20 -22 12 -18 13 -4 Z" /><circle className="ring" cy="-35" r="13" style={{ fill: `var(--viz-${i + 1})` }} /><circle className="hole" cy="-35" r="6.5" /></g>)}<circle className="hub" r="14" /><circle className="cap" r="9.5" /></svg></button></div>
    <div className="toy-foot"><small className="quiet">{rpm ? `${rpm} turns a minute` : 'Flick it, or tap it'}</small></div>
  </>
}
function Sand() {
  const cv = useRef<HTMLCanvasElement>(null)
  const last = useRef<{ x: number; y: number } | null>(null)
  const hand = useRef({ x: 0.5, y: 0.5 })
  const smooth = () => {
    const el = cv.current, c = el?.getContext('2d'); if (!el || !c) return
    const r = Math.min(2, devicePixelRatio); el.width = el.clientWidth * r; el.height = el.clientHeight * r; c.setTransform(r, 0, 0, r, 0, 0)
    const [w, h] = [el.clientWidth, el.clientHeight]
    const accent = colorOf(el, '--accent') || '#ffcb70'
    c.fillStyle = '#e8d7b4'; c.fillRect(0, 0, w, h)
    for (let i = 0; i < (w * h) / 26; i++) { c.fillStyle = ['rgba(120,90,50,.16)', 'rgba(255,250,235,.4)', 'rgba(160,125,80,.14)'][i % 3]!; c.fillRect(Math.random() * w, Math.random() * h, 1.3, 1.3) }
    for (let y = 12; y < h + 10; y += 11) rake(c, Array.from({ length: Math.ceil(w / 12) + 2 }, (_, i) => ({ x: i * 12 - 6, y: y + Math.sin(i * 0.4) * 2.5 })), 1)
    for (const [x, y, s] of [[0.76, 0.36, 1], [0.84, 0.48, 0.62], [0.2, 0.7, 0.8]] as const) {
      const [px, py, sz] = [w * x, h * y, Math.min(w, h) * 0.12 * s]
      for (let k = 4; k > 0; k--) { c.strokeStyle = '#e8d7b4'; c.lineWidth = 7; c.beginPath(); c.ellipse(px, py, sz * 1.35 + k * 7, sz + k * 7, 0, 0, 7); c.stroke(); c.strokeStyle = 'rgba(120,88,48,.34)'; c.lineWidth = 1.5; c.stroke() }
      const g = c.createRadialGradient(px - sz * 0.4, py - sz * 0.5, 1, px, py, sz * 1.5); g.addColorStop(0, '#a7aeb0'); g.addColorStop(1, '#4c5558'); c.fillStyle = 'rgba(80,55,25,.3)'; c.beginPath(); c.ellipse(px + 3, py + 5, sz * 1.35, sz, 0, 0, 7); c.fill(); c.fillStyle = g; c.beginPath(); c.ellipse(px, py, sz * 1.3, sz * 0.95, -0.12, 0, 7); c.fill()
      if (s === 1) { c.fillStyle = accent; c.globalAlpha = 0.35; c.beginPath(); c.ellipse(px - sz * 0.35, py - sz * 0.4, sz * 0.5, sz * 0.2, -0.3, 0, 7); c.fill(); c.globalAlpha = 1 }
    }
  }
  const draw = useRef(smooth)
  draw.current = smooth
  useEffect(() => { let w = 0; const r = new ResizeObserver(() => { if (cv.current && cv.current.clientWidth !== w) { w = cv.current.clientWidth; draw.current() } }); r.observe(cv.current!); return () => r.disconnect() }, [])
  const stroke = (x: number, y: number) => { const c = cv.current?.getContext('2d'); if (!c) return; const l = last.current; if (l && Math.hypot(x - l.x, y - l.y) < 2) return; if (l) rake(c, [l, { x, y }], 5); last.current = { x, y } }
  const pos = (e: React.PointerEvent) => { const r = cv.current!.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * cv.current!.clientWidth, ((e.clientY - r.top) / r.height) * cv.current!.clientHeight] as const }
  return <>
    <canvas ref={cv} className="sand" tabIndex={0} role="img" aria-label="A tray of sand. Draw in it with the pointer or the arrow keys." onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = null; stroke(...pos(e)) }} onPointerMove={(e) => { if (e.buttons) stroke(...pos(e)) }} onPointerUp={() => { last.current = null }}
      onKeyDown={(e) => { const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!by) return; e.preventDefault(); const { clientWidth: w, clientHeight: h } = cv.current!; const p = hand.current; last.current = { x: p.x * w, y: p.y * h }; p.x = Math.min(1, Math.max(0, p.x + (by[0]! * 9) / w)); p.y = Math.min(1, Math.max(0, p.y + (by[1]! * 9) / h)); stroke(p.x * w, p.y * h) }} />
    <div className="toy-foot"><small className="quiet">Draw in it</small><Button small onClick={smooth}><Eraser size={13} /> Smooth it</Button></div>
  </>
}
/** Pulls a rake with some teeth along a line. */
function rake(c: CanvasRenderingContext2D, line: { x: number; y: number }[], teeth: number) {
  const a = line[0]!, b = line.at(-1)!
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len
  c.lineCap = 'round'; c.lineJoin = 'round'
  const path = (off: number) => { c.beginPath(); line.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](p.x + nx * off, p.y + ny * off)); c.stroke() }
  if (teeth > 1) { c.strokeStyle = '#e8d7b4'; c.lineWidth = teeth * 6; path(0) }
  for (let i = 0; i < teeth; i++) { const off = (i - (teeth - 1) / 2) * 6; c.strokeStyle = 'rgba(120,88,48,.4)'; c.lineWidth = 1.7; path(off); c.strokeStyle = 'rgba(255,250,232,.8)'; c.lineWidth = 1.4; path(off + 1.7) }
}
