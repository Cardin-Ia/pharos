import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Arrival } from '../app/Arrivals'
import { useLook } from '../app/theme'
import { alone, pace, ratio } from '../backgrounds/pace'
import { heldBy } from '../core/notify'
import { platform } from '../platform'
import { useNotifs } from '../store/notifs'
import { settings, useSettings } from '../store/settings'
import { ui, useUi } from '../store/ui'
import { useArrivals } from '../ui/Beam'
import { BODY } from './bodies'
import { arrive, carry, celebrate, delivered, drop, lift, newBrain, nudge, poke, step, type Brain, type Room } from './brain'
import { BUDDIES } from './list'
import { newPose, PoseNow, usePose, type Pose } from './parts'

const near = (from: number, to: number, speed: number, dt: number) => from + (to - from) * Math.min(1, dt * speed)

/** Turns what the brain decided into how the body moves. */
function feel(pose: Pose, b: Brain, dt: number, calm: boolean, look: { x: number; y: number }) {
  const ease = (from: number, to: boolean | number, speed = 9) => (calm ? +to : near(from, +to, speed, dt))
  pose.dt = dt
  // With reduced motion the clock stands still, so nothing sways, flickers or bounces. Only the pose changes.
  if (!calm) pose.t += dt
  pose.mood = b.mood
  pose.age = calm ? 9 : b.age
  const moving = !calm && b.goal !== null
  pose.walking = ease(pose.walking, moving)
  if (moving) pose.stride += dt * (b.mood === 'urgent' ? 3.6 : 1.55)
  pose.carrying = ease(pose.carrying, !!b.carrying && b.mood !== 'celebrate', 7)
  pose.alarm = ease(pose.alarm, b.mood === 'urgent')
  pose.joy = ease(pose.joy, b.mood === 'celebrate')
  pose.nap = ease(pose.nap, b.mood === 'sleep', 2.5)
  pose.hang = ease(pose.hang, b.mood === 'dragged' || b.mood === 'fall', 12)
  pose.thud = b.thud
  const up = b.carrying ? 0.7 : 0
  pose.look.x = ease(pose.look.x, b.mood === 'sleep' ? 0 : look.x * (1 - up), 7)
  pose.look.y = ease(pose.look.y, b.mood === 'sleep' ? 0 : Math.max(up, look.y), 7)
  // Two sines that rarely meet make blinks that never feel like a metronome.
  const blink = Math.sin(pose.t * 1.31) + Math.sin(pose.t * 2.17 + 1) > 1.93
  pose.eyes = calm ? (b.mood === 'sleep' ? 0.08 : 1) : near(pose.eyes, b.mood === 'sleep' ? 0.08 : b.mood === 'celebrate' ? 0.25 : blink ? 0.06 : 1, blink ? 34 : 18, dt)
}

function Rig({ brain, still, children }: { brain: RefObject<Brain>; still: boolean; children: React.ReactNode }) {
  const pose = usePose()
  const { theme, low } = useLook()
  const { gl, scene } = useThree()
  const all = useRef<THREE.Group>(null)
  const shade = useRef<THREE.Mesh>(null)
  const dark = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { k: { value: 0.3 } }, vertexShader: `varying vec2 p; void main() { p = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `varying vec2 p; uniform float k; void main() { gl_FragColor = vec4(0.0, 0.02, 0.04, k * smoothstep(1.0, 0.1, length(p))); }` }), [])
  // A photo studio around it, which is where the reflections come from.
  useLayoutEffect(() => {
    const maker = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const light = maker.fromScene(room, 0.03)
    scene.environment = light.texture
    return () => { scene.environment = null; light.dispose(); room.dispose(); maker.dispose() }
  }, [gl, scene])
  useLayoutEffect(() => {
    gl.shadowMap.enabled = !low
    gl.shadowMap.type = THREE.PCFShadowMap
    all.current!.traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial) o.castShadow = o.receiveShadow = !low })
  }, [gl, low])
  useLayoutEffect(() => { scene.environmentIntensity = theme.dark ? 0.62 : 0.8 }, [scene, theme])
  useFrame(() => {
    const b = brain.current
    const g = all.current!
    const { t } = pose
    const start = still ? 0 : pose.mood === 'deliver' && pose.age < 0.55 ? Math.sin((pose.age / 0.55) * Math.PI) * 0.3 : 0
    const hop = Math.max(pose.joy * Math.abs(Math.sin(t * 6.6)) * 0.42, pose.alarm * Math.abs(Math.sin(t * 11)) * 0.17, start)
    const flat = Math.sin(Math.min(1, pose.thud) * Math.PI) * 0.24 + (pose.mood === 'poked' && !still ? Math.max(0, Math.sin(pose.age * 15)) * 0.13 * Math.max(0, 1 - pose.age * 1.4) : 0) + pose.nap * (0.04 + 0.02 * Math.sin(t * 1.5))
    const breath = 0.012 * Math.sin(t * 2.2) * (1 - pose.hang)
    g.position.y = hop
    g.scale.set(1 + flat * 0.5, 1 - flat + breath + pose.hang * 0.05, 1 + flat * 0.5)
    g.rotation.set(0, b.face * (0.6 + 0.45 * pose.walking), Math.sin(t * 5) * 0.12 * pose.hang + 0.05 * Math.sin(t * 13) * pose.alarm)
    const height = Math.min(1, b.y / 160 + hop * 0.8)
    dark.uniforms.k.value = 0.34 * (1 - height)
    shade.current!.scale.setScalar(1 - 0.35 * height)
  })
  return (
    <>
      <hemisphereLight args={['#ffffff', theme.dark ? '#28484f' : '#c3ccd0', theme.dark ? 0.55 : 0.8]} />
      <directionalLight position={[-3, 5.5, 5]} intensity={2.5} color="#fff6e8" castShadow={!low} shadow-mapSize={[1024, 1024]} shadow-camera-left={-1.9} shadow-camera-right={1.9} shadow-camera-top={2} shadow-camera-bottom={-2} shadow-camera-near={2} shadow-camera-far={12} shadow-radius={5} shadow-bias={-0.0005} shadow-normalBias={0.025} />
      <directionalLight position={[4, 2.5, -3.5]} intensity={2.6} color={theme.colors.accent} />
      <mesh ref={shade} material={dark} position={[0, 0.005, 0.05]} rotation-x={-Math.PI / 2}><planeGeometry args={[2, 1.5]} /></mesh>
      <group ref={all}>{children}</group>
    </>
  )
}

function Crank({ turn, least }: { turn: (dt: number) => void; least: () => number }) {
  const { advance, setDpr } = useThree()
  useEffect(() => {
    const fit = () => setDpr(Math.min(2, ratio() * 1.4))
    fit()
    return pace((s, dt) => { turn(dt); advance(s) }, fit, least)
  }, [advance, setDpr, turn, least])
  return null
}

/** The 3D part by itself. The theme sheet's portraits are pictures of this. */
export function Figure({ id, brain, pose, turn, least, still }: { id: keyof typeof BODY; brain: RefObject<Brain>; pose: Pose; turn: (dt: number) => void; least: () => number; still: boolean }) {
  const Body = BODY[id]
  return (
    <Canvas frameloop="never" gl={{ alpha: true, antialias: true, powerPreference: 'low-power', toneMapping: THREE.NeutralToneMapping }} camera={{ position: [0, 1.62, 6.2], fov: 31, near: 1, far: 20 }} onCreated={({ camera }) => camera.lookAt(0, 1.24, 0)} style={{ pointerEvents: 'none' }} tabIndex={-1}>
      <PoseNow value={pose}><Rig brain={brain} still={still}><Body /></Rig></PoseNow>
      <Crank turn={turn} least={least} />
    </Canvas>
  )
}

/** Lives along the bottom of the screen, brings new signals in person, and can be picked up. */
export default function Buddy() {
  const { id, size, x: home } = useSettings((s) => s.buddy)
  const { calm, low } = useLook()
  const cheers = useUi((s) => s.cheer)
  const unread = useNotifs((s) => s.list.filter((x) => !x.read && !x.dismissedAt && !x.snoozedUntil).length)
  const [list, close] = useArrivals(4)
  const [says, setSays] = useState<{ text: string; n: number } | null>(null)
  const who = BUDDIES.find((b) => b.id === id)!
  const box = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const span = () => Math.round((innerWidth < 700 ? 150 : 200) * size)
  const pose = useMemo(newPose, [])
  const brain = useRef<Brain>(null!)
  brain.current ??= newBrain(home, Math.max(0, innerWidth - span()))
  const pointer = useRef({ x: innerWidth / 2, y: innerHeight / 2 })
  const room = useRef<Room>({ width: 0, calm, rest: false, rand: Math.random })
  const top = list[0]

  const look = useCallback(() => {
    const s = span()
    Object.assign(room.current, { width: Math.max(0, innerWidth - s), calm })
    return s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, size])

  const turn = useCallback((dt: number) => {
    const b = brain.current
    const s = look()
    step(b, dt, room.current)
    const cx = b.x + s / 2
    const cy = innerHeight - b.y - s * 0.55
    feel(pose, b, dt, calm, { x: Math.max(-1, Math.min(1, (pointer.current.x - cx) / 420)), y: Math.max(-1, Math.min(1, (cy - pointer.current.y) / 420)) })
    const el = box.current
    if (!el) return
    el.style.transform = `translate3d(${b.x.toFixed(1)}px, ${(-b.y).toFixed(1)}px, 0)`
    el.dataset.mood = b.mood
    const c = card.current
    if (c) {
      const w = c.offsetWidth
      const left = Math.max(12, Math.min(innerWidth - w - 12, cx - w / 2))
      c.style.left = `${left - b.x}px`
      c.style.setProperty('--tip', `${Math.max(22, Math.min(w - 22, cx - left))}px`)
    }
  }, [calm, look, pose])
  const least = useCallback(() => {
    const { mood } = brain.current
    return calm ? 200 : Math.max(low ? 60 : 0, mood === 'sleep' ? 120 : mood === 'idle' ? 30 : 0)
  }, [calm, low])
  useLayoutEffect(() => { turn(0) }, [turn])

  // Resting is looked up now and then, since quiet hours start by themselves.
  useEffect(() => {
    const check = () => { const s = settings(); room.current.rest = alone() > 240_000 || !!heldBy({ priority: 'normal' }, s, new Date()) }
    check()
    const timer = setInterval(check, 5000)
    const move = (e: globalThis.PointerEvent) => { pointer.current = { x: e.clientX, y: e.clientY } }
    addEventListener('pointermove', move, { passive: true })
    return () => { clearInterval(timer); removeEventListener('pointermove', move) }
  }, [])

  const shown = useRef<string | null>(null)
  useEffect(() => {
    if (top && top.id !== shown.current) { look(); pose.kind = top.kind; arrive(brain.current, top.priority, room.current); setSays(null) }
    if (!top && shown.current) delivered(brain.current, room.current)
    shown.current = top?.id ?? null
  }, [top, look, pose])

  const say = useCallback((text: string) => setSays((s) => ({ text, n: (s?.n ?? 0) + 1 })), [])
  useEffect(() => { if (!says) return; const t = setTimeout(() => setSays(null), 3600); return () => clearTimeout(t) }, [says])
  const cheered = useRef(cheers)
  useEffect(() => { if (cheers === cheered.current) return; cheered.current = cheers; celebrate(brain.current); say(who.done) }, [cheers, say, who])
  const known = useRef(id)
  useEffect(() => { if (known.current === id) return; known.current = id; celebrate(brain.current); say(who.hello) }, [id, say, who])

  const save = () => useSettings.getState().set({ buddy: { ...settings().buddy, x: brain.current.home } })
  const grab = useRef<{ x: number; y: number; dx: number; dy: number; up: boolean } | null>(null)
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const b = brain.current
    grab.current = { x: e.clientX, y: e.clientY, dx: e.clientX - b.x, dy: innerHeight - e.clientY - b.y, up: false }
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    if (!g.up && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 6) { g.up = true; lift(brain.current); setSays(null) }
    if (g.up) carry(brain.current, e.clientX - g.dx, innerHeight - e.clientY - g.dy, room.current)
  }
  const up = () => {
    const g = grab.current
    grab.current = null
    if (g?.up) { drop(brain.current, room.current); save() }
  }
  const hello = () => { poke(brain.current); if (!top) say(who.hello) }
  const dragged = useRef(false)
  const key = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowLeft' ? -24 : e.key === 'ArrowRight' ? 24 : 0
    if (!by) return
    e.preventDefault(); nudge(brain.current, by, room.current); save()
  }
  const solid = platform.role === 'buddy' ? { onPointerEnter: () => platform.solid(true), onPointerLeave: () => { if (!grab.current) platform.solid(false) } } : {}
  const s = span()
  return (
    <div ref={box} className="buddy" style={{ width: s, height: s, '--buddy': who.color } as React.CSSProperties}>
      <Figure key={id} id={id} brain={brain} pose={pose} turn={turn} least={least} still={calm} />
      <i className="zzz" aria-hidden><b>z</b><b>z</b><b>z</b></i>
      <button type="button" className="buddy-touch" aria-label={`${who.name}, ${who.what}. Press to say hello, arrow keys to move.`} onPointerDown={(e) => { dragged.current = false; down(e) }} onPointerMove={(e) => { move(e); if (grab.current?.up) dragged.current = true }} onPointerUp={up} onPointerCancel={up} onClick={() => { if (!dragged.current) hello(); dragged.current = false }} onKeyDown={key} {...solid} />
      <div ref={card} className={top ? 'buddy-card' : 'buddy-card small'} aria-live="polite" {...solid}>
        <AnimatePresence mode="wait" initial={false}>
          {top ? (
            <motion.div key={top.id} className="brought" initial={{ opacity: 0, y: 34, scale: 0.5 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.86, transition: { duration: 0.13 } }} transition={{ type: 'spring', stiffness: 420, damping: 26, delay: 0.16 }}>
              <Arrival n={top} done={() => close(top.id)} />
              {list.length > 1 && <button type="button" className="more-waiting" onClick={() => ui({ sheet: 'signals' })}>{list.length - 1} more</button>}
            </motion.div>
          ) : says && (
            <motion.div key={says.n} className="says" initial={{ opacity: 0, y: 12, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ type: 'spring', stiffness: 460, damping: 26 }}>
              {says.text}{unread > 0 && platform.role !== 'buddy' && <button type="button" onClick={() => { setSays(null); ui({ sheet: 'signals' }) }}>{unread} unread</button>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
