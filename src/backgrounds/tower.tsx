import { useMemo } from 'react'
import * as THREE from 'three'

/** One ring of an outline: how wide, how high, and how much light reaches it. */
type Ring = [r: number, y: number, light?: number]

/** Corner points of a shape with `sides` sides and softly rounded corners. Enough sides make it round. */
function outline(sides: number, soft: number) {
  if (sides > 16) return Array.from({ length: sides }, (_, i) => { const a = (i / sides) * Math.PI * 2; return [Math.sin(a), Math.cos(a)] as const })
  const half = Math.PI / sides
  const from = 1 - soft / Math.cos(half)
  return Array.from({ length: sides }, (_, i) => i).flatMap((i) => Array.from({ length: 7 }, (_, k) => {
    const mid = (i * 2 + 1) * half
    const a = mid + ((k / 6) * 2 - 1) * half
    return [Math.sin(mid) * from + Math.sin(a) * soft, Math.cos(mid) * from + Math.cos(a) * soft] as const
  }))
}

/** A solid made by stacking one outline at different sizes. Flat faces stay flat and the edges catch the light. */
function stack(sides: number, soft: number, rings: Ring[]) {
  const o = outline(sides, soft)
  const n = o.length
  const at: number[] = []
  const color: number[] = []
  const index: number[] = []
  rings.forEach(([r, y, light = 1], j) => {
    for (const [x, z] of o) { at.push(x * r, y, z * r); color.push(light, light, light) }
    if (j) for (let i = 0; i < n; i++) { const a = (j - 1) * n + i, b = (j - 1) * n + ((i + 1) % n); index.push(a, b, b + n, a, b + n, a + n) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/** A wall that leans in as it rises, a little more at the foot, and is darker under the ledge that shades it. */
const wall = (from: number, to: number, y0: number, y1: number): Ring[] => Array.from({ length: 25 }, (_, i) => {
  const k = i / 24
  const y = y0 + (y1 - y0) * k
  const shade = 1 - 0.5 * Math.exp((y - y1) * 5.5) - 0.24 * Math.exp((y0 - y) * 3.2)
  return [to + (from - to) * (1 - k) ** 1.18, y, shade]
})
/** A slim ledge with rounded lips. */
const ledge = (inner: number, outer: number, y: number, h: number): Ring[] => {
  const lip = h * 0.22
  return [[inner, y, 0.5], [outer - 0.05, y + h * 0.42, 0.66], [outer, y + h * 0.42 + lip, 0.9], [outer, y + h - lip, 1], [outer - lip * 0.3, y + h - lip * 0.3, 1], [outer - lip, y + h, 1], [outer - lip - 0.01, y + h, 0.95], [inner * 0.55, y + h + 0.01, 0.6]]
}

const BASE = { from: 2.14, to: 1.7, y0: 0.5, y1: 4.24, sides: 4 }
const MID = { from: 1.18, to: 0.96, y0: 4.44, y1: 6.8, sides: 8 }
const TOP = { from: 0.71, to: 0.6, y0: 6.95, y1: 8.56, sides: 64 }

/** Where the front of a wall is at a given height, and how far it leans. */
function front(t: typeof BASE, y: number) {
  const flat = t.sides > 16 ? 1 : Math.cos(Math.PI / t.sides)
  const at = (h: number) => (t.to + (t.from - t.to) * (1 - (h - t.y0) / (t.y1 - t.y0)) ** 1.18) * flat
  return { z: at(y), lean: Math.atan((at(y + 0.05) - at(y - 0.05)) / 0.1) }
}

export function useStone() {
  return useMemo(() => ({
    wall: new THREE.MeshStandardMaterial({ roughness: 0.78, vertexColors: true }),
    trim: new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25, vertexColors: true }),
    rail: new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }),
    recess: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
    pane: new THREE.MeshBasicMaterial(),
    land: new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }),
  }), [])
}
export type Stone = ReturnType<typeof useStone>

/** A tall slot with a round top. The light sits a little way in. */
function Slot({ s, on, y, w, h }: { s: Stone; on: typeof BASE; y: number; w: number; h: number }) {
  const g = useMemo(() => {
    const make = (w: number, h: number) => { const a = new THREE.Shape(); a.moveTo(-w / 2, 0); a.lineTo(-w / 2, h - w / 2); a.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); a.lineTo(w / 2, 0); a.closePath(); return new THREE.ShapeGeometry(a, 20) }
    return [make(w * 1.42, h + w * 0.42), make(w, h)] as const
  }, [w, h])
  const { z, lean } = front(on, y + h / 2)
  return <group position={[0, y, z - (h / 2) * Math.tan(lean)]} rotation-x={lean}><mesh geometry={g[0]} material={s.recess} position={[0, -w * 0.21, 0.012]} /><mesh geometry={g[1]} material={s.pane} position={[0, 0, 0.024]} /></group>
}

/** Many of the same small thing standing in a circle, drawn in one go. */
function Around({ n, r, y, geometry, material }: { n: number; r: number; y: number; geometry: THREE.BufferGeometry; material: THREE.Material }) {
  const set = (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const o = new THREE.Object3D()
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI * 2; o.position.set(Math.sin(a) * r, y, Math.cos(a) * r); o.rotation.y = a; o.updateMatrix(); m.setMatrixAt(i, o.matrix) }
    m.instanceMatrix.needsUpdate = true
  }
  return <instancedMesh ref={set} args={[geometry, material, n]} frustumCulled={false} />
}
const Rail = ({ r, y, w, m }: { r: number; y: number; w: number; m: THREE.Material }) => <mesh material={m} position={[0, y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[r, w, 8, 72]} /></mesh>

/** Three towers in one: square, then eight-sided, then round, as at Alexandria. The light turns with `lens`. */
export function Tower({ s, lens, lamp, told }: { s: Stone; lens: React.RefObject<THREE.Group | null>; /** The color of the light, and how much of it shows in the glass itself. */ lamp: { value: THREE.Color }; told: { value: number } }) {
  const g = useMemo(() => {
    // The ring lens inside the lamp room, cut into ridges like the real ones.
    const ridges = [new THREE.Vector2(0.1, 0)]
    for (let i = 0; i <= 11; i++) { const y = (i / 11) * 0.9; const r = 0.18 + 0.14 * Math.sin((i / 11) * Math.PI); ridges.push(new THREE.Vector2(r, y), new THREE.Vector2(r + 0.035, y + 0.04)) }
    ridges.push(new THREE.Vector2(0.08, 0.96))
    const roof = new THREE.SplineCurve([[0.7, 10.33], [0.63, 10.52], [0.48, 10.7], [0.27, 10.83], [0.12, 10.91], [0.055, 11.02]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(28)
    const cap: Ring[] = [[0.5, 10.2, 0.5], [0.76, 10.22, 0.7], [0.78, 10.25, 1], [0.78, 10.29, 1], [0.75, 10.32, 1], ...roof.map((p): Ring => [p.x, p.y]), [0.05, 11.05], ...Array.from({ length: 9 }, (_, i): Ring => [0.03 + 0.075 * Math.sin((i / 8) * Math.PI), 11.06 + (i / 8) * 0.16]), [0.022, 11.24], [0.006, 11.86]]
    return {
      foot: stack(4, 0.1, [[2.6, -0.8, 0.5], [2.52, 0.34, 0.85], [2.51, 0.43, 1], [2.47, 0.48, 1], [2.4, 0.5, 1], [1.4, 0.51, 0.62]]),
      base: stack(4, 0.1, wall(BASE.from, BASE.to, BASE.y0, BASE.y1)), brim: stack(4, 0.11, ledge(1.68, 2.0, 4.2, 0.26)),
      mid: stack(8, 0.1, wall(MID.from, MID.to, MID.y0, MID.y1)), rim: stack(8, 0.12, ledge(0.95, 1.2, 6.76, 0.22)),
      top: stack(TOP.sides, 0, wall(TOP.from, TOP.to, TOP.y0, TOP.y1)), deck: stack(64, 0, ledge(0.6, 1.02, 8.52, 0.24)),
      sill: stack(64, 0, [[0.62, 8.74, 0.6], [0.62, 8.96, 1], [0.6, 8.99, 1], [0.3, 9, 0.8]]), cap: stack(64, 0, cap),
      lens: new THREE.LatheGeometry(ridges, 48), post: new THREE.CylinderGeometry(0.01, 0.01, 0.34, 6), bar: new THREE.BoxGeometry(0.026, 1.24, 0.034),
    }
  }, [])
  const glass = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false }), [])
  const fire = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { lamp, told },
    vertexShader: `varying vec3 n, v, p; void main() { p = position; vec4 m = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-m.xyz); gl_Position = projectionMatrix * m; }`,
    // Every ridge of the glass has a hot side and an amber side, so the lamp reads as cut glass and not as a white block.
    fragmentShader: `varying vec3 n, v, p; uniform vec3 lamp; uniform float told; void main() { float f = max(dot(normalize(n), normalize(v)), 0.0); float ridge = 0.5 + 0.5 * sin(p.y * 76.0); float mid = exp(-pow((p.y - 0.48) * 3.2, 2.0)); vec3 c = mix(vec3(0.98, 0.6, 0.22), vec3(1.0, 0.89, 0.58), f * (0.55 + 0.45 * ridge)); c = mix(c, mix(lamp * 0.92, mix(lamp, vec3(1.0), 0.45), f * (0.55 + 0.45 * ridge)), told); gl_FragColor = vec4(mix(c, vec3(1.0, 0.98, 0.92), mid * pow(f, 2.0) * (0.65 + 0.35 * ridge) * (1.0 - 0.45 * told)), 1.0); }`,
  }), [lamp, told])
  return (
    <group position={[0, 1.7, 0]}>
      {([['foot', s.wall], ['base', s.wall], ['mid', s.wall], ['top', s.wall], ['brim', s.trim], ['rim', s.trim], ['deck', s.trim], ['sill', s.trim], ['cap', s.trim]] as const).map(([k, m]) => <mesh key={k} geometry={g[k]} material={m} castShadow receiveShadow />)}
      <Around n={24} r={1.05} y={7.14} geometry={g.post} material={s.rail} /><Rail r={1.05} y={7.3} w={0.016} m={s.rail} />
      <Around n={28} r={0.95} y={8.92} geometry={g.post} material={s.rail} /><Rail r={0.95} y={9.09} w={0.017} m={s.rail} /><Rail r={0.95} y={8.93} w={0.007} m={s.rail} />
      <group ref={lens} position={[0, 9.12, 0]}><mesh geometry={g.lens} material={fire} /></group>
      <mesh material={glass} position={[0, 9.6, 0]}><cylinderGeometry args={[0.55, 0.55, 1.24, 48, 1, true]} /></mesh>
      <Around n={8} r={0.555} y={9.6} geometry={g.bar} material={s.rail} />
      <Slot s={s} on={BASE} y={0.52} w={0.4} h={0.92} /><Slot s={s} on={BASE} y={2.2} w={0.15} h={0.46} /><Slot s={s} on={BASE} y={3.2} w={0.15} h={0.46} />
      <Slot s={s} on={MID} y={4.96} w={0.13} h={0.4} /><Slot s={s} on={MID} y={5.86} w={0.13} h={0.4} /><Slot s={s} on={TOP} y={7.6} w={0.1} h={0.34} />
    </group>
  )
}

/** Low, sea-worn rock: broad planes with soft edges, dark where the water reaches it. */
export function rock(size: number, seed: number, flat: number, detail = 14) {
  const g = new THREE.IcosahedronGeometry(size, detail)
  const p = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const color = new Float32Array(p.count * 3)
  // A few cutting planes shave the ball down, which leaves faces like split stone.
  const cuts = Array.from({ length: 26 }, (_, i) => { const r = (k: number) => { const x = Math.sin((i + 1) * k + seed * 7.3) * 43758.5; return x - Math.floor(x) }; const a = r(12.9) * Math.PI * 2, u = -0.1 + 1.05 * r(78.2); return { n: new THREE.Vector3(Math.cos(a) * Math.sqrt(1 - Math.min(1, u * u)), u, Math.sin(a) * Math.sqrt(1 - Math.min(1, u * u))).normalize(), d: 0.74 + 0.2 * r(37.7) } })
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize()
    let far = 1
    for (const c of cuts) { const k = v.dot(c.n); if (k > 0) { const at = c.d / k; const h = Math.max(0, 0.05 - Math.abs(far - at)) / 0.05; far = Math.min(far, at) - h * h * 0.0125 } }
    const y = v.y * far * size * (v.y > 0 ? flat : 0.5)
    p.setXYZ(i, v.x * far * size, y, v.z * far * size)
    color.fill(0.42 + 0.58 * Math.min(1, Math.max(0, (y - 0.42) / 0.55)), i * 3, i * 3 + 3)
  }
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  g.computeVertexNormals()
  return g
}
