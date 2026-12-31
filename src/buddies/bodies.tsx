import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import { MATES } from './mates'
import * as THREE from 'three'
import type { BuddyId } from '../store/settings'
import { box, Cheeks, clay, Eyes, feather, Feet, Glow, Held, horn, lathe, lifted, Mouth, turned, useClay, usePose } from './parts'
import { yawn } from './pose'
import { HandKit, HeadKit, Pennant, reach, type Reach } from './props'

const sin = Math.sin
const beat = (t: number) => Math.abs(sin(t * 5.4))
const step = (stride: number, side: number) => sin(stride * Math.PI * 2 + (side > 0 ? 0 : Math.PI))

/* ---------- Wick, a lamp ---------- */
const WICK: Reach['to'] = {
  point: (p, s) => (p.dir === s ? [s * 0.92, 0.3, 0.26] : null),
  think: (_, s) => (s > 0 ? [0.16, 0.44, 0.78] : null), read: (_, s) => [s * 0.34, 0.24, 0.86], worry: (_, s) => [s * 0.44, 0.56, 0.62], shiver: (_, s) => [s * 0.2, 0.3, 0.72],
  peek: (_, s) => [s * 0.42, 0.34, 0.74], sit: (_, s) => [s * 0.7, 0.05, 0.2], umbrella: (_, s) => (s > 0 ? [0.84, 0.32, 0.34] : null), sulk: (_, s) => [s * -0.06, 0.28 + s * 0.05, 0.74], sleepy: (_, s) => (s > 0 ? [0.12, 0.5, 0.84] : null),
  typing: (p, s) => [s * 0.22, 0.3 + 0.06 * sin(p.t * 14 + (s > 0 ? 0 : Math.PI)), 0.84],
  hammer: (p, s) => (s > 0 ? [0.76, 0.55 + 0.26 * Math.max(-0.5, sin(p.t * 7)), 0.7] : [s * 0.28, 0.26, 0.72]),
  draw: (p, s) => (s > 0 ? [0.12 + 0.14 * sin(p.t * 6), 0.42 + 0.08 * Math.cos(p.t * 4.5), 0.86] : [-0.28, 0.38, 0.82]),
  polish: (p, s) => (s > 0 ? [0.14 + 0.06 * Math.cos(p.t * 7.5), 0.52 + 0.06 * sin(p.t * 7.5), 0.86] : [-0.18, 0.52, 0.82]),
  crawl: (p, s) => [s * 0.34, 0.08 + 0.08 * Math.max(0, sin(p.t * 6.5 + (s > 0 ? Math.PI : 0))), 0.65 + 0.18 * sin(p.t * 6.5 + (s > 0 ? Math.PI : 0))],
  sleepwalk: (_, s) => [s * 0.24, 0.44, 0.9],
  embarrassed: (p, s) => [s * 0.26, 0.56 + 0.04 * sin(p.t * 4.2 + s), 0.72],
  proud: (_, s) => [s * 0.66, 0.24, 0.22],
  confused: (p, s) => (s > 0 ? [0.36, 1.06 + 0.05 * sin(p.t * 5.5), 0.4] : [-0.74, 0.42, 0.34]),
  suspicious: (_, s) => (s > 0 ? [0.22, 0.88, 0.76] : [-0.34, 0.28, 0.6]),
  wakeup: (p, s) => [s * 0.56, 0.78 + 0.3 * sin(Math.min(1, p.since / 2.2) * Math.PI), 0.24],
  snore: (p, s) => [s * 0.48, 0.18 + 0.04 * sin(p.t * 2.4), 0.38],
  gaming: (p, s) => [s * 0.24, 0.36 + 0.03 * sin(p.t * 14 + (s > 0 ? 0 : Math.PI)), 0.86],
}
function Wick() {
  const pose = usePose()
  const brass = useClay('#e8ab45', 0.24, 0.55, 0.6)
  const teal = useClay('#1f5f66', 0.36, 0.05, 0.9)
  const handle = useRef<THREE.Group>(null)
  const trunk = useRef<THREE.Group>(null)
  const fingers = [useRef<THREE.Mesh>(null), useRef<THREE.Mesh>(null)]
  const arms = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  // Frosted glass, lit from inside. The flame is part of the glass, so it always sits behind the face and never cuts through it.
  const glass = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, warm: { value: 1 } },
    vertexShader: `varying vec3 n, v; varying vec2 q; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vec4 c = modelViewMatrix * vec4(0.0, 0.46, 0.0, 1.0); q = p.xy - c.xy; n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 n, v; varying vec2 q; uniform float t, warm; void main() {
      vec3 N = normalize(n), V = normalize(v);
      float f = max(dot(N, V), 0.0);
      vec3 c = mix(vec3(0.9, 0.42, 0.1), vec3(1.0, 0.72, 0.32), smoothstep(0.1, 0.85, f));
      c = mix(c, vec3(1.0, 0.84, 0.5), 0.6 * exp(-dot(q, q) * 5.0));
      float h = (q.y + 0.27) / (0.56 + 0.1 * warm);
      float w = 0.4 * sqrt(max(h, 0.0)) * pow(max(1.0 - h, 0.0), 1.15);
      float d = abs(q.x + 0.03 * h * sin(t * 6.0 + h * 4.0)) - w;
      c = mix(c, vec3(1.0, 0.975, 0.86), 0.92 * smoothstep(0.045, -0.05, d) * smoothstep(-0.02, 0.06, h) * step(h, 1.0));
      c *= mix(0.5, 1.0, clamp(warm, 0.0, 1.0)) + 0.06 * max(warm - 1.0, 0.0);
      c += vec3(1.0, 0.8, 0.5) * pow(1.0 - f, 3.0) * 0.4;
      vec3 r = reflect(-V, N);
      vec2 m = r.xy / (1.0 + max(r.z, -0.9)) - vec2(-0.4, 0.4);
      float s = length(vec2(m.x * 0.76 - m.y * 0.65, m.x * 0.65 + m.y * 0.76) * vec2(3.4, 7.5));
      c = mix(c, vec3(1.0, 0.99, 0.95), 0.9 * smoothstep(1.0, 0.72, s));
      gl_FragColor = vec4(c, 1.0); }`,
  }), [])
  const geo = useMemo(() => ({
    base: turned([[0, 0], [0.4, 0], [0.53, 0.05], [0.56, 0.14], [0.47, 0.22], [0.44, 0.31], [0, 0.31]]),
    glass: turned([[0.4, 0], [0.6, 0.14], [0.69, 0.4], [0.64, 0.66], [0.49, 0.84], [0.4, 0.91]], 72),
    cap: turned([[0.5, 0], [0.53, 0.04], [0.44, 0.13], [0.24, 0.24], [0.155, 0.33], [0.185, 0.39], [0.12, 0.47], [0, 0.49]]),
    bail: new THREE.TorusGeometry(0.56, 0.03, 14, 60, Math.PI).scale(1, 1.18, 1),
    boot: box(0.31, 0.21, 0.42, 0.1),
    leg: horn([[0, 0.38, 0], [0, 0.24, 0], [0, 0.1, 0]], 0.062, 0.062),
    fingers: [-1, 1].map((s) => horn([[0, 0, 0], [s * 0.07, -0.09, 0.035], [s * 0.14, -0.18, 0.07]], 0.052, 0.042, 1, 12, 16)),
    arms: [-1, 1].map((s) => horn([[0, 0, 0], [s * 0.15, -0.07, 0.04], [s * 0.21, -0.23, 0.1]], 0.05, 0.05)),
  }), [])
  useFrame(() => {
    const bright = 1 + 0.5 * pose.alarm + 0.45 * Math.max(pose.joy, pose.do.twirl, pose.do.dance, pose.do.toss) - 0.7 * pose.nap - 0.3 * pose.do.sleepy - 0.15 * pose.do.sulk + 0.2 * pose.do.read
    if (trunk.current) trunk.current.position.y = 0.36 - 0.33 * pose.do.sit
    glass.uniforms.t.value = pose.t
    glass.uniforms.warm.value = bright * (1 + 0.03 * sin(pose.t * 9))
    if (handle.current) handle.current.rotation.x = 0.4 * sin(pose.t * 6.5) * Math.max(pose.walking, pose.hang, pose.alarm) - 0.32
    arms.forEach((a, i) => {
      const side = i ? 1 : -1
      const up = Math.max(pose.joy * (2.2 + 0.35 * sin(pose.t * 14 + i)), pose.alarm * (2 + 0.5 * sin(pose.t * 20 + i * 2)), pose.hang * (1.9 + 0.3 * sin(pose.t * 9 + i)), side > 0 ? pose.carrying * 1.45 : 0, lifted(pose, side) * 1.5)
      a.current?.rotation.set(step(pose.stride, -side) * 0.6 * pose.walking, 0, side * (0.1 + 0.04 * sin(pose.t * 2) + up))
      reach(a.current, pose, { shoulder: [side * 0.5, 0.2, 0.08], hand: [side * 0.215, -0.26, 0.11], side, to: WICK })
      // The glass bulges out right above the shoulder, so a raised arm needs some room or the hand would vanish in it.
      const high = lifted(pose, side)
      if (a.current) { a.current.position.x += side * 0.11 * high; a.current.position.y += 0.14 * high; a.current.position.z += 0.1 * high }
      fingers[i]!.current?.scale.setScalar(Math.max(0.001, pose.dir === side || (!pose.dir && side > 0) ? pose.do.point : 0))
    })
  })
  return (
    <group>
      <Feet gap={0.22}><mesh material={teal} geometry={geo.boot} position={[0, 0.105, 0.06]} /><mesh material={brass} geometry={geo.leg} /></Feet>
      <group ref={trunk} position={[0, 0.36, 0]}>
        <mesh geometry={geo.base} material={teal} />
        <mesh material={brass} position={[0, 0.31, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.45, 0.042, 14, 60]} /></mesh>
        <mesh name="glass" geometry={geo.glass} material={glass} position={[0, 0.31, 0]} />
        <Eyes at={{ r: 0.68, x: 0.21, y: 0.76, tilt: 0.02 }} size={0.105} />
        <Cheeks at={{ r: 0.675, x: 0.36, y: 0.6 }} size={0.1} color="#ff5b2e" strength={0.42} />
        <Mouth at={{ r: 0.675, y: 0.62 }} size={0.08} />
        <mesh geometry={geo.cap} material={teal} position={[0, 1.22, 0]} />
        <mesh material={brass} position={[0, 1.225, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.49, 0.042, 14, 60]} /></mesh>
        <group ref={handle} position={[0, 1.24, 0]}><mesh geometry={geo.bail} material={brass} />{[-1, 1].map((s) => <mesh key={s} material={brass} position={[s * 0.56, 0, 0]}><sphereGeometry args={[0.055, 18, 14]} /></mesh>)}</group>
        {arms.map((r, i) => { const s = i ? 1 : -1; return <group key={i} ref={r} position={[s * 0.5, 0.2, 0.08]}><mesh material={brass} geometry={geo.arms[i]} /><mesh material={teal} position={[s * 0.215, -0.26, 0.11]}><sphereGeometry args={[0.115, 24, 18]} /></mesh><mesh ref={fingers[i]} geometry={geo.fingers[i]} material={teal} position={[s * 0.215, -0.26, 0.11]} scale={0.001} /></group> })}
        <HeadKit top={[0, 1.4, 0]} r={0.37} ears={[0.74, 1.08, 0.2]} ear={[0, 0.71, 0]} side={0.6} />
      </group>
      <HandKit book={[0, 0.72, 0.98]} pole={[0.86, 0.66, 0.36]} star={[0.8, 1.1, 0.5]} />
      <Glow color="#ffb347" size={3.4} position={[0, 1.12, 0.2]} strength={(p) => (0.46 + 0.04 * sin(p.t * 8)) * (1 + 0.9 * p.alarm + 0.8 * p.joy - 0.75 * p.nap - 0.35 * p.do.sleepy)} />
      <Held position={[0.98, 1.28, 0.3]} />
    </group>
  )
}

/* ---------- Gus, a gull ---------- */
const GUS: Reach['to'] = {
  think: (_, s) => (s > 0 ? [0.14, 1.1, 0.74] : null), read: (_, s) => [s * 0.36, 0.62, 0.92], worry: (_, s) => [s * 0.5, 1.42, 0.5], shiver: (_, s) => [s * -0.04, 0.55 + s * 0.05, 0.76],
  peek: (_, s) => [s * 0.5, 0.36, 0.8], umbrella: (_, s) => (s > 0 ? [0.98, 0.52, 0.5] : null), sulk: (_, s) => [s * -0.12, 0.56 + s * 0.06, 0.76], sleepy: (_, s) => (s > 0 ? [0.16, 1.2, 0.8] : null),
  typing: (p, s) => [s * 0.24, 0.68 + 0.06 * sin(p.t * 14 + (s > 0 ? 0 : Math.PI)), 0.86],
  hammer: (p, s) => (s > 0 ? [0.84, 0.95 + 0.26 * Math.max(-0.5, sin(p.t * 7)), 0.65] : [s * 0.32, 0.62, 0.72]),
  draw: (p, s) => (s > 0 ? [0.14 + 0.14 * sin(p.t * 6), 0.76 + 0.08 * Math.cos(p.t * 4.5), 0.88] : [-0.32, 0.72, 0.84]),
  polish: (p, s) => (s > 0 ? [0.16 + 0.06 * Math.cos(p.t * 7.5), 0.9 + 0.06 * sin(p.t * 7.5), 0.86] : [-0.2, 0.9, 0.82]),
  crawl: (p, s) => [s * 0.38, 0.28 + 0.08 * Math.max(0, sin(p.t * 6.5 + (s > 0 ? Math.PI : 0))), 0.65 + 0.18 * sin(p.t * 6.5 + (s > 0 ? Math.PI : 0))],
  sleepwalk: (_, s) => [s * 0.28, 0.88, 0.92],
  embarrassed: (p, s) => [s * 0.32, 0.98 + 0.04 * sin(p.t * 4.2 + s), 0.72],
  proud: (_, s) => [s * 0.68, 0.56, 0.24],
  confused: (p, s) => (s > 0 ? [0.4, 1.4 + 0.05 * sin(p.t * 5.5), 0.42] : [-0.74, 0.74, 0.36]),
  suspicious: (_, s) => (s > 0 ? [0.24, 1.24, 0.76] : [-0.36, 0.6, 0.62]),
  wakeup: (p, s) => [s * 0.58, 1.12 + 0.3 * sin(Math.min(1, p.since / 2.2) * Math.PI), 0.24],
  snore: (p, s) => [s * 0.52, 0.52 + 0.04 * sin(p.t * 2.4), 0.4],
  gaming: (p, s) => [s * 0.26, 0.7 + 0.03 * sin(p.t * 14 + (s > 0 ? 0 : Math.PI)), 0.88],
}
function Gus() {
  const pose = usePose()
  const white = useClay('#fdfcf8', 0.55, 0, 0.35)
  const wingClay = useMemo(() => { const m = clay('#ffffff', 0.5, 0, 0.4); m.vertexColors = true; return m }, [])
  const black = useClay('#1d2529', 0.45)
  const orange = useClay('#ff9726', 0.36)
  const red = useClay('#e8402f', 0.4)
  const navy = useClay('#1f3d63', 0.6, 0, 0.2)
  const wings = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const brows = useRef<THREE.Group>(null)
  const head = useRef<THREE.Group>(null)
  const jaw = useRef<THREE.Group>(null)
  const tail = useRef<THREE.Group>(null)
  const knot = useRef<THREE.Group>(null)
  const trunk = useRef<THREE.Group>(null)
  const tufts = useRef<THREE.Group>(null)
  const geo = useMemo(() => {
    const web = new THREE.Shape()
    web.moveTo(-0.045, -0.1).quadraticCurveTo(-0.12, 0.06, -0.2, 0.17).quadraticCurveTo(-0.2, 0.25, -0.12, 0.22).quadraticCurveTo(-0.06, 0.2, -0.04, 0.26).quadraticCurveTo(0, 0.33, 0.04, 0.26).quadraticCurveTo(0.06, 0.2, 0.12, 0.22).quadraticCurveTo(0.2, 0.25, 0.2, 0.17).quadraticCurveTo(0.12, 0.06, 0.045, -0.1).quadraticCurveTo(0, -0.14, -0.045, -0.1)
    return {
      body: turned([[0, 0], [0.3, 0.02], [0.53, 0.16], [0.63, 0.42], [0.58, 0.7], [0.45, 0.93], [0.36, 1.06], [0.33, 1.2]], 72),
      wing: feather(0.37, 0.98, 0.13, 0.26, '#a5b6c4', '#1d2529'),
      tail: feather(0.3, 0.62, 0.075, 0, '#fdfcf8', '#1d2529', 0.72),
      // The tip hooks down, as a gull's does.
      beak: horn([[0, 0, -0.06], [0, 0.03, 0.16], [0, 0.005, 0.34], [0, -0.09, 0.42]], 0.135, 0.05, 1.3, 22).scale(1, 0.86, 1),
      jaw: horn([[0, 0, -0.04], [0, -0.012, 0.14], [0, 0.005, 0.29]], 0.095, 0.05, 1, 18).scale(1, 0.62, 1),
      foot: new THREE.ExtrudeGeometry(web, { depth: 0.03, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 4, curveSegments: 10 }).rotateX(Math.PI / 2).translate(0, 0.05, 0),
      leg: horn([[0, 0.44, -0.02], [0, 0.24, 0], [0, 0.05, 0]], 0.05, 0.042),
      brow: horn([[-0.075, 0, 0], [0, 0.012, 0.01], [0.075, 0, 0]], 0.022, 0.022, 1, 10, 16),
      tuft: [-1, 0, 1].map((i) => horn([[0, 0, 0], [i * 0.03, 0.1, -0.03], [i * 0.085, 0.17 - Math.abs(i) * 0.03, -0.09]], 0.036, 0.02, 1, 10, 16)),
      scarf: new THREE.TorusGeometry(0.385, 0.085, 18, 60).rotateX(Math.PI / 2).scale(1, 0.8, 1.04),
      end: feather(0.1, 0.3, 0.032, 0, '#1f3d63', '#fdfcf8', 0.8).rotateY(Math.PI / 2),
    }
  }, [])
  useFrame(() => {
    const act = pose.do
    if (trunk.current) trunk.current.position.y = 0.34 - 0.3 * act.sit
    // No room for feathers under a nightcap.
    tufts.current?.scale.setScalar(Math.max(0.01, 1 - Math.max(pose.cap, act.sleepy)))
    const flap = Math.max(pose.joy, pose.alarm, pose.hang)
    wings.forEach((w, i) => {
      const side = i ? 1 : -1
      w.current?.rotation.set(0.06, 0, side * (0.13 + 0.03 * sin(pose.t * 2) + 0.12 * pose.walking * Math.abs(sin(pose.stride * Math.PI * 2)) + flap * (1.35 + 0.75 * sin(pose.t * (pose.joy > pose.alarm ? 19 : 25))) + (side > 0 ? pose.carrying * 1.25 * (1 - flap) : 0) + lifted(pose, side) * 2.85))
      reach(w.current, pose, { shoulder: [side * 0.53, 0.88, 0.05], hand: [0, -0.92, -0.12], side, to: GUS })
    })
    // Gulls keep their head level and push it forward with each step. Now and then this one looks down its beak at you.
    const proud = Math.max(0, sin(pose.t * 0.45)) ** 12 * (1 - pose.nap)
    head.current?.rotation.set(-0.12 * proud - 0.28 * pose.joy * Math.abs(sin(pose.t * 6)) + 0.4 * pose.nap - pose.look.y * 0.16 + 0.12 * act.sleepy - 0.18 * act.stretch + 0.1 * act.worry + 0.07 * act.listen * sin(pose.t * 6.8), pose.look.x * 0.42 + 0.5 * pose.nap, 0.1 * sin(pose.t * 0.8) * (1 - pose.nap))
    if (head.current) head.current.position.z = 0.06 + 0.08 * pose.walking * sin(pose.stride * Math.PI * 4)
    // Cross by nature. The brows only lift when something is worth it.
    brows.current?.children.forEach((b, i) => { const s = i ? 1 : -1; const up = Math.max(pose.joy, pose.hang, pose.nap, act.twirl, act.dance, act.toss, act.startle, act.worry * 1.3, act.sleepy, act.wave * 0.7); b.position.set(s * 0.19, 0.29 + 0.05 * up, 0.35 - 0.02 * up); b.rotation.set(-0.5, s * 0.42, s * (0.34 - 0.55 * up)) })
    const squawk = Math.max(pose.joy * Math.abs(sin(pose.t * 9)), pose.alarm * Math.abs(sin(pose.t * 12)), pose.mood === 'poked' ? Math.abs(sin(pose.age * 14)) * (1 - Math.min(1, pose.age)) : 0, pose.mood === 'deliver' && pose.age < 1.1 ? Math.abs(sin(pose.age * 11)) : 0, act.startle, act.twirl * 0.7, act.toss * 0.4, act.dance * beat(pose.t), yawn(pose), pose.talk * Math.abs(sin(pose.t * 9.5)))
    if (jaw.current) jaw.current.rotation.x = 0.05 + 0.55 * squawk
    if (tail.current) tail.current.rotation.y = 0.24 * sin(pose.t * (pose.joy ? 16 : 1.2))
    if (knot.current) knot.current.rotation.z = 0.05 * sin(pose.t * 1.7) + 0.25 * Math.max(pose.walking, flap) * sin(pose.t * 9)
  })
  return (
    <group>
      <Feet gap={0.23} lift={0.22} reach={0.26}><mesh material={orange} geometry={geo.foot} /><mesh material={orange} geometry={geo.leg} /></Feet>
      <group ref={trunk} position={[0, 0.34, 0]}>
        <mesh geometry={geo.body} material={white} scale={[1, 1, 1.08]} />
        <group ref={tail} position={[0, 0.42, -0.5]}><mesh geometry={geo.tail} material={wingClay} rotation={[1.15, Math.PI / 2, 0, 'YXZ']} /></group>
        {wings.map((r, i) => { const s = i ? 1 : -1; return <group key={i} ref={r} position={[s * 0.53, 0.88, 0.05]}><mesh geometry={geo.wing} material={wingClay} /></group> })}
        <mesh geometry={geo.scarf} material={navy} position={[0, 1.04, 0.01]} />
        <group ref={knot} position={[0.2, 1, 0.39]} rotation-x={-0.22}><mesh material={navy} scale={[1, 0.9, 0.7]}><sphereGeometry args={[0.095, 20, 16]} /></mesh><mesh geometry={geo.end} material={wingClay} position={[-0.03, -0.02, 0.02]} rotation-z={-0.24} /><mesh geometry={geo.end} material={wingClay} position={[0.04, -0.02, 0]} rotation-z={0.22} /></group>
        <group ref={head} position={[0, 1.2, 0.06]}>
          <mesh material={white} position={[0, 0.14, 0]} scale={[1, 0.96, 1.02]}><sphereGeometry args={[0.44, 44, 32]} /></mesh>
          <Eyes at={{ r: 0.43, x: 0.2, y: 0.17, tilt: 0.05 }} size={0.082} brows={false} />
          <group ref={brows}>{[0, 1].map((i) => <mesh key={i} geometry={geo.brow} material={black} />)}</group>
          <mesh geometry={geo.beak} material={orange} position={[0, 0.075, 0.42]} />
          <group ref={jaw} position={[0, -0.005, 0.4]}><mesh geometry={geo.jaw} material={orange} /><mesh material={red} position={[0, -0.05, 0.19]} scale={[1, 0.5, 1.2]}><sphereGeometry args={[0.042, 14, 10]} /></mesh></group>
          <group ref={tufts} position={[0, 0.54, -0.05]}>{geo.tuft.map((g, i) => <mesh key={i} geometry={g} material={white} />)}</group>
          <HeadKit top={[0, 0.46, -0.02]} r={0.32} ears={[0.46, 0.5, 0.17]} ear={[0, 0.13, 0]} side={0.42} />
        </group>
      </group>
      <HandKit book={[0, 0.98, 1.0]} pole={[1.0, 0.84, 0.52]} star={[0.86, 1.5, 0.4]} />
      <Held position={[1.04, 1.2, 0.3]} />
    </group>
  )
}

/* ---------- Pinch, a hermit crab ---------- */
const PINCH: Reach['to'] = {
  // The claws stand up from here, so they stay beside the face and never in front of it.
  point: (p, s) => (p.dir === s ? [s * 0.92, 0.5, 0.36] : null), think: (_, s) => (s > 0 ? [0.5, 0.32, 0.62] : null), read: (_, s) => [s * 0.6, 0.34, 0.66], worry: (_, s) => [s * 0.46, 0.5, 0.6], shiver: (_, s) => [s * 0.48, 0.3, 0.62],
  peek: (_, s) => [s * 0.56, 0.4, 0.62], umbrella: (_, s) => (s > 0 ? [0.84, 0.4, 0.4] : null), sulk: (_, s) => [s * 0.5, 0.26 + s * 0.05, 0.62], sleepy: (_, s) => (s > 0 ? [0.46, 0.34, 0.64] : null),
}
function Claw({ big, side }: { big: number; side: 1 | -1 }) {
  const pose = usePose()
  const coral = useClay('#ff7352', 0.36)
  const pale = useClay('#ffd9c7', 0.42)
  const arm = useRef<THREE.Group>(null)
  const thumb = useRef<THREE.Group>(null)
  const fist = useRef<THREE.Group>(null)
  const geo = useMemo(() => ({
    arm: horn([[0, 0, 0], [side * 0.18, -0.05, 0.05], [side * 0.36, 0.05, 0.06]], 0.085, 0.075),
    // Both fingers curl towards each other, so a shut claw reads as a claw and not as a spike.
    finger: horn([[side * 0.06, 0.02, 0], [side * 0.2, 0.24, 0], [side * 0.13, 0.44, 0], [side * -0.03, 0.5, 0]], 0.155, 0.045, 0.9),
    thumb: horn([[0, 0, 0], [side * -0.13, 0.14, 0], [side * -0.1, 0.29, 0], [side * 0.01, 0.35, 0]], 0.1, 0.035, 0.9),
  }), [side])
  useFrame(() => {
    const up = Math.max(pose.joy * (1.5 + 0.3 * sin(pose.t * 13 + side)), pose.alarm * (1.2 + 0.3 * sin(pose.t * 18 + side)), pose.hang * 0.9, side > 0 ? pose.carrying * 1.05 : 0, lifted(pose, side) * 1.75)
    arm.current?.rotation.set(0, side * -0.3 * (1 - Math.min(1, up)), side * (-0.3 + 0.05 * sin(pose.t * 1.7 + side) + up * 0.52))
    // To point sideways the claw itself has to lie down.
    if (fist.current) fist.current.rotation.z = side * (0.14 - 1.75 * (pose.dir === side ? pose.do.point : 0) + 0.3 * pose.do.wave * sin(pose.t * 10))
    reach(arm.current, pose, { shoulder: [side * 0.36, 0.38, 0.3], hand: [side * 0.42, 0.1, 0.07], side, to: PINCH })
    const snap = Math.max(pose.joy, pose.alarm, pose.do.dance, pose.do.twirl) * Math.abs(sin(pose.t * 10 + side)) + 0.35 * Math.max(0, sin(pose.t * 0.9 + side * 2)) ** 20
    if (thumb.current) thumb.current.rotation.z = side * (0.12 + 0.55 * snap)
  })
  return (
    <group ref={arm} position={[side * 0.36, 0.38, 0.3]}>
      <mesh material={coral} geometry={geo.arm} />
      <group ref={fist} position={[side * 0.42, 0.1, 0.07]} rotation-z={side * 0.14} scale={big}>
        <mesh material={coral} scale={[0.92, 1, 0.68]}><sphereGeometry args={[0.235, 32, 24]} /></mesh>
        <mesh material={coral} geometry={geo.finger} scale={[1, 1, 0.8]} />
        <group ref={thumb} position={[side * -0.08, 0.1, 0.01]}><mesh material={pale} geometry={geo.thumb} scale={[1, 1, 0.8]} /></group>
      </group>
    </group>
  )
}
function Pinch() {
  const pose = usePose()
  const coral = useClay('#ff7352', 0.36)
  const cream = useClay('#fff8e8', 0.42)
  const band = useClay('#e5483c', 0.38)
  const roof = useClay('#1f5f66', 0.34, 0.05, 0.9)
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffe3a0', toneMapped: false }), [])
  const body = useRef<THREE.Group>(null)
  const shell = useRef<THREE.Group>(null)
  const legs = useRef<THREE.Group>(null)
  const stalks = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const geo = useMemo(() => {
    // One gentle curve for the whole tower, cut into bands.
    const r = (y: number) => 0.31 + 0.23 * (1 - y) ** 1.7
    const tower = [0, 1, 2, 3].map((i) => lathe(Array.from({ length: 9 }, (_, j): [number, number] => { const y = (i + j / 8) / 4; return [r(y), y * 1.08] })))
    const door = new THREE.Shape()
    door.moveTo(-0.07, 0).lineTo(-0.07, 0.13).absarc(0, 0.13, 0.07, Math.PI, 0, true).lineTo(0.07, 0).closePath()
    return {
      tower, door: new THREE.ExtrudeGeometry(door, { depth: 0.02, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 }),
      foot: turned([[0, -0.12], [0.36, -0.12], [0.55, -0.05], [0.58, 0.02], [0.53, 0.06], [0, 0.06]]),
      deck: turned([[0.28, 0], [0.4, 0.02], [0.44, 0.06], [0.4, 0.1], [0, 0.1]]),
      dome: turned([[0.27, 0], [0.28, 0.03], [0.21, 0.15], [0.08, 0.23], [0.045, 0.27], [0.065, 0.32], [0.04, 0.37], [0, 0.38]]),
      legs: [0, 1, 2, 3, 4, 5].map((i) => { const s = i < 3 ? -1 : 1; return horn([[s * 0.22, 0, 0], [s * 0.44, 0.13, 0], [s * 0.63, 0, 0], [s * 0.7, -0.27, 0]], 0.075, 0.032) }),
      stalk: horn([[0, 0, 0], [0, 0.14, 0.01], [0, 0.3, 0]], 0.055, 0.045),
    }
  }, [])
  useFrame(() => {
    // Shy: ducks into the lighthouse when poked, and sleeps in there.
    const inside = Math.max(pose.nap, pose.mood === 'poked' ? sin(Math.min(1, pose.age / 1.1) * Math.PI) : 0, pose.do.startle * 0.6)
    const { sit } = pose.do
    body.current?.position.set(0, 0.1 - inside * 0.16 - 0.07 * sit, 0.12 - inside * 0.34)
    body.current?.scale.setScalar(1 - inside * 0.35)
    if (shell.current) {
      shell.current.position.y = 0.4 - Math.max(inside, sit * 0.9) * 0.27 + 0.02 * sin(pose.t * 2) + 0.04 * pose.walking * Math.abs(sin(pose.stride * Math.PI * 4))
      shell.current.rotation.set(-0.14 * (1 - inside), 0, 0.1 * pose.do.listen * sin(pose.t * 3.4) + 0.05 * pose.walking * sin(pose.stride * Math.PI * 4) + pose.alarm * 0.08 * sin(pose.t * 30) + pose.joy * 0.16 * sin(pose.t * 9))
    }
    const k = 0.92 + 0.3 * Math.max(pose.alarm * (0.5 + 0.5 * sin(pose.t * 14)), pose.joy) - 0.5 * pose.nap
    lamp.color.setRGB(k, 0.72 * k, 0.3 * k)
    legs.current?.children.forEach((l, i) => {
      const side = i < 3 ? -1 : 1
      const n = i % 3
      const s = sin(pose.stride * Math.PI * 4 + n * 2.1 + (side > 0 ? Math.PI : 0))
      l.rotation.set(0, side * (0.62 - n * 0.52) + s * 0.3 * pose.walking, side * (0.12 * Math.max(0, s) * pose.walking + 0.35 * pose.hang * sin(pose.t * 11 + i)))
      l.scale.setScalar(Math.max(0.01, 1 - Math.max(inside, 0.35 * sit)))
    })
    stalks.forEach((s, i) => s.current?.rotation.set(0.12 + 0.08 * sin(pose.t * 1.3 + i), 0, (i ? -1 : 1) * (0.12 + 0.05 * sin(pose.t * 1.9 + i * 2) + 0.2 * pose.alarm)))
  })
  return (
    <group>
      <group ref={shell} position={[0, 0.4, -0.14]}>
        <mesh geometry={geo.foot} material={cream} position={[0, 0.04, 0]} />
        <group position={[0, 0.08, 0]}>
          {geo.tower.map((g, i) => <mesh key={i} geometry={g} material={i % 2 ? band : cream} />)}
          <mesh geometry={geo.door} material={roof} position={[0, 0.63, 0.34]} rotation-x={-0.17} />
          <mesh geometry={geo.deck} material={roof} position={[0, 1.05, 0]} />
          <mesh material={lamp} position={[0, 1.27, 0]}><cylinderGeometry args={[0.2, 0.2, 0.26, 32]} /></mesh>
          {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} material={roof} position={[Math.cos((i / 6) * 6.283 + 0.52) * 0.205, 1.27, sin((i / 6) * 6.283 + 0.52) * 0.205]}><cylinderGeometry args={[0.015, 0.015, 0.26, 10]} /></mesh>)}
          <mesh geometry={geo.dome} material={roof} position={[0, 1.38, 0]} />
          <HeadKit top={[0, 1.5, 0]} r={0.27} ears={[0.32, 0.5, 0.13]} ear={[0, 1.27, 0]} side={0.36} />
        </group>
      </group>
      <group ref={legs} position={[0, 0.29, 0.1]}>{geo.legs.map((g, i) => <group key={i}><mesh material={coral} geometry={g} /></group>)}</group>
      <group ref={body}>
        <mesh material={coral} position={[0, 0.3, 0.22]} scale={[1, 0.76, 0.9]}><sphereGeometry args={[0.44, 44, 32]} /></mesh>
        <group position={[0, 0, 0.22]}>
          <Mouth at={{ r: 0.39, y: 0.3 }} size={0.075} />
          <Cheeks at={{ r: 0.415, x: 0.24, y: 0.31 }} size={0.095} color="#ffd9c7" strength={0.6} />
        </group>
        {stalks.map((r, i) => <group key={i} ref={r} position={[(i ? 1 : -1) * 0.15, 0.5, 0.4]}><mesh material={coral} geometry={geo.stalk} /></group>)}
        <Eyes lid="#ff7352" at={{ r: 0.45, x: 0.185, y: 0.86 }} size={0.15} />
        <Claw big={1.12} side={-1} /><Claw big={0.86} side={1} />
      </group>
      <HandKit book={[0, 0.42, 1.02]} pole={[0.88, 0.62, 0.52]} star={[0.86, 1.3, 0.5]} />
      <Glow color="#ffd27a" size={1.8} position={[0, 1.7, 0]} strength={(p) => 0.42 * (1 + 1.4 * p.alarm * (0.5 + 0.5 * sin(p.t * 14)) + p.joy - 0.7 * p.nap)} />
      <Held position={[1.02, 1.36, 0.42]} />
    </group>
  )
}

/* ---------- Bob, a buoy ---------- */
/** Bob has a lifebuoy instead of arms. Two rope ends uncoil from the ring. */
function Rope({ side }: { side: 1 | -1 }) {
  const pose = usePose(), rope = useRef<THREE.Group>(null)
  const cord = useClay('#f9e7b2'), knot = useClay('#e94a36')
  useFrame(() => {
    const g = rope.current!, m = pose.motion
    g.visible = !!m && m.reach > .01 && !!(pose.dir === side ? m.near : m.far)
    if (!g.visible) return
    g.rotation.set(0, 0, 0)
    reach(g, pose, { shoulder: [side * .66, .36, .25], hand: [0, .6, 0], side, to: {} })
    g.scale.setScalar(m!.reach)
  })
  return <group ref={rope} visible={false}>
    <mesh material={cord} position-y={.3}><cylinderGeometry args={[.045, .05, .6, 10]} /></mesh>
    <mesh material={knot} position-y={.6}><sphereGeometry args={[.115, 12, 10]} /></mesh>
  </group>
}
function Bob() {
  const pose = usePose()
  const red = useClay('#e8423a', 0.34, 0, 0.8)
  const cream = useClay('#fff8e8', 0.42, 0, 0.6)
  const iron = useClay('#24404a', 0.4, 0.1, 0.7)
  const brass = useClay('#efb648', 0.22, 0.6, 0.6)
  const bulb = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff8d6b', toneMapped: false }), [])
  const all = useRef<THREE.Group>(null)
  const bell = useRef<THREE.Group>(null)
  const clapper = useRef<THREE.Mesh>(null)
  const geo = useMemo(() => {
    // One outline from keel to shoulder, painted in three.
    const line = new THREE.SplineCurve([[0.02, 0], [0.42, 0.01], [0.68, 0.14], [0.775, 0.36], [0.72, 0.58], [0.63, 0.78], [0.56, 0.98], [0.47, 1.17], [0.33, 1.3], [0.02, 1.35]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(120)
    const cut = (from: number, to: number) => new THREE.LatheGeometry(line.filter((p) => p.y >= from - 0.012 && p.y <= to + 0.012), 72)
    return {
      hull: cut(0, 0.6), band: cut(0.6, 1.13), top: cut(1.13, 1.4),
      ring: new THREE.TorusGeometry(0.765, 0.06, 18, 72).rotateX(Math.PI / 2),
      bell: turned([[0, 0.22], [0.055, 0.21], [0.11, 0.15], [0.135, 0.06], [0.2, 0], [0.175, -0.005], [0, 0.02]], 40),
      post: horn([[0.29, 0, 0], [0.24, 0.26, 0], [0.16, 0.5, 0]], 0.028, 0.026, 1, 10, 14),
      water: new THREE.CircleGeometry(1.2, 56).rotateX(-Math.PI / 2),
    }
  }, [])
  const water = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, k: { value: 0 }, dry: { value: 0 } },
    vertexShader: `varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 p; uniform float t, k, dry; void main() { float d = length(p); float w = sin(d * 14.0 - t * (2.4 + 5.0 * k)); float foam = smoothstep(0.62, 1.0, w) * smoothstep(1.15, 0.75, d); float edge = smoothstep(1.18, 0.86, d); vec3 c = mix(vec3(0.1, 0.5, 0.58), vec3(0.82, 0.96, 0.97), foam * 0.7); gl_FragColor = vec4(c, edge * (0.46 + 0.34 * foam) * (1.0 - dry)); }`,
  }), [])
  useFrame(() => {
    water.uniforms.t.value = pose.t; water.uniforms.k.value = Math.max(pose.walking, pose.alarm, pose.joy, pose.do.dance, pose.do.twirl); water.uniforms.dry.value = Math.max(pose.hang, pose.high, pose.do.sit, pose.do.peek)
    const calm = 1 - pose.hang
    all.current?.position.set(0, 0.03 + calm * 0.05 * sin(pose.t * 1.7), 0)
    // Celebrating is one full spin at a time, with a pause to be looked at.
    const spin = pose.joy > 0.3 ? THREE.MathUtils.smootherstep((pose.age % 1.4) / 0.8, 0, 1) * Math.PI * 2 : 0
    all.current?.rotation.set(0.05 * sin(pose.t * 1.3) + 0.14 * pose.walking * sin(pose.stride * Math.PI * 2), spin, 0.075 * sin(pose.t * 1.05) + 0.2 * pose.walking * sin(pose.stride * Math.PI * 2) + pose.alarm * 0.24 * sin(pose.t * 15) + pose.hang * 0.12 * sin(pose.t * 5))
    const ring = Math.max(pose.alarm, pose.joy * 0.8, pose.mood === 'poked' ? 1 - Math.min(1, pose.age) : 0, pose.mood === 'deliver' ? Math.max(0, 1 - pose.age / 1.4) : 0, pose.do.startle, 0.7 * pose.do.twirl, 0.6 * pose.do.dance, 0.5 * pose.do.toss, 0.4 * pose.do.wave)
    if (bell.current) bell.current.rotation.z = 0.08 * sin(pose.t * 1.6) + ring * 0.85 * sin(pose.t * 17)
    if (clapper.current) clapper.current.position.x = -0.07 * sin(pose.t * 17 + 0.8) * ring
    const on = pose.alarm > 0.3 ? (sin(pose.t * 15) > 0 ? 1.2 : 0.4) : pose.nap > 0.5 ? 0.35 : sin(pose.t * 1.4) > 0.55 ? 1.1 : 0.62
    bulb.color.setRGB(on, 0.2 * on, 0.12 * on)
  })
  return (
    <group>
      <mesh name="water" geometry={geo.water} material={water} position={[0, 0.02, 0]} />
      <group ref={all}>
        <Rope side={-1} /><Rope side={1} />
        <mesh geometry={geo.hull} material={red} /><mesh geometry={geo.band} material={cream} /><mesh geometry={geo.top} material={red} />
        <mesh geometry={geo.ring} material={iron} position={[0, 0.34, 0]} />
        <Eyes at={{ r: 0.575, x: 0.2, y: 0.95, tilt: 0.3 }} size={0.105} />
        <Cheeks at={{ r: 0.625, x: 0.33, y: 0.8, tilt: 0.32 }} size={0.1} />
        <Mouth at={{ r: 0.62, y: 0.81, tilt: 0.32 }} size={0.085} />
        {[0, 1, 2, 3].map((i) => <mesh key={i} geometry={geo.post} material={iron} position={[0, 1.29, 0]} rotation-y={(i / 4) * Math.PI * 2 + Math.PI / 4} />)}
        <mesh material={iron} position={[0, 1.81, 0]}><cylinderGeometry args={[0.18, 0.2, 0.055, 32]} /></mesh>
        <mesh material={bulb} position={[0, 1.88, 0]}><sphereGeometry args={[0.115, 28, 20]} /></mesh>
        <HeadKit top={[0, 1.86, 0]} r={0.21} ears={[0.66, 1.16, 0.19]} ear={[0, 0.95, 0.02]} side={0.5} />
        <group ref={bell} position={[0, 1.78, 0]}><mesh geometry={geo.bell} material={brass} position={[0, -0.28, 0]} /><mesh ref={clapper} material={iron} position={[0, -0.29, 0]}><sphereGeometry args={[0.045, 14, 10]} /></mesh></group>
      </group>
      <HandKit book={[0, 0.5, 1.06]} pole={[0.86, 0.42, 0.2]} star={[0.8, 1.2, 0.5]} />
      <Pennant at={[0.72, 0.62, 0.3]} />
      <Glow color="#ff5a3c" size={1.7} position={[0, 1.92, 0.1]} strength={(p) => (p.alarm > 0.3 ? (sin(p.t * 15) > 0 ? 1.5 : 0.15) : p.nap > 0.5 ? 0.08 : sin(p.t * 1.4) > 0.55 ? 0.75 : 0.12)} />
      <Held position={[1.02, 1.42, 0.35]} />
    </group>
  )
}

export const BODY: Record<BuddyId, () => ReactNode> = { wick: Wick, gus: Gus, pinch: Pinch, bob: Bob, ...MATES }
