import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { NOISE } from './glsl'

const BUMP = /* glsl */ `
vec3 raised(vec3 n, float h, float k) { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 a = cross(sy, n), b = cross(n, sx); float det = dot(sx, a); return normalize(abs(det) * n - k * sign(det) * (dFdx(h) * a + dFdy(h) * b)); }`

/** Adds drawing to a normal lit material, so it still takes the lamp, the moon and the sky. */
function dressed(m: THREE.MeshStandardMaterial, body: string, extra: Record<string, { value: unknown }> = {}, decl = '') {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, extra)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 sUv; varying vec3 sPos, sWorld, sUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nsUv = uv; sPos = position; sWorld = (modelMatrix * vec4(position, 1.0)).xyz; sUp = normalize(mat3(modelMatrix) * normal);')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 sUv; varying vec3 sPos, sWorld, sUp; ${decl}\n${NOISE}`).replace('void main() {', `${BUMP}\nvoid main() { float up = 0.0; float raise = 0.0;`).replace('#include <color_fragment>', `#include <color_fragment>\n${body}`).replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = raised(normal, up, raise);')
  }
  m.customProgramCacheKey = () => body
  return m
}

/** Cut stone laid in courses. `cols` blocks around, `rows` high, with the wall darker where a ledge keeps the light off it. */
const masonry = (rows: number, cols: number, wide: number) => dressed(new THREE.MeshStandardMaterial({ roughness: 0.92 }), `
  vec2 g = vec2(sUv.x * ${cols.toFixed(1)}, sUv.y * ${rows.toFixed(1)}); g.x += 0.5 * mod(floor(g.y), 2.0) + 0.13 * hash(vec2(floor(g.y), 3.0)); vec2 id = floor(g), f = fract(g);
  float gap = min(min(f.x, 1.0 - f.x) * ${wide.toFixed(2)}, min(f.y, 1.0 - f.y)); float fine = 1.0 - smoothstep(0.16, 0.5, fwidth(g.y));
  float block = mix(0.94, smoothstep(0.01, 0.07, gap), fine);
  diffuseColor.rgb *= mix(0.6, 1.0, block) * (0.86 + 0.24 * mix(0.5, hash(id), 0.35 + 0.65 * fine));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.06, 0.95, 0.8), hash(id + 9.0) * 0.5);
  float rain = noise(vec2(sUv.x * ${(cols * 1.7).toFixed(1)}, sUv.y * 1.6 + 4.0)); diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.5, 0.95, rain) * smoothstep(0.1, 0.95, sUv.y);
  diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.0, 0.13, 1.0 - sUv.y)) * mix(0.78, 1.0, smoothstep(0.0, 0.25, sUv.y));
  up = block * 0.026 + noise(g * 7.0) * 0.012 * fine; raise = 1.0;`)

export function useStone() {
  return useMemo(() => {
    const grass = { value: new THREE.Color('#3d5a3a') }
    const lit = (c: string) => new THREE.MeshBasicMaterial({ color: c })
    return {
      base: masonry(17, 22, 1.7), mid: masonry(12, 24, 1.5), top: masonry(8, 18, 1.5), wall: masonry(7, 20, 1.6),
      ledge: new THREE.MeshStandardMaterial({ roughness: 0.8 }),
      iron: new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.35 }),
      dome: dressed(new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.45 }), `float a = abs(fract(atan(sPos.x, sPos.z) / 6.2831853 * 12.0) - 0.5) * 2.0; float rib = smoothstep(0.82, 0.95, a); diffuseColor.rgb *= 0.86 + 0.34 * rib; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 1.12, 1.0) + 0.02, smoothstep(0.42, 0.8, noise(sPos.xz * 7.0 + sPos.y * 3.0)) * 0.55); up = rib * 0.03; raise = 1.0;`),
      tiles: dressed(new THREE.MeshStandardMaterial({ roughness: 0.85 }), `vec2 g = vec2(sPos.z * 9.0, sWorld.y * 11.0); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 f = fract(g); diffuseColor.rgb *= (0.76 + 0.34 * hash(floor(g))) * mix(0.62, 1.0, smoothstep(0.0, 0.22, f.y)); up = f.y * 0.03; raise = 1.0;`),
      land: dressed(new THREE.MeshStandardMaterial({ roughness: 0.96, flatShading: true }), `
        float n = noise(sWorld.xz * 1.3) * 0.6 + noise(sWorld.xz * 4.1 + sWorld.y * 3.0) * 0.4; float bands = noise(vec2(sWorld.y * 5.0 + n * 1.6, n * 2.0));
        diffuseColor.rgb *= 0.7 + 0.42 * n + 0.2 * (bands - 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, grass, smoothstep(0.72, 0.93, sUp.y) * smoothstep(0.75, 1.5, sWorld.y + n * 0.8 - 0.2) * 0.85);
        diffuseColor.rgb *= mix(0.4, 1.0, smoothstep(0.12, 0.62, sWorld.y + (n - 0.5) * 0.45)); up = n * 0.09 + noise(sWorld.xz * 11.0 + sWorld.y * 9.0) * 0.03; raise = 0.8;`, { grass }, 'uniform vec3 grass;'),
      grass,
      wood: new THREE.MeshStandardMaterial({ color: '#6b4c34', roughness: 0.9 }),
      pane: lit('#ffd58a'), dark: new THREE.MeshStandardMaterial({ color: '#151b1d', roughness: 0.7 }),
    }
  }, [])
}
export type Stone = ReturnType<typeof useStone>

/** A window or door with a round top, set back in a stone frame. */
function Arch({ s, at, w, h, door, turn = 0 }: { s: Stone; at: [number, number, number]; w: number; h: number; door?: boolean; turn?: number }) {
  const g = useMemo(() => {
    const shape = (w: number, h: number) => { const a = new THREE.Shape(); a.moveTo(-w / 2, 0); a.lineTo(-w / 2, h - w / 2); a.absarc(0, h - w / 2, w / 2, Math.PI, 0, true); a.lineTo(w / 2, 0); a.closePath(); return a }
    const frame = shape(w * 1.5, h + w * 0.32); frame.holes.push(new THREE.Path(shape(w, h).getPoints(14)))
    return { frame: new THREE.ExtrudeGeometry(frame, { depth: 0.09, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 14 }), pane: new THREE.ShapeGeometry(shape(w, h), 14) }
  }, [w, h])
  return (
    <group position={at} rotation-y={turn}>
      <mesh geometry={g.frame} material={s.ledge} position-z={-0.03} />
      <mesh geometry={g.pane} material={door ? s.wood : s.pane} position-z={0.012} />
      {door ? <mesh material={s.dark} position={[0, h * 0.45, 0.02]}><boxGeometry args={[0.02, h * 0.86, 0.01]} /></mesh>
        : <><mesh material={s.dark} position={[0, h * 0.5, 0.02]}><boxGeometry args={[0.022, h, 0.012]} /></mesh><mesh material={s.dark} position={[0, h * 0.5, 0.02]}><boxGeometry args={[w, 0.022, 0.012]} /></mesh></>}
    </group>
  )
}

/** Many of the same small thing standing in a circle, drawn in one go. */
function Around({ n, r, y, geometry, material, lean = 0, off = 0 }: { n: number; r: number; y: number; geometry: THREE.BufferGeometry; material: THREE.Material; lean?: number; off?: number }) {
  const set = (m: THREE.InstancedMesh | null) => {
    if (!m) return
    const o = new THREE.Object3D()
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + off; o.position.set(Math.sin(a) * r, y, Math.cos(a) * r); o.rotation.set(lean, a, 0, 'YXZ'); o.updateMatrix(); m.setMatrixAt(i, o.matrix) }
    m.instanceMatrix.needsUpdate = true
  }
  return <instancedMesh ref={set} args={[geometry, material, n]} frustumCulled={false} />
}

const lathe = (p: [number, number][], n = 48) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), n)

/** Three towers in one: square, then eight-sided, then round, as at Alexandria. The light turns with `lens`. */
export function Tower({ s, lens }: { s: Stone; lens: React.RefObject<THREE.Group | null> }) {
  const g = useMemo(() => {
    // The big ring lens inside the lamp room, cut into ridges like the real ones.
    const ridges: [number, number][] = [[0.1, 0]]
    for (let i = 0; i <= 13; i++) { const y = (i / 13) * 0.92; const bulge = 0.2 + 0.13 * Math.sin((i / 13) * Math.PI); ridges.push([bulge, y], [bulge + 0.045, y + 0.035]) }
    ridges.push([0.1, 0.96])
    return {
      lens: lathe(ridges, 40), corbel: new RoundedBoxGeometry(0.11, 0.17, 0.2, 2, 0.02), small: new RoundedBoxGeometry(0.075, 0.12, 0.14, 2, 0.015), post: new THREE.CylinderGeometry(0.012, 0.012, 0.36, 5), mullion: new THREE.BoxGeometry(0.035, 1.12, 0.045), merlon: new RoundedBoxGeometry(0.2, 0.2, 0.12, 2, 0.02),
      dome: lathe([[0.66, 0], [0.665, 0.05], [0.63, 0.1], [0.6, 0.2], [0.52, 0.34], [0.38, 0.46], [0.2, 0.54], [0.12, 0.57], [0.12, 0.66], [0.17, 0.69], [0.12, 0.75], [0, 0.78]], 60),
      square: (a: number, b: number, h: number) => new THREE.CylinderGeometry(a, b, h, 4, 1).rotateY(Math.PI / 4),
      horn: lathe([[0, 0.5], [0.035, 0.44], [0.03, 0.36], [0.065, 0.3], [0.05, 0.22], [0.1, 0.06], [0.1, 0], [0, 0]], 14),
    }
  }, [])
  const tiers = useMemo(() => ({ foot: g.square(2.5, 2.72, 0.62), base: g.square(1.72, 2.1, 3.7), brim: g.square(2.02, 1.84, 0.2), rim: g.square(2.1, 2.1, 0.09) }), [g])
  const glass = useMemo(() => new THREE.MeshBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }), [])
  const fire = useMemo(() => new THREE.ShaderMaterial({
    uniforms: {}, vertexShader: `varying vec3 n, v, p; void main() { p = position; vec4 m = modelViewMatrix * vec4(position, 1.0); n = normalize(normalMatrix * normal); v = normalize(-m.xyz); gl_Position = projectionMatrix * m; }`,
    // Every ridge of the glass has a hot side and an amber side, so the lamp reads as cut glass and not as a white block.
    fragmentShader: `varying vec3 n, v, p; void main() { float f = max(dot(normalize(n), normalize(v)), 0.0); float ridge = 0.5 + 0.5 * sin(p.y * 88.0); float mid = exp(-pow((p.y - 0.48) * 3.4, 2.0)); vec3 c = mix(vec3(0.96, 0.52, 0.16), vec3(1.0, 0.86, 0.5), f * (0.45 + 0.55 * ridge)); gl_FragColor = vec4(mix(c, vec3(1.0, 0.98, 0.9), mid * pow(f, 2.5) * (0.55 + 0.45 * ridge)), 1.0); }`,
  }), [])
  return (
    <group position={[0, 1.7, 0]}>
      <mesh geometry={tiers.foot} material={s.wall} position={[0, 0.2, 0]} />
      <mesh geometry={tiers.base} material={s.base} position={[0, 2.35, 0]} />
      {[0, 1, 2, 3].map((k) => <group key={k} rotation-y={(k * Math.PI) / 2}>{[-3, -2, -1, 0, 1, 2, 3].map((i) => <mesh key={i} geometry={g.corbel} material={s.ledge} position={[i * 0.36, 4.1, 1.24]} />)}{[-2.5, -1.5, -0.5, 0.5, 1.5, 2.5].map((i) => <mesh key={i} geometry={g.merlon} material={s.ledge} position={[i * 0.44, 4.55, 1.4]} />)}</group>)}
      <mesh geometry={tiers.brim} material={s.ledge} position={[0, 4.28, 0]} /><mesh geometry={tiers.rim} material={s.ledge} position={[0, 4.42, 0]} />
      <Around n={4} r={1.98} y={4.46} geometry={g.horn} material={s.iron} off={Math.PI / 4} />
      <mesh material={s.mid} position={[0, 5.6, 0]} rotation-y={Math.PI / 8}><cylinderGeometry args={[0.97, 1.16, 2.4, 8, 1]} /></mesh>
      <Around n={16} r={0.99} y={6.66} geometry={g.small} material={s.ledge} off={Math.PI / 16} />
      <mesh material={s.ledge} position={[0, 6.8, 0]} rotation-y={Math.PI / 8}><cylinderGeometry args={[1.18, 1.08, 0.13, 8]} /></mesh>
      <mesh material={s.ledge} position={[0, 6.89, 0]} rotation-y={Math.PI / 8}><cylinderGeometry args={[1.22, 1.22, 0.06, 8]} /></mesh>
      <Around n={24} r={1.13} y={7.09} geometry={g.post} material={s.iron} />
      {[7.02, 7.15, 7.27].map((y) => <mesh key={y} material={s.iron} position={[0, y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[1.13, y > 7.2 ? 0.021 : 0.01, 6, 48]} /></mesh>)}
      <mesh material={s.top} position={[0, 7.72, 0]}><cylinderGeometry args={[0.62, 0.72, 1.66, 40, 1]} /></mesh>
      <Around n={14} r={0.7} y={8.44} geometry={g.small} material={s.ledge} />
      <mesh material={s.ledge} position={[0, 8.6, 0]}><cylinderGeometry args={[0.98, 0.84, 0.12, 40]} /></mesh>
      <mesh material={s.iron} position={[0, 8.69, 0]}><cylinderGeometry args={[1.02, 1.02, 0.05, 40]} /></mesh>
      <Around n={20} r={0.95} y={8.89} geometry={g.post} material={s.iron} />
      {[8.83, 8.95, 9.07].map((y) => <mesh key={y} material={s.iron} position={[0, y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.95, y > 9 ? 0.02 : 0.009, 6, 44]} /></mesh>)}
      {/* The lamp room */}
      <mesh material={s.iron} position={[0, 8.83, 0]}><cylinderGeometry args={[0.55, 0.6, 0.3, 40]} /></mesh>
      <group ref={lens} position={[0, 9.13, 0]}><mesh geometry={g.lens} material={fire} /></group>
      <mesh material={glass} position={[0, 9.62, 0]}><cylinderGeometry args={[0.54, 0.54, 1.12, 32, 1, true]} /></mesh>
      <Around n={10} r={0.54} y={9.62} geometry={g.mullion} material={s.iron} off={Math.PI / 10} />
      {[9.05, 9.62, 10.17].map((y) => <mesh key={y} material={s.iron} position={[0, y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[0.545, y === 9.62 ? 0.012 : 0.028, 6, 40]} /></mesh>)}
      <mesh geometry={g.dome} material={s.dome} position={[0, 10.18, 0]} />
      <mesh material={s.iron} position={[0, 11.28, 0]}><cylinderGeometry args={[0.012, 0.018, 0.7, 6]} /></mesh>
      <group position={[0, 11.36, 0]} rotation-y={-0.5}><mesh material={s.iron}><boxGeometry args={[0.5, 0.018, 0.018]} /></mesh><mesh material={s.iron} position={[0.28, 0, 0]} rotation-z={-Math.PI / 2}><coneGeometry args={[0.05, 0.12, 4]} /></mesh><mesh material={s.iron} position={[-0.2, 0.03, 0]}><boxGeometry args={[0.13, 0.12, 0.012]} /></mesh></group>
      {/* Openings */}
      <Arch s={s} at={[0, 0.52, 1.47]} w={0.5} h={1.0} door /><Arch s={s} at={[0, 2.05, 1.385]} w={0.22} h={0.5} /><Arch s={s} at={[0, 3.1, 1.31]} w={0.22} h={0.5} />
      {[-0.72, 0.72].map((x) => <Arch key={x} s={s} at={[x, 2.05, 1.385]} w={0.17} h={0.4} />)}
      <Arch s={s} at={[0, 4.85, 1.06]} w={0.2} h={0.42} /><Arch s={s} at={[0, 5.75, 0.985]} w={0.2} h={0.42} /><Arch s={s} at={[0, 7.42, 0.7]} w={0.16} h={0.38} />
      {[0, 1, 2, 3].map((i) => <mesh key={i} material={s.ledge} position={[0, 0.42 - i * 0.12, 1.75 + i * 0.2]}><boxGeometry args={[1.0 + i * 0.16, 0.12, 0.3]} /></mesh>)}
    </group>
  )
}

/** The keeper's house. Someone is home when it is dark. */
export function House({ s, smoke }: { s: Stone; smoke: { t: { value: number }; low: { value: THREE.Color } } }) {
  const g = useMemo(() => {
    const gable = new THREE.Shape([new THREE.Vector2(-0.95, 0), new THREE.Vector2(0.95, 0), new THREE.Vector2(0.95, 1.05), new THREE.Vector2(0, 1.85), new THREE.Vector2(-0.95, 1.05)])
    const wall = new THREE.ExtrudeGeometry(gable, { depth: 2.4, bevelEnabled: false }).translate(0, 0, -1.2)
    // Stone courses follow the wall's own size.
    const p = wall.attributes.position as THREE.BufferAttribute, n = wall.attributes.normal as THREE.BufferAttribute, uv = wall.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.abs(n.getZ(i)) > 0.5 ? p.getX(i) : p.getZ(i)) / 4 + 0.5, p.getY(i) / 2.2)
    return { wall, roof: new RoundedBoxGeometry(1.36, 0.1, 2.75, 2, 0.03) }
  }, [])
  const puff = useMemo(() => new THREE.ShaderMaterial({
    uniforms: smoke, transparent: true, depthWrite: false,
    vertexShader: `attribute float seed; uniform float t; varying float a; varying vec2 q; void main() { float k = fract(t * 0.06 + seed); a = smoothstep(0.0, 0.2, k) * (1.0 - k); q = uv * 2.0 - 1.0; vec3 at = vec3(k * k * 2.6 + 0.25 * sin(k * 9.0 + seed * 20.0), k * 3.6, 0.0); vec4 c = modelViewMatrix * vec4(at, 1.0); c.xy += position.xy * (0.25 + 1.1 * k); gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying float a; varying vec2 q; uniform vec3 low; void main() { gl_FragColor = vec4(mix(low, vec3(1.0), 0.35), a * 0.2 * smoothstep(1.0, 0.0, length(q))); }`,
  }), [smoke])
  const puffs = useMemo(() => { const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1) as unknown as THREE.InstancedBufferGeometry); g.instanceCount = 8; g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: 8 }, (_, i) => i / 8)), 1)); return g }, [])
  return (
    <group position={[-3.7, 1.36, 0.9]} rotation-y={0.5}>
      <mesh geometry={g.wall} material={s.wall} />
      {[-1, 1].map((k) => <mesh key={k} geometry={g.roof} material={s.tiles} position={[k * 0.52, 1.47, 0]} rotation-z={k * -0.7} />)}
      <mesh material={s.wall} position={[0.45, 1.95, -0.7]}><boxGeometry args={[0.34, 0.9, 0.34]} /></mesh><mesh material={s.ledge} position={[0.45, 2.42, -0.7]}><boxGeometry args={[0.44, 0.08, 0.44]} /></mesh>
      <mesh geometry={puffs} material={puff} position={[0.45, 2.5, -0.7]} frustumCulled={false} />
      <Arch s={s} at={[0, 0, 1.21]} w={0.38} h={0.8} door />{[-0.6, 0.6].map((x) => <Arch key={x} s={s} at={[x, 0.36, 1.21]} w={0.24} h={0.42} />)}
      {[-0.6, 0.45].map((z) => <Arch key={z} s={s} at={[0.96, 0.36, z]} w={0.26} h={0.42} turn={Math.PI / 2} />)}
    </group>
  )
}

/** A landing with a rowing boat that rides the swell. */
export function Landing({ s, t }: { s: Stone; t: { value: number } }) {
  const boat = useRef<THREE.Group>(null)
  const hull = useMemo(() => { const g = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.95, 0.42, 0.4); const p = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.16 * (p.getX(i) / 0.95) ** 2); g.computeVertexNormals(); return g }, [])
  const wood = useMemo(() => new THREE.MeshStandardMaterial({ color: '#8d3b2f', roughness: 0.7, side: THREE.DoubleSide }), [])
  useFrame(() => { boat.current?.position.set(4.7, 0.16 + 0.09 * Math.sin(t.value * 0.9), 6.6); boat.current?.rotation.set(0.05 * Math.sin(t.value * 1.1), 0.35, 0.06 * Math.sin(t.value * 0.8 + 1)) })
  return (
    <group>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => <mesh key={i} material={s.wood} position={[3.1, 0.62, 4.1 + i * 0.4]}><boxGeometry args={[1.0, 0.07, 0.33]} /></mesh>)}
      {[[2.65, 4.4], [3.55, 4.4], [2.65, 6.4], [3.55, 6.4]].map(([x, z], i) => <mesh key={i} material={s.wood} position={[x!, 0.4, z!]}><cylinderGeometry args={[0.055, 0.06, 1.3, 8]} /></mesh>)}
      <mesh material={s.pane} position={[3.55, 1.12, 6.4]}><sphereGeometry args={[0.075, 14, 10]} /></mesh>
      <group ref={boat}><mesh geometry={hull} material={wood} /><mesh material={s.wood} position={[0.15, 0.02, 0]}><boxGeometry args={[0.16, 0.04, 0.72]} /></mesh><mesh material={s.wood} position={[-0.4, 0.04, 0]}><boxGeometry args={[0.16, 0.04, 0.6]} /></mesh></group>
    </group>
  )
}

/** Weathered rock: broad shoulders first, then cracks. */
export function rock(size: number, seed: number, flat: number, detail = 14) {
  const g = new THREE.IcosahedronGeometry(size, detail)
  const p = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const wave = (x: number, y: number, z: number) => Math.sin(x * 1.3 + seed) * Math.cos(z * 1.7 + seed * 2) + 0.5 * Math.sin(y * 2.9 + x * 2.1 + seed * 3) + 0.3 * Math.sin(z * 5.1 - x * 3.7 + seed) + 0.17 * Math.sin(x * 9.3 + z * 7.7 + y * 8.1)
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).divideScalar(size)
    const k = 1 + 0.13 * wave(v.x * 2.4, v.y * 2.4, v.z * 2.4)
    // Steps in the height give ledges, the way sea rock breaks.
    let y = v.y > 0 ? v.y * flat : v.y * 0.5
    y = y * 0.62 + 0.38 * (Math.round(y * 9 + 0.35 * wave(v.x * 3, 1, v.z * 3)) / 9)
    p.setXYZ(i, v.x * size * k, y * size * k, v.z * size * k)
  }
  g.computeVertexNormals()
  return g
}
