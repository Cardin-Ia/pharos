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

export const clay = (color: string, roughness = 0.62, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
export const useClay = (color: string, roughness?: number, metalness?: number) => useMemo(() => clay(color, roughness, metalness), [color, roughness, metalness])
export const lathe = (points: [number, number][], turns = 48) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), turns)
/** The same, but with a flowing outline instead of straight pieces. */
export const turned = (points: [number, number][], turns = 48) => new THREE.LatheGeometry(new THREE.SplineCurve(points.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(36).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), turns)
export const box = (w: number, h: number, d: number, r = 0.06) => new RoundedBoxGeometry(w, h, d, 3, r)

/** Light that is added to whatever is on the page behind the see-through canvas. */
export function Glow({ color, size, strength, position }: { color: string; size: number; strength: (p: Pose) => number; position: [number, number, number] }) {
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

const INK = new THREE.MeshStandardMaterial({ color: '#12181a', roughness: 0.22 })
const SPARK = new THREE.MeshBasicMaterial({ color: '#ffffff' })
/** Two button eyes that look at the pointer, blink, and close to sleep. */
export function Eyes({ gap, size = 0.085, position, white }: { gap: number; size?: number; position: [number, number, number]; white?: boolean }) {
  const pose = usePose()
  const both = useRef<THREE.Group>(null)
  const ball = useMemo(() => new THREE.MeshStandardMaterial({ color: '#fbfaf4', roughness: 0.35 }), [])
  useFrame(() => both.current?.children.forEach((e, i) => {
    const wide = 1 + 0.18 * pose.alarm + 0.1 * pose.hang
    e.scale.set(wide, Math.max(0.1, pose.eyes) * wide, 1)
    e.position.set((i ? gap : -gap) + (white ? 0 : pose.look.x * size * 0.35), white ? 0 : pose.look.y * size * 0.3, 0)
    const pupil = e.children[white ? 1 : 0]!
    // Shut eyes do not catch the light.
    pupil.children[1]!.visible = pose.eyes > 0.4
    if (white) pupil.position.set(pose.look.x * size * 0.38, pose.look.y * size * 0.34, size * 0.86)
  }))
  const dot = white ? size * 0.55 : size
  const pupil = <group><mesh material={INK} scale={[1, 1.18, 0.5]}><sphereGeometry args={[dot, 20, 16]} /></mesh><mesh material={SPARK} position={[dot * 0.32, dot * 0.45, dot * 0.5]}><sphereGeometry args={[dot * 0.26, 10, 8]} /></mesh></group>
  return <group ref={both} position={position}>{[0, 1].map((i) => <group key={i}>{white && <mesh material={ball}><sphereGeometry args={[size, 24, 18]} /></mesh>}{pupil}</group>)}</group>
}

/** A smile that opens when there is something to say. */
export function Mouth({ position, size = 0.09, color = '#12181a' }: { position: [number, number, number]; size?: number; color?: string }) {
  const pose = usePose()
  const smile = useRef<THREE.Mesh>(null)
  const open = useRef<THREE.Mesh>(null)
  const m = useClay(color, 0.4)
  const inside = useClay('#c4473f', 0.6)
  useFrame(() => {
    const said = Math.max(pose.joy, pose.alarm * (0.6 + 0.4 * Math.sin(pose.t * 17)), pose.mood === 'poked' ? 1 - Math.min(1, pose.age) : 0, pose.hang * 0.7)
    if (smile.current) smile.current.visible = said < 0.2 && pose.nap < 0.5
    if (open.current) { open.current.visible = said >= 0.2; open.current.scale.set(0.9 + 0.2 * pose.joy, 0.35 + 0.9 * said, 0.4) }
  })
  return (
    <group position={position}>
      <mesh ref={smile} material={m} rotation-z={Math.PI * 1.15}><torusGeometry args={[size, size * 0.17, 8, 20, Math.PI * 0.7]} /></mesh>
      <mesh ref={open} material={inside} position={[0, -size * 0.55, 0]}><sphereGeometry args={[size * 0.8, 18, 14]} /></mesh>
    </group>
  )
}

/** What it is holding tells you what sort of signal came in, before you have read a word. */
const THING: Record<NotifKind, 'letter' | 'clock' | 'coin' | 'star' | 'parcel' | 'cloud'> = { info: 'letter', mail: 'letter', deadline: 'clock', event: 'clock', focus: 'clock', money: 'coin', success: 'star', warning: 'parcel', code: 'parcel', system: 'parcel', weather: 'cloud' }

export function Held({ position }: { position: [number, number, number] }) {
  const pose = usePose()
  const all = useRef<THREE.Group>(null)
  const shake = useRef<THREE.Group>(null)
  const paper = useClay('#fffaf0', 0.8)
  const line = useClay('#d8c9a8', 0.8)
  const red = useClay('#e4413a', 0.5)
  const gold = useClay('#ffc23d', 0.3, 0.35)
  const card = useClay('#c99a63', 0.85)
  const cloud = useClay('#f4f9fb', 0.9)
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
