import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import type { BuddyId } from '../store/settings'
import { box, Eyes, Glow, Held, lathe, Mouth, turned, useClay, usePose } from './parts'

const sin = Math.sin
const step = (stride: number, side: number) => sin(stride * Math.PI * 2 + (side > 0 ? 0 : Math.PI))

/** Two feet that take turns. */
function Feet({ gap, children, lift = 0.2, reach = 0.24 }: { gap: number; children: ReactNode; lift?: number; reach?: number }) {
  const pose = usePose()
  const ref = useRef<THREE.Group>(null)
  useFrame(() => ref.current?.children.forEach((f, i) => {
    const side = i ? 1 : -1
    const s = step(pose.stride, side)
    f.position.set(side * gap, Math.max(0, s) * lift * pose.walking + (pose.hang ? -0.08 * pose.hang : 0), Math.cos(pose.stride * Math.PI * 2 + (side > 0 ? 0 : Math.PI)) * reach * pose.walking)
    f.rotation.set(pose.hang * (0.6 + 0.4 * sin(pose.t * 7 + i * 2)) - Math.max(0, s) * 0.5 * pose.walking, side * 0.18, 0)
  }))
  return <group ref={ref}><group>{children}</group><group>{children}</group></group>
}

/* ---------- Wick, a lamp ---------- */
function Wick() {
  const pose = usePose()
  const brass = useClay('#d99a3a', 0.32, 0.55)
  const iron = useClay('#22474c', 0.5, 0.2)
  const flame = useRef<THREE.Group>(null)
  const handle = useRef<THREE.Group>(null)
  const arms = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const glass = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { warm: { value: 1 } },
    vertexShader: `varying vec3 n, v; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 n, v; uniform float warm; void main() { float f = pow(1.0 - max(dot(normalize(n), normalize(v)), 0.0), 2.2); float s = smoothstep(0.93, 0.985, dot(normalize(n), normalize(vec3(-0.5, 0.62, 0.6)))); vec3 c = mix(vec3(1.0, 0.72, 0.3), vec3(1.0, 0.94, 0.78), f) * (0.86 + 0.2 * warm); gl_FragColor = vec4(mix(c, vec3(1.0), s), 0.5 + 0.42 * f + 0.4 * s); }`,
  }), [])
  const fire = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 } }, transparent: true, depthWrite: false,
    vertexShader: `uniform float t; varying float h; varying vec3 n; void main() { h = position.y; vec3 p = position; float k = smoothstep(0.0, 0.9, h); p.x += k * 0.07 * sin(t * 7.0 + h * 5.0); p.z += k * 0.05 * sin(t * 9.0 + h * 4.0); n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying float h; varying vec3 n; void main() { float f = max(n.z, 0.0); vec3 c = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.95, 0.66), f * (1.0 - 0.55 * h)); gl_FragColor = vec4(c, smoothstep(0.02, 0.4, f)); }`,
  }), [])
  const geo = useMemo(() => ({
    base: lathe([[0, 0], [0.5, 0], [0.56, 0.05], [0.56, 0.14], [0.44, 0.2], [0.4, 0.28], [0.46, 0.33], [0, 0.33]]),
    glass: turned([[0.4, 0], [0.56, 0.18], [0.61, 0.4], [0.57, 0.62], [0.44, 0.82], [0.3, 0.92]]),
    cap: lathe([[0, 0.5], [0.09, 0.5], [0.13, 0.42], [0.13, 0.33], [0.24, 0.28], [0.44, 0.1], [0.5, 0.04], [0.5, 0], [0, 0]]),
    flame: turned([[0, 0], [0.13, 0.05], [0.2, 0.18], [0.19, 0.32], [0.12, 0.5], [0.05, 0.66], [0, 0.78]], 24),
    boot: box(0.26, 0.16, 0.38, 0.075),
  }), [])
  useFrame(() => {
    fire.uniforms.t.value = pose.t
    const bright = 1 + 0.5 * pose.alarm + 0.45 * pose.joy - 0.6 * pose.nap
    glass.uniforms.warm.value = bright
    flame.current?.scale.set(0.9 + 0.12 * sin(pose.t * 11), Math.max(0.3, bright) * (0.92 + 0.1 * sin(pose.t * 8.3)), 0.9 + 0.12 * sin(pose.t * 11))
    if (handle.current) handle.current.rotation.x = 0.5 * sin(pose.t * 6.5) * Math.max(pose.walking, pose.hang, pose.alarm) - 0.5
    arms.forEach((a, i) => {
      const side = i ? 1 : -1
      const up = Math.max(pose.joy * (2.3 + 0.35 * sin(pose.t * 14 + i)), pose.alarm * (2.1 + 0.5 * sin(pose.t * 20 + i * 2)), pose.hang * (2 + 0.3 * sin(pose.t * 9 + i)), side > 0 ? pose.carrying * 1.5 : 0)
      a.current?.rotation.set(step(pose.stride, -side) * 0.6 * pose.walking, 0, side * (0.35 + 0.04 * sin(pose.t * 2) + up))
    })
  })
  return (
    <group>
      <Feet gap={0.23}><mesh material={iron} geometry={geo.boot} position={[0, 0.08, 0.06]} /><mesh material={brass} position={[0, 0.26, 0]}><cylinderGeometry args={[0.05, 0.05, 0.32, 10]} /></mesh></Feet>
      <group position={[0, 0.36, 0]}>
        <mesh geometry={geo.base} material={iron} />
        <group ref={flame} position={[0, 0.4, -0.04]}><mesh geometry={geo.flame} material={fire} renderOrder={1} /></group>
        <mesh geometry={geo.glass} material={glass} position={[0, 0.31, 0]} renderOrder={2} />
        {[-1, 1].map((s) => <mesh key={s} material={brass} position={[s * 0.6, 0.72, -0.06]}><capsuleGeometry args={[0.025, 0.78, 4, 8]} /></mesh>)}
        <Eyes gap={0.2} size={0.092} position={[0, 0.78, 0.6]} />
        <Mouth position={[0, 0.62, 0.61]} size={0.085} />
        <mesh geometry={geo.cap} material={iron} position={[0, 1.2, 0]} />
        <mesh material={brass} position={[0, 1.21, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.49, 0.035, 10, 44]} /></mesh>
        <group ref={handle} position={[0, 1.66, 0]}><mesh material={brass} position={[0, 0.13, 0]}><torusGeometry args={[0.15, 0.028, 10, 30]} /></mesh></group>
        {arms.map((r, i) => { const s = i ? 1 : -1; return <group key={i} ref={r} position={[s * 0.5, 0.36, 0.05]}><mesh material={brass} position={[0, -0.18, 0]}><capsuleGeometry args={[0.035, 0.34, 4, 8]} /></mesh><mesh material={iron} position={[0, -0.4, 0]}><sphereGeometry args={[0.085, 16, 12]} /></mesh></group> })}
      </group>
      <Glow color="#ffb347" size={3.2} position={[0, 1.05, 0.2]} strength={(p) => (0.5 + 0.06 * sin(p.t * 8)) * (1 + 0.9 * p.alarm + 0.8 * p.joy - 0.72 * p.nap)} />
      <Held position={[0.98, 1.28, 0.3]} />
    </group>
  )
}

/* ---------- Gus, a gull ---------- */
function Gus() {
  const pose = usePose()
  const white = useClay('#fbfaf5', 0.72)
  const grey = useClay('#a9b8c2', 0.7)
  const black = useClay('#20282c', 0.6)
  const orange = useClay('#ff9a2e', 0.5)
  const wings = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const head = useRef<THREE.Group>(null)
  const jaw = useRef<THREE.Group>(null)
  const tail = useRef<THREE.Group>(null)
  const geo = useMemo(() => {
    const beak = new THREE.ConeGeometry(0.135, 0.5, 24, 8).rotateX(Math.PI / 2).scale(1, 0.8, 1)
    // The tip hooks down, as a gull's does.
    const p = beak.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i); p.setY(i, p.getY(i) - Math.max(0, z) ** 2 * 1.5) }
    beak.computeVertexNormals()
    return {
      body: turned([[0, 0], [0.24, 0.03], [0.46, 0.17], [0.58, 0.42], [0.55, 0.68], [0.44, 0.9], [0.36, 1.06], [0.33, 1.2]]),
      beak, jaw: new THREE.ConeGeometry(0.1, 0.38, 16).rotateX(Math.PI / 2).scale(1, 0.5, 1),
      foot: new THREE.CylinderGeometry(0.2, 0.2, 0.05, 3).rotateY(Math.PI).scale(0.85, 1, 1.15),
    }
  }, [])
  useFrame(() => {
    const flap = Math.max(pose.joy, pose.alarm, pose.hang)
    wings.forEach((w, i) => {
      const side = i ? 1 : -1
      w.current?.rotation.set(0.1, 0, side * (0.16 + 0.03 * sin(pose.t * 2) + 0.12 * pose.walking * Math.abs(sin(pose.stride * Math.PI * 2)) + flap * (1.35 + 0.75 * sin(pose.t * (pose.joy > pose.alarm ? 19 : 25))) + (side > 0 ? pose.carrying * 1.25 * (1 - flap) : 0)))
    })
    // Gulls keep their head level and push it forward with each step. Now and then this one looks down its beak at you.
    const proud = Math.max(0, sin(pose.t * 0.45)) ** 12 * (1 - pose.nap)
    head.current?.rotation.set(-0.12 * proud - 0.5 * pose.joy * Math.abs(sin(pose.t * 6)) + 0.75 * pose.nap - pose.look.y * 0.18, pose.look.x * 0.45 + 0.9 * pose.nap, 0.12 * sin(pose.t * 0.8) * (1 - pose.nap))
    if (head.current) head.current.position.z = 0.08 + 0.09 * pose.walking * sin(pose.stride * Math.PI * 4)
    const squawk = Math.max(pose.joy * Math.abs(sin(pose.t * 9)), pose.alarm * Math.abs(sin(pose.t * 12)), pose.mood === 'poked' ? Math.abs(sin(pose.age * 14)) * (1 - Math.min(1, pose.age)) : 0, pose.mood === 'deliver' && pose.age < 1.1 ? Math.abs(sin(pose.age * 11)) : 0)
    if (jaw.current) jaw.current.rotation.x = 0.06 + 0.62 * squawk
    if (tail.current) tail.current.rotation.y = 0.24 * sin(pose.t * (pose.joy ? 16 : 1.2))
  })
  return (
    <group>
      <Feet gap={0.21} lift={0.24} reach={0.28}><mesh material={orange} geometry={geo.foot} position={[0, 0.03, 0.08]} /><mesh material={orange} position={[0, 0.24, 0]}><cylinderGeometry args={[0.036, 0.036, 0.44, 8]} /></mesh></Feet>
      <group position={[0, 0.4, 0]}>
        <mesh geometry={geo.body} material={white} scale={[1, 1, 1.12]} rotation-x={0.1} />
        <group ref={tail} position={[0, 0.3, -0.5]} rotation-x={-0.35}><mesh material={white} position={[0, 0, -0.16]} scale={[0.3, 0.09, 0.42]}><sphereGeometry args={[0.7, 20, 14]} /></mesh><mesh material={black} position={[0, 0, -0.42]} scale={[0.26, 0.075, 0.14]}><sphereGeometry args={[0.7, 20, 14]} /></mesh></group>
        {wings.map((r, i) => { const s = i ? 1 : -1; return <group key={i} ref={r} position={[s * 0.5, 0.78, -0.02]}><mesh material={grey} position={[s * 0.02, -0.32, -0.06]} rotation-x={0.35} scale={[0.17, 0.56, 0.36]}><sphereGeometry args={[0.75, 22, 16]} /></mesh><mesh material={black} position={[s * 0.02, -0.66, -0.2]} rotation-x={0.5} scale={[0.1, 0.24, 0.17]}><sphereGeometry args={[0.75, 18, 12]} /></mesh></group> })}
        <group ref={head} position={[0, 1.12, 0.08]}>
          <mesh material={white} position={[0, 0.12, 0]} scale={[1, 0.95, 1.04]}><sphereGeometry args={[0.4, 32, 24]} /></mesh>
          <Eyes gap={0.2} size={0.07} position={[0, 0.2, 0.352]} />
          {[-1, 1].map((s) => <mesh key={s} material={black} position={[s * 0.2, 0.352, 0.335]} rotation={[-0.5, 0, s * 1.2]}><capsuleGeometry args={[0.017, 0.1, 4, 8]} /></mesh>)}
          <mesh geometry={geo.beak} material={orange} position={[0, 0.09, 0.54]} />
          <group ref={jaw} position={[0, 0.03, 0.36]}><mesh geometry={geo.jaw} material={orange} position={[0, -0.01, 0.13]} /></group>
          {[0, 1, 2].map((i) => <mesh key={i} material={white} position={[(i - 1) * 0.06, 0.52, -0.06]} rotation={[-0.5, 0, (1 - i) * 0.5]}><capsuleGeometry args={[0.024, 0.11, 4, 8]} /></mesh>)}
        </group>
      </group>
      <Held position={[1.02, 1.2, 0.3]} />
    </group>
  )
}

/* ---------- Pinch, a hermit crab ---------- */
function Claw({ big, side }: { big: number; side: 1 | -1 }) {
  const pose = usePose()
  const coral = useClay('#ff7a59', 0.5)
  const pale = useClay('#ffd2bd', 0.6)
  const arm = useRef<THREE.Group>(null)
  const thumb = useRef<THREE.Group>(null)
  useFrame(() => {
    const up = Math.max(pose.joy * (1.5 + 0.3 * sin(pose.t * 13 + side)), pose.alarm * (1.2 + 0.3 * sin(pose.t * 18 + side)), pose.hang * 0.9, side > 0 ? pose.carrying * 1.05 : 0)
    arm.current?.rotation.set(0, side * -0.3, side * (-0.35 + 0.05 * sin(pose.t * 1.7 + side) + up * 0.95))
    const snap = Math.max(pose.joy, pose.alarm) * Math.abs(sin(pose.t * 10 + side)) + 0.35 * Math.max(0, sin(pose.t * 0.9 + side * 2)) ** 20
    if (thumb.current) thumb.current.rotation.z = side * (0.3 + 0.6 * snap)
  })
  return (
    <group ref={arm} position={[side * 0.4, 0.42, 0.3]}>
      <mesh material={coral} position={[side * 0.17, 0, 0]} rotation-z={Math.PI / 2}><capsuleGeometry args={[0.07, 0.22, 4, 10]} /></mesh>
      <group position={[side * 0.4, 0.06, 0.04]} scale={big}>
        <mesh material={coral} scale={[0.9, 1.05, 0.62]}><sphereGeometry args={[0.24, 24, 18]} /></mesh>
        <mesh material={coral} position={[side * 0.08, 0.27, 0]} rotation-z={side * 0.1} scale={[0.55, 1, 0.55]}><coneGeometry args={[0.19, 0.42, 16]} /></mesh>
        <group ref={thumb} position={[side * -0.12, 0.13, 0]}><mesh material={pale} position={[0, 0.16, 0]} scale={[0.5, 1, 0.5]}><coneGeometry args={[0.14, 0.32, 14]} /></mesh></group>
      </group>
    </group>
  )
}
function Pinch() {
  const pose = usePose()
  const coral = useClay('#ff7a59', 0.5)
  const lime = useClay('#fbf3df', 0.75)
  const band = useClay('#d8443a', 0.6)
  const roof = useClay('#2a5560', 0.45, 0.2)
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffe3a0' }), [])
  const body = useRef<THREE.Group>(null)
  const shell = useRef<THREE.Group>(null)
  const legs = useRef<THREE.Group>(null)
  const stalks = [useRef<THREE.Group>(null), useRef<THREE.Group>(null)]
  const tower = useMemo(() => { const r = (y: number) => 0.5 - 0.19 * (y / 1.05); return [0, 1, 2, 3].map((i) => new THREE.CylinderGeometry(r((i + 1) * 0.2625), r(i * 0.2625), 0.2625, 40)) }, [])
  useFrame(() => {
    // Shy: ducks into the lighthouse when poked, and sleeps in there.
    const inside = Math.max(pose.nap, pose.mood === 'poked' ? sin(Math.min(1, pose.age / 1.1) * Math.PI) : 0)
    body.current?.position.set(0, 0.1 - inside * 0.16, 0.12 - inside * 0.34)
    body.current?.scale.setScalar(1 - inside * 0.35)
    if (shell.current) {
      shell.current.position.y = 0.36 - inside * 0.3 + 0.02 * sin(pose.t * 2) + 0.04 * pose.walking * Math.abs(sin(pose.stride * Math.PI * 4))
      shell.current.rotation.set(-0.16 * (1 - inside), 0, 0.05 * pose.walking * sin(pose.stride * Math.PI * 4) + pose.alarm * 0.08 * sin(pose.t * 30) + pose.joy * 0.2 * sin(pose.t * 9))
    }
    const k = 0.75 + 0.5 * Math.max(pose.alarm * (0.5 + 0.5 * sin(pose.t * 14)), pose.joy) - 0.35 * pose.nap
    lamp.color.setRGB(1 * k, 0.8 * k, 0.42 * k)
    legs.current?.children.forEach((l, i) => {
      const side = i < 3 ? -1 : 1
      const n = i % 3
      const s = sin(pose.stride * Math.PI * 4 + n * 2.1 + (side > 0 ? Math.PI : 0))
      l.rotation.set(0, side * (0.75 - n * 0.6) + s * 0.3 * pose.walking, side * (0.12 * Math.max(0, s) * pose.walking + 0.35 * pose.hang * sin(pose.t * 11 + i)))
      l.scale.setScalar(Math.max(0.01, 1 - inside))
    })
    stalks.forEach((s, i) => s.current?.rotation.set(0.12 + 0.08 * sin(pose.t * 1.3 + i), 0, (i ? -1 : 1) * (0.14 + 0.06 * sin(pose.t * 1.9 + i * 2) + 0.25 * pose.alarm)))
  })
  return (
    <group>
      <group ref={shell} position={[0, 0.36, -0.12]}>
        {tower.map((g, i) => <mesh key={i} geometry={g} material={i % 2 ? band : lime} position={[0, 0.13 + i * 0.2625, 0]} />)}
        <mesh material={roof} position={[0, 1.1, 0]}><cylinderGeometry args={[0.42, 0.36, 0.08, 32]} /></mesh>
        <mesh material={lamp} position={[0, 1.26, 0]}><cylinderGeometry args={[0.2, 0.2, 0.26, 24]} /></mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => <mesh key={i} material={roof} position={[Math.cos((i / 6) * 6.283) * 0.21, 1.26, sin((i / 6) * 6.283) * 0.21]}><boxGeometry args={[0.025, 0.26, 0.025]} /></mesh>)}
        <mesh material={roof} position={[0, 1.39, 0]}><sphereGeometry args={[0.26, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        <mesh material={roof} position={[0, 1.69, 0]}><sphereGeometry args={[0.05, 12, 10]} /></mesh>
        <mesh material={roof} position={[0, 0.72, 0.38]} rotation-x={-0.18}><boxGeometry args={[0.11, 0.17, 0.03]} /></mesh>
      </group>
      <group ref={legs} position={[0, 0.3, 0.12]}>{[0, 1, 2, 3, 4, 5].map((i) => { const s = i < 3 ? -1 : 1; return <group key={i}><mesh material={coral} position={[s * 0.5, 0.07, 0]} rotation-z={s * -1.15}><capsuleGeometry args={[0.052, 0.3, 4, 8]} /></mesh><mesh material={coral} position={[s * 0.71, -0.13, 0]} rotation-z={s * 0.28}><capsuleGeometry args={[0.04, 0.28, 4, 8]} /></mesh></group> })}</group>
      <group ref={body}>
        <mesh material={coral} position={[0, 0.3, 0.22]} scale={[1, 0.72, 0.9]}><sphereGeometry args={[0.42, 32, 24]} /></mesh>
        <Mouth position={[0, 0.26, 0.6]} size={0.07} />
        {stalks.map((r, i) => <group key={i} ref={r} position={[(i ? 1 : -1) * 0.14, 0.5, 0.42]}><mesh material={coral} position={[0, 0.12, 0]}><capsuleGeometry args={[0.038, 0.2, 4, 8]} /></mesh></group>)}
        <Eyes white gap={0.2} size={0.125} position={[0, 0.84, 0.47]} />
        <Claw big={1.15} side={-1} /><Claw big={0.8} side={1} />
      </group>
      <Glow color="#ffd27a" size={1.7} position={[0, 1.6, 0]} strength={(p) => 0.45 * (1 + 1.4 * p.alarm * (0.5 + 0.5 * sin(p.t * 14)) + p.joy - 0.7 * p.nap)} />
      <Held position={[0.98, 1.36, 0.42]} />
    </group>
  )
}

/* ---------- Bob, a buoy ---------- */
function Bob() {
  const pose = usePose()
  const red = useClay('#e4413a', 0.45)
  const cream = useClay('#fff6e2', 0.6)
  const iron = useClay('#23353b', 0.45, 0.3)
  const brass = useClay('#e6b045', 0.28, 0.6)
  const bulb = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ff8d6b' }), [])
  const all = useRef<THREE.Group>(null)
  const bell = useRef<THREE.Group>(null)
  const clapper = useRef<THREE.Mesh>(null)
  const geo = useMemo(() => ({
    hull: turned([[0, 0], [0.42, 0], [0.66, 0.12], [0.76, 0.32], [0.74, 0.5], [0.66, 0.6]]),
    band: lathe([[0.665, 0.6], [0.57, 0.92], [0.5, 1.1]]),
    top: lathe([[0.5, 1.1], [0.42, 1.27], [0.36, 1.33], [0, 1.35]]),
    ring: new THREE.TorusGeometry(0.75, 0.055, 12, 60).rotateX(Math.PI / 2),
    bell: lathe([[0, 0.2], [0.05, 0.2], [0.1, 0.16], [0.13, 0.05], [0.19, 0], [0.17, 0], [0, 0.02]], 32),
    water: new THREE.CircleGeometry(1.3, 56).rotateX(-Math.PI / 2),
  }), [])
  const water = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { t: { value: 0 }, k: { value: 0 }, dry: { value: 0 } },
    vertexShader: `varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 p; uniform float t, k, dry; void main() { float d = length(p); float w = sin(d * 17.0 - t * (3.0 + 5.0 * k)); float foam = smoothstep(0.55, 0.95, w) * smoothstep(1.28, 0.8, d); float edge = smoothstep(1.28, 1.12, d + 0.05 * sin(atan(p.y, p.x) * 5.0 + t * 1.4)); vec3 c = mix(vec3(0.09, 0.48, 0.56), vec3(0.78, 0.95, 0.95), foam * 0.75); gl_FragColor = vec4(c, edge * (0.62 + 0.3 * foam) * (1.0 - dry)); }`,
  }), [])
  useFrame(() => {
    water.uniforms.t.value = pose.t; water.uniforms.k.value = Math.max(pose.walking, pose.alarm, pose.joy); water.uniforms.dry.value = pose.hang
    const calm = 1 - pose.hang
    all.current?.position.set(0, 0.03 + calm * 0.05 * sin(pose.t * 1.7), 0)
    all.current?.rotation.set(0.05 * sin(pose.t * 1.3) + 0.14 * pose.walking * sin(pose.stride * Math.PI * 2), pose.joy * pose.t * 7 % 6.283, 0.075 * sin(pose.t * 1.05) + 0.2 * pose.walking * sin(pose.stride * Math.PI * 2) + pose.alarm * 0.24 * sin(pose.t * 15) + pose.hang * 0.12 * sin(pose.t * 5))
    const ring = Math.max(pose.alarm, pose.joy * 0.8, pose.mood === 'poked' ? 1 - Math.min(1, pose.age) : 0, pose.mood === 'deliver' ? Math.max(0, 1 - pose.age / 1.4) : 0)
    if (bell.current) bell.current.rotation.z = 0.08 * sin(pose.t * 1.6) + ring * 0.85 * sin(pose.t * 17)
    if (clapper.current) clapper.current.position.x = -0.07 * sin(pose.t * 17 + 0.8) * ring
    const on = pose.alarm > 0.3 ? (sin(pose.t * 15) > 0 ? 1.7 : 0.3) : pose.nap > 0.5 ? 0.3 : sin(pose.t * 1.4) > 0.55 ? 1.35 : 0.5
    bulb.color.setRGB(on, 0.38 * on, 0.24 * on)
  })
  return (
    <group>
      <mesh geometry={geo.water} material={water} position={[0, 0.02, 0]} />
      <group ref={all}>
        <mesh geometry={geo.hull} material={red} /><mesh geometry={geo.band} material={cream} /><mesh geometry={geo.top} material={red} />
        <mesh geometry={geo.ring} material={iron} position={[0, 0.3, 0]} />
        <Eyes gap={0.2} size={0.09} position={[0, 0.93, 0.575]} />
        <Mouth position={[0, 0.79, 0.655]} size={0.095} />
        {[0, 1, 2, 3].map((i) => { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; return <mesh key={i} material={iron} position={[Math.cos(a) * 0.21, 1.56, sin(a) * 0.21]} rotation={[sin(a) * -0.28, 0, Math.cos(a) * 0.28]}><capsuleGeometry args={[0.022, 0.46, 4, 8]} /></mesh> })}
        <mesh material={iron} position={[0, 1.81, 0]}><cylinderGeometry args={[0.17, 0.19, 0.05, 24]} /></mesh>
        <mesh material={bulb} position={[0, 1.9, 0]}><sphereGeometry args={[0.105, 20, 14]} /></mesh>
        <group ref={bell} position={[0, 1.76, 0]}><mesh geometry={geo.bell} material={brass} position={[0, -0.24, 0]} /><mesh ref={clapper} material={iron} position={[0, -0.25, 0]}><sphereGeometry args={[0.04, 10, 8]} /></mesh></group>
      </group>
      <Glow color="#ff5a3c" size={1.7} position={[0, 1.92, 0.1]} strength={(p) => (p.alarm > 0.3 ? (sin(p.t * 15) > 0 ? 1.5 : 0.15) : p.nap > 0.5 ? 0.08 : sin(p.t * 1.4) > 0.55 ? 0.75 : 0.12)} />
      <Held position={[1.02, 1.42, 0.35]} />
    </group>
  )
}

export const BODY: Record<BuddyId, () => ReactNode> = { wick: Wick, gus: Gus, pinch: Pinch, bob: Bob }
