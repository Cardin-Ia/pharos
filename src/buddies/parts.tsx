import { useFrame } from '@react-three/fiber'
import { createContext, useContext, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { NotifKind } from '../core/types'
import type { Mood } from './brain'

/** Everything a body needs to know for this frame. One object that changes in place, so nothing re-renders. */
export interface Pose {
  t: number
  dt: number
  mood: Mood
  age: number
  /** Each eases between 0 and 1. */
  walking: number
  carrying: number
  alarm: number
  joy: number
  nap: number
  hang: number
  shy: number
  /** Which foot is forward, in turns. */
  stride: number
  look: { x: number; y: number }
  /** 1 open, 0 shut. */
  eyes: number
  thud: number
  kind: NotifKind
}
export const newPose = (): Pose => ({ t: 0, dt: 0.016, mood: 'idle', age: 0, walking: 0, carrying: 0, alarm: 0, joy: 0, nap: 0, hang: 0, shy: 0, stride: 0, look: { x: 0, y: 0 }, eyes: 1, thud: 0, kind: 'info' })
export const PoseNow = createContext<Pose>(newPose())
export const usePose = () => useContext(PoseNow)

/** Smooth, lightly lacquered, like a good toy. */
export const clay = (color: string, roughness = 0.46, metalness = 0, coat = 0.55) => new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: coat, clearcoatRoughness: 0.28 })
export const useClay = (color: string, roughness?: number, metalness?: number, coat?: number) => useMemo(() => clay(color, roughness, metalness, coat), [color, roughness, metalness, coat])
export const lathe = (points: [number, number][], turns = 56) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), turns)
/** The same, but with a flowing outline instead of straight pieces. */
export const turned = (points: [number, number][], turns = 56) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(48).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), turns)
export const box = (w: number, h: number, d: number, r = 0.06) => new RoundedBoxGeometry(w, h, d, 4, r)

type P3 = [number, number, number]
/** A tube along a curve that gets thinner towards a round end. Arms, legs, claws and beaks are all one of these. */
export function horn(points: P3[], from: number, to: number, power = 1, sides = 18, rings = 34): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
  // More rings near the ends, where the rounding happens.
  const bend = (t: number) => t + (0.5 - 0.5 * Math.cos(Math.PI * t) - t) * 0.92
  const point = curve.getPointAt.bind(curve), tangent = curve.getTangentAt.bind(curve)
  curve.getPointAt = (t, o) => point(bend(t), o)
  curve.getTangentAt = (t, o) => tangent(bend(t), o)
  const g = new THREE.TubeGeometry(curve, rings, 1, sides, false)
  const pos = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i <= rings; i++) {
    const t = bend(i / rings)
    curve.getPointAt(i / rings, c)
    // Both ends close in a half circle.
    const cap = Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.88) / 0.12) ** 2)) * Math.sqrt(Math.max(0, 1 - Math.max(0, (0.06 - t) / 0.06) ** 2))
    const r = (from + (to - from) * t ** power) * cap
    for (let j = 0; j <= sides; j++) {
      const n = i * (sides + 1) + j
      v.fromBufferAttribute(pos, n).sub(c).multiplyScalar(r).add(c)
      pos.setXYZ(n, v.x, v.y, v.z)
    }
  }
  g.computeVertexNormals()
  return g
}
/** A flat, swept shape with a dark tip, hanging down from its own top. Wings and tails. */
export function feather(wide: number, long: number, thick: number, sweep: number, color: string, tip: string, from = 0.74): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 30, 56)
  const pos = g.attributes.position as THREE.BufferAttribute
  const colors = new Float32Array(pos.count * 3)
  const a = new THREE.Color(color), b = new THREE.Color(tip), c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const t = (1 - pos.getY(i)) / 2
    const slim = 1 - 0.55 * t ** 1.6
    pos.setXYZ(i, pos.getX(i) * thick * slim, -t * long, pos.getZ(i) * wide * slim - sweep * t * t)
    c.copy(a).lerp(b, THREE.MathUtils.smoothstep(t + 0.05 * pos.getZ(i) / wide, from - 0.015, from + 0.015)).toArray(colors, i * 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

/** Light that is added to whatever is on the page behind the see-through canvas. */
export function Glow({ color, size, strength, position }: { color: string; size: number; strength: (p: Pose) => number; position: P3 }) {
  const pose = usePose()
  const m = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color().setStyle(color, THREE.LinearSRGBColorSpace) }, k: { value: 0 } }, transparent: true, depthWrite: false, premultipliedAlpha: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `varying vec2 p; void main() { p = uv * 2.0 - 1.0; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 p; uniform vec3 color; uniform float k; void main() { float d = length(p); gl_FragColor = vec4(color * k * (exp(-d * 4.2) * 0.8 + exp(-d * d * 26.0) * 0.4) * smoothstep(1.0, 0.55, d), 1.0); }`,
  }), [color])
  useFrame(() => { m.uniforms.k.value = strength(pose) })
  return <mesh material={m} position={position} renderOrder={5}><planeGeometry args={[size, size]} /></mesh>
}

/** A spot on a round body: how wide the body is there, how far to the side, how high, and how much it leans back. */
interface Spot { r: number; x?: number; y: number; tilt?: number }
function put(o: THREE.Object3D, { r, x = 0, y, tilt = 0 }: Spot, out = 0) {
  const turn = Math.asin(Math.max(-0.95, Math.min(0.95, x / r)))
  o.rotation.set(-tilt, turn, 0, 'YXZ')
  o.position.set(Math.sin(turn) * (r + out), y, Math.cos(turn) * (r + out))
}

const FLAT = `varying vec2 p; void main() { p = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
/** The eye draws its own two highlights, so they stay sharp at any size and sit on the same side in both eyes. */
const eyeball = () => new THREE.ShaderMaterial({
  vertexShader: `varying vec3 q, n; void main() { q = position; n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec3 q, n; void main() {
    vec3 c = mix(vec3(0.055, 0.075, 0.085), vec3(0.17, 0.27, 0.31), smoothstep(-0.1, -0.95, q.y) * smoothstep(0.1, 0.7, n.z));
    float w = fwidth(q.x) * 1.2;
    c = mix(c, vec3(1.0), smoothstep(0.31 + w, 0.31 - w, length((q.xy - vec2(-0.3, 0.42)) * vec2(1.0, 0.86))));
    c = mix(c, vec3(1.0), 0.85 * smoothstep(0.13 + w, 0.13 - w, length(q.xy - vec2(0.34, -0.36))));
    gl_FragColor = vec4(c, 1.0); }`,
})
const INK = '#12181a'
const arc = (size: number) => horn(Array.from({ length: 9 }, (_, i): P3 => { const a = Math.PI * (0.08 + 0.84 * (i / 8)); return [Math.cos(a) * size, Math.sin(a) * size * 0.86 - size * 0.4, 0] }), size * 0.17, size * 0.17, 1, 10, 24)

/** Two glossy eyes that follow the pointer, blink, curve up in joy and rest in sleep. `lid` makes them eyes on stalks. */
export function Eyes({ at, size = 0.1, lid }: { at: Spot; size?: number; lid?: string }) {
  const pose = usePose()
  const both = useRef<THREE.Group>(null)
  const dark = useMemo(eyeball, [])
  const line = useClay(INK, 0.35, 0, 0.8)
  const white = useClay('#fdfcf7', 0.25, 0, 1)
  const skin = useClay(lid ?? INK)
  const curve = useMemo(() => arc(size * (lid ? 0.62 : 0.8)), [size, lid])
  useFrame(() => both.current?.children.forEach((e, i) => {
    const side = i ? 1 : -1
    const wide = 1 + 0.14 * pose.alarm + 0.1 * pose.hang
    const { x = 0 } = at
    if (lid) { e.position.set(side * x, at.y, at.r); e.rotation.set(0, side * 0.12, 0) } else put(e, { ...at, x: side * x + pose.look.x * size * 0.3, y: at.y + pose.look.y * size * 0.26 })
    const [ball, shut, cap] = e.children as [THREE.Object3D, THREE.Object3D, THREE.Object3D]
    const closed = pose.eyes < 0.4 && (pose.joy > 0.4 || pose.nap > 0.4)
    shut.visible = closed
    shut.rotation.z = pose.nap > pose.joy ? Math.PI : 0
    if (lid) {
      const [, pupil] = ball.children as [THREE.Object3D, THREE.Object3D]
      ball.scale.setScalar(wide)
      pupil.position.set(pose.look.x * size * 0.4, pose.look.y * size * 0.36, size * 0.62)
      cap.rotation.x = -0.75 + 2.2 * (1 - pose.eyes)
      cap.scale.setScalar(wide)
    } else { ball.visible = !closed; ball.scale.set(wide, Math.max(0.1, pose.eyes) * wide, 1) }
  }))
  return (
    <group ref={both}>{[0, 1].map((i) => (
      <group key={i}>
        {lid
          ? <group><mesh material={white}><sphereGeometry args={[size, 32, 24]} /></mesh><mesh material={dark} scale={[size * 0.6, size * 0.7, size * 0.42]}><sphereGeometry args={[1, 28, 20]} /></mesh></group>
          : <group><mesh material={dark} scale={[size * 0.86, size * 1.12, size * 0.4]}><sphereGeometry args={[1, 32, 24]} /></mesh></group>}
        <mesh geometry={curve} material={line} position={[0, 0, lid ? size * 1.04 : size * 0.06]} />
        {lid ? <mesh material={skin}><sphereGeometry args={[size * 1.07, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh> : <group />}
      </group>
    ))}</group>
  )
}

/** Two soft spots of colour. */
export function Cheeks({ at, size = 0.1, color = '#ff6f55', strength = 0.5 }: { at: Spot; size?: number; color?: string; strength?: number }) {
  const pose = usePose()
  const both = useRef<THREE.Group>(null)
  const m = useMemo(() => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { color: { value: new THREE.Color().setStyle(color, THREE.LinearSRGBColorSpace) }, k: { value: 0 } }, vertexShader: FLAT, fragmentShader: `varying vec2 p; uniform vec3 color; uniform float k; void main() { gl_FragColor = vec4(color, k * smoothstep(1.0, 0.15, length(p))); }` }), [color])
  useFrame(() => { m.uniforms.k.value = strength * (1 + 0.5 * pose.joy); both.current?.children.forEach((c, i) => put(c, { ...at, x: (i ? 1 : -1) * (at.x ?? 0) }, 0.012)) })
  return <group ref={both}>{[0, 1].map((i) => <mesh key={i} material={m} renderOrder={1}><planeGeometry args={[size * 2.3, size * 1.7]} /></mesh>)}</group>
}

/** A smile that opens when there is something to say. */
export function Mouth({ at, size = 0.09 }: { at: Spot; size?: number }) {
  const pose = usePose()
  const all = useRef<THREE.Group>(null)
  const smile = useRef<THREE.Mesh>(null)
  const open = useRef<THREE.Mesh>(null)
  const m = useClay(INK, 0.35, 0, 0.8)
  const geo = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(-0.92, 0.12).quadraticCurveTo(-1.04, 0.3, -0.8, 0.3).quadraticCurveTo(0, 0.12, 0.8, 0.3).quadraticCurveTo(1.04, 0.3, 0.92, 0.12).bezierCurveTo(0.8, -1.25, -0.8, -1.25, -0.92, 0.12)
    return { smile: arc(size).rotateZ(Math.PI), open: new THREE.ShapeGeometry(s, 20) }
  }, [size])
  const inside = useMemo(() => new THREE.ShaderMaterial({ vertexShader: `varying vec2 q; void main() { q = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: `varying vec2 q; void main() { float d = length((q - vec2(0.0, -1.02)) * vec2(0.9, 1.0)); gl_FragColor = vec4(mix(vec3(0.95, 0.42, 0.4), vec3(0.32, 0.08, 0.11), smoothstep(0.55, 0.6, d)), 1.0); }` }), [])
  useFrame(() => {
    const said = Math.max(pose.joy, pose.alarm * (0.6 + 0.4 * Math.sin(pose.t * 17)), pose.mood === 'poked' ? 1 - Math.min(1, pose.age) : 0, pose.hang * 0.7)
    if (all.current) put(all.current, { ...at, x: (at.x ?? 0) + pose.look.x * size * 0.2 }, 0.014)
    if (smile.current) { smile.current.visible = said < 0.2; smile.current.scale.set(1 - 0.45 * pose.nap, 1 - 0.55 * pose.nap, 0.6) }
    if (open.current) { open.current.visible = said >= 0.2; open.current.scale.set(size * (0.85 + 0.3 * pose.joy - 0.25 * pose.alarm), size * (0.35 + 0.8 * said), 1) }
  })
  return <group ref={all}><mesh ref={smile} geometry={geo.smile} material={m} /><mesh ref={open} geometry={geo.open} material={inside} position={[0, 0.01, 0]} /></group>
}

/** What it is holding tells you what sort of signal came in, before you have read a word. */
const THING: Record<NotifKind, 'letter' | 'clock' | 'coin' | 'star' | 'parcel' | 'cloud'> = { info: 'letter', mail: 'letter', deadline: 'clock', event: 'clock', focus: 'clock', money: 'coin', success: 'star', warning: 'parcel', code: 'parcel', system: 'parcel', weather: 'cloud' }

export function Held({ position }: { position: [number, number, number] }) {
  const pose = usePose()
  const all = useRef<THREE.Group>(null)
  const shake = useRef<THREE.Group>(null)
  const paper = useClay('#fffaf0', 0.7, 0, 0.1)
  const line = useClay('#e9dcc0', 0.7, 0, 0.1)
  const red = useClay('#ea4a3f', 0.4)
  const gold = useClay('#ffc23d', 0.26, 0.3)
  const card = useClay('#d2a36b', 0.75, 0, 0.1)
  const cloud = useClay('#f7fbfd', 0.6, 0, 0.3)
  const dark = useClay('#1c2a33', 0.5)
  const star = useMemo(() => {
    const s = new THREE.Shape()
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 0.13 : 0.28; const a = (i / 10) * Math.PI * 2 + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r) }
    s.closePath()
    return new THREE.ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }).center()
  }, [])
  const flap = useMemo(() => new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-0.29, 0.2), new THREE.Vector2(0.29, 0.2), new THREE.Vector2(0, -0.04)]), { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2 }), [])
  const hand = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const g = all.current!
    g.visible = pose.carrying > 0.02
    // Overshoots a little on the way in, like something held up in triumph.
    const k = pose.carrying
    g.scale.setScalar(Math.max(0.001, k + 0.25 * Math.sin(Math.min(1, k) * Math.PI)))
    shake.current!.rotation.set(0.1, 0.35 * Math.sin(pose.t * 1.6), 0.14 * Math.sin(pose.t * 2.1) + pose.alarm * 0.5 * Math.sin(pose.t * 34))
    shake.current!.position.y = 0.04 * Math.sin(pose.t * 2.6)
    if (hand.current) hand.current.rotation.z = -pose.t * 1.5
    const what = THING[pose.kind]
    for (const c of shake.current!.children) c.visible = c.name === what
  })
  return (
    <group ref={all} position={position}><group ref={shake}>
      <group name="letter"><mesh material={paper} geometry={useMemo(() => box(0.64, 0.44, 0.06, 0.03), [])} /><mesh material={line} geometry={flap} position={[0, 0, 0.028]} /><mesh material={red} position={[0, 0, 0.06]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.055, 0.055, 0.03, 18]} /></mesh></group>
      <group name="clock"><mesh material={red} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.29, 0.29, 0.13, 32]} /></mesh><mesh material={paper} position={[0, 0, 0.055]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.235, 0.235, 0.04, 32]} /></mesh>{[-1, 1].map((s) => <mesh key={s} material={gold} position={[s * 0.19, 0.27, 0]}><sphereGeometry args={[0.095, 16, 10, 0, Math.PI * 2, 0, Math.PI / 1.7]} /></mesh>)}<mesh material={dark} position={[0, 0.06, 0.085]}><boxGeometry args={[0.03, 0.14, 0.015]} /></mesh><group position={[0, 0, 0.09]}><mesh ref={hand} material={dark}><boxGeometry args={[0.022, 0.36, 0.015]} /></mesh></group></group>
      <group name="coin"><mesh material={gold} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.28, 0.28, 0.08, 40]} /></mesh><mesh material={gold} position={[0, 0, 0.045]}><torusGeometry args={[0.225, 0.022, 10, 40]} /></mesh><mesh material={gold} position={[0, 0, 0.05]}><boxGeometry args={[0.055, 0.22, 0.03]} /></mesh></group>
      <group name="star"><mesh material={gold} geometry={star} /></group>
      <group name="parcel"><mesh material={card} geometry={useMemo(() => box(0.5, 0.4, 0.4, 0.04), [])} /><mesh material={red}><boxGeometry args={[0.09, 0.415, 0.415]} /></mesh><mesh material={red}><boxGeometry args={[0.515, 0.415, 0.08]} /></mesh></group>
      <group name="cloud">{[[0, 0, 0.2], [-0.2, -0.05, 0.14], [0.21, -0.05, 0.15], [0.08, 0.12, 0.15]].map(([x, y, r], i) => <mesh key={i} material={cloud} position={[x, y, 0]}><sphereGeometry args={[r, 20, 16]} /></mesh>)}</group>
    </group></group>
  )
}
