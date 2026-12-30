import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { box, clay, horn, turned } from '../buddies/parts'
import type { Wear } from './state'

/** Clothes and things to carry. They hang on the same places every body already has for a nightcap and headphones. */
export const WearNow = createContext<Wear | null>(null)
type P3 = [number, number, number]
const M = () => ({ red: clay('#e8483f', 0.45), blue: clay('#3f64b8', 0.6, 0, 0.2), navy: clay('#22365c', 0.55), cream: clay('#fff6e4', 0.6, 0, 0.2), gold: clay('#ffc23d', 0.24, 0.45), dark: clay('#232f38', 0.35, 0, 0.8), plum: clay('#7b4fb5', 0.55), pink: clay('#ff8fb4', 0.5), green: clay('#5fae6b', 0.5), wood: clay('#9a6a3e', 0.6, 0, 0.2), steel: clay('#aebcc6', 0.3, 0.6), glass: new THREE.MeshPhysicalMaterial({ color: '#8fd7ff', roughness: 0.05, transparent: true, opacity: 0.28, clearcoat: 1 }) })
let mats: ReturnType<typeof M> | null = null
const paint = () => (mats ??= M())
const B = ({ at, s, m, r = 0.02, rot }: { at: P3; s: P3; m: THREE.Material; r?: number; rot?: P3 }) => { const g = useMade(() => box(...s, r), [s.join(), r]); return <mesh geometry={g} material={m} position={at} rotation={rot} /> } // eslint-disable-line react-hooks/exhaustive-deps
/** Clothes are changed often, so what the last ones were made of is given back. */
const useMade = <T,>(make: () => T, on: unknown[]): T => {
  const made = useMemo(make, on) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { for (const g of Array.isArray(made) || !(made instanceof THREE.BufferGeometry) ? Object.values(made as object) : [made]) if (g instanceof THREE.BufferGeometry) g.dispose() }, [made])
  return made
}
const star = (r: number, deep: number) => { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, q = i % 2 ? r * 0.48 : r; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q) } s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: deep, bevelEnabled: true, bevelSize: r * 0.12, bevelThickness: r * 0.12, bevelSegments: 3 }) }

function Hat({ kind, r }: { kind: Wear['hat']; r: number }) {
  const p = paint()
  const g = useMade(() => {
    switch (kind) {
      case 'beanie': return [turned([[0, r * 0.98], [r * 0.6, r * 0.86], [r * 1.02, r * 0.35], [r * 1.05, 0]]), new THREE.TorusGeometry(r * 1.03, r * 0.17, 14, 44).rotateX(Math.PI / 2)]
      case 'crown': { const s = new THREE.Shape(); const n = 40; s.moveTo(-Math.PI, 0); s.lineTo(Math.PI, 0); for (let i = n; i >= 0; i--) s.lineTo((i / n - 0.5) * Math.PI * 2, r * (0.5 + 0.34 * Math.abs(((i / n) * 5 * 2) % 2 - 1))); const e = new THREE.ExtrudeGeometry(s, { depth: r * 0.09, bevelEnabled: false, curveSegments: 1, steps: 1 }); const q = e.attributes.position!; for (let i = 0; i < q.count; i++) { const a = q.getX(i), d = r * 0.92 + q.getZ(i) + q.getY(i) * 0.12; q.setXYZ(i, Math.sin(a) * d, q.getY(i), Math.cos(a) * d) } e.computeVertexNormals(); return [e] }
      case 'wizard': return [horn([[0, -0.02, 0], [0, r * 1.2, 0], [r * 0.12, r * 2, 0], [r * 0.5, r * 2.5, 0]], r * 0.98, r * 0.08, 0.9, 28, 30), new THREE.CylinderGeometry(r * 1.62, r * 1.7, r * 0.1, 44), star(r * 0.24, 0.02)]
      case 'party': return [new THREE.ConeGeometry(r * 0.72, r * 2.1, 32).translate(0, r, 0)]
      case 'santa': return [horn([[0, -0.06, 0], [0, r * 0.7, 0], [r * 0.45, r * 1.25, 0.04], [r * 1.15, r * 1.1, 0.1], [r * 1.5, r * 0.55, 0.14]], r * 1.02, r * 0.16, 1.15, 28, 30), new THREE.TorusGeometry(r, r * 0.24, 14, 44).rotateX(Math.PI / 2)]
      case 'captain': return [turned([[0, r * 0.72], [r * 1.1, r * 0.7], [r * 1.32, r * 0.5], [r * 1.02, r * 0.24], [r * 1.0, 0]]), new THREE.TorusGeometry(r * 0.98, r * 0.14, 12, 44).rotateX(Math.PI / 2), new THREE.CylinderGeometry(r * 1.32, r * 1.38, r * 0.07, 32, 1, false, -0.95, 1.9)]
      case 'helmet': return [new THREE.SphereGeometry(r * 1.18, 32, 18, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.TorusGeometry(r * 1.18, r * 0.12, 12, 44).rotateX(Math.PI / 2), new THREE.CapsuleGeometry(r * 0.12, r * 1.4, 4, 12).rotateX(Math.PI / 2)]
      case 'hood': return [horn([[0, -r * 0.2, -r * 0.15], [0, r * 0.6, -r * 0.2], [0, r * 0.95, -r * 0.7]], r * 1.22, r * 0.2, 1.1, 28, 24), new THREE.TorusGeometry(r * 1.15, r * 0.16, 14, 44).rotateX(Math.PI / 2 - 0.12)]
      default: return []
    }
  }, [kind, r])
  switch (kind) {
    case 'beanie': return <><mesh geometry={g[0]} material={p.blue} /><mesh geometry={g[1]} material={p.cream} /><mesh material={p.cream} position={[0, r * 1.08, 0]}><sphereGeometry args={[r * 0.24, 18, 14]} /></mesh></>
    case 'crown': return <><mesh geometry={g[0]} material={p.gold} />{[0, 1, 2, 3, 4].map((i) => <mesh key={i} material={i % 2 ? p.red : p.blue} position={[Math.sin(i * 1.2566) * r * 1.03, r * 0.24, Math.cos(i * 1.2566) * r * 1.03]}><sphereGeometry args={[r * 0.1, 12, 10]} /></mesh>)}</>
    case 'wizard': return <><mesh geometry={g[0]} material={p.plum} /><mesh geometry={g[1]} material={p.plum} /><mesh geometry={g[2]} material={p.gold} position={[0, r * 0.62, r * 0.82]} rotation-x={-0.2} /></>
    case 'party': return <><mesh geometry={g[0]} material={p.pink} />{[0.25, 0.62].map((y) => <mesh key={y} material={p.cream} position={[0, r * (y * 2.1 - 0.05), 0]} rotation-x={Math.PI / 2}><torusGeometry args={[r * 0.72 * (1 - y) + 0.004, r * 0.07, 10, 32]} /></mesh>)}<mesh material={p.gold} position={[0, r * 2.08, 0]}><sphereGeometry args={[r * 0.2, 16, 12]} /></mesh></>
    case 'santa': return <><mesh geometry={g[0]} material={p.red} /><mesh geometry={g[1]} material={p.cream} /><mesh material={p.cream} position={[r * 1.52, r * 0.42, 0.15]}><sphereGeometry args={[r * 0.3, 18, 14]} /></mesh></>
    case 'captain': return <><mesh geometry={g[0]} material={p.cream} /><mesh geometry={g[1]} material={p.navy} /><mesh geometry={g[2]} material={p.dark} position={[0, 0, r * 0.32]} rotation-x={0.16} /><mesh material={p.gold} position={[0, r * 0.36, r * 1.08]}><sphereGeometry args={[r * 0.15, 14, 12]} /></mesh></>
    case 'flower': return <group position={[r * 0.55, r * 0.02, r * 0.5]} rotation={[0.5, 0.4, -0.4]}>{[0, 1, 2, 3, 4].map((i) => <mesh key={i} material={p.pink} position={[Math.cos(i * 1.2566) * r * 0.27, Math.sin(i * 1.2566) * r * 0.27, 0]} scale={[1, 1, 0.45]}><sphereGeometry args={[r * 0.22, 14, 12]} /></mesh>)}<mesh material={p.gold} scale={[1, 1, 0.7]}><sphereGeometry args={[r * 0.17, 14, 12]} /></mesh></group>
    case 'helmet': return <><mesh geometry={g[0]} material={p.gold} /><mesh geometry={g[1]} material={p.gold} /><mesh geometry={g[2]} material={p.gold} position={[0, r * 1.1, 0]} /></>
    case 'hood': return <><mesh geometry={g[0]} material={p.green} position={[0, -r * 0.05, 0]} /><mesh geometry={g[1]} material={p.green} /></>
    default: return null
  }
}

function Tool({ kind, side }: { kind: Wear['tool']; side: number }) {
  const p = paint()
  const rod = useMade(() => horn([[0, 0, 0], [0.12, 0.7, 0], [0.42, 1.25, 0.1]], 0.03, 0.01, 1, 10, 20), [])
  // Beside its feet, on the floor, in front of it and never in the way of its face.
  const x = Math.min(side + 0.34, 1.12)
  switch (kind) {
    case 'laptop': return <group position={[x, 0.02, 0.55]} rotation-y={-0.55}><B at={[0, 0.02, 0]} s={[0.5, 0.04, 0.34]} m={p.steel} /><group position={[0, 0.03, -0.16]} rotation-x={-0.24}><B at={[0, 0.17, 0]} s={[0.5, 0.34, 0.03]} m={p.steel} /><mesh position={[0, 0.17, 0.018]}><planeGeometry args={[0.44, 0.28]} /><meshBasicMaterial color="#8fe3d0" toneMapped={false} /></mesh></group></group>
    case 'mug': return <group position={[x, 0.13, 0.5]}><mesh material={p.cream}><cylinderGeometry args={[0.13, 0.115, 0.26, 28]} /></mesh><mesh material={p.wood} position={[0, 0.125, 0]}><cylinderGeometry args={[0.112, 0.112, 0.02, 28]} /></mesh><mesh material={p.cream} position={[0.14, 0, 0]}><torusGeometry args={[0.075, 0.022, 10, 24]} /></mesh></group>
    case 'rod': return <group position={[x - 0.2, 0.12, 0.42]}><mesh geometry={rod} material={p.wood} /><mesh material={p.red} position={[0.44, 0.75, 0.1]}><sphereGeometry args={[0.055, 14, 12]} /></mesh><mesh material={p.cream} position={[0.43, 1.02, 0.1]}><cylinderGeometry args={[0.006, 0.006, 0.5, 6]} /></mesh></group>
    case 'telescope': return <group position={[x, 0.42, 0.45]} rotation={[0, -0.5, 0.45]}><mesh material={p.navy} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.09, 0.075, 0.42, 24]} /></mesh><mesh material={p.gold} rotation-z={Math.PI / 2} position={[0.26, 0, 0]}><cylinderGeometry args={[0.11, 0.1, 0.12, 24]} /></mesh>{[-0.5, 0.1, 0.65].map((a) => <mesh key={a} material={p.wood} position={[a * 0.16 - 0.1, -0.22, a * 0.05]} rotation-z={-0.45 + a * 0.5}><cylinderGeometry args={[0.018, 0.018, 0.44, 8]} /></mesh>)}</group>
    case 'clipboard': return <group position={[x, 0.27, 0.45]} rotation={[-0.22, -0.4, 0]}><B at={[0, 0, 0]} s={[0.38, 0.5, 0.03]} m={p.wood} /><B at={[0, -0.02, 0.022]} s={[0.31, 0.4, 0.012]} m={p.cream} r={0.005} /><B at={[0, 0.23, 0.03]} s={[0.16, 0.06, 0.04]} m={p.steel} />{[0.1, 0, -0.1].map((y) => <B key={y} at={[0.03, y, 0.032]} s={[0.18, 0.02, 0.006]} m={p.dark} r={0.002} />)}</group>
    case 'pillow': return <mesh material={p.blue} position={[x, 0.14, 0.4]} rotation={[0, -0.4, 0.1]} scale={[0.32, 0.15, 0.22]}><sphereGeometry args={[1, 28, 18]} /></mesh>
    case 'belt': return <group position={[x, 0.14, 0.45]} rotation-y={-0.4}><B at={[0, 0, 0]} s={[0.42, 0.24, 0.2]} m={p.red} r={0.04} /><B at={[0, 0.17, 0]} s={[0.2, 0.04, 0.04]} m={p.steel} /><B at={[0, 0.0, 0.1]} s={[0.08, 0.07, 0.03]} m={p.gold} /></group>
    case 'camera': return <group position={[x, 0.17, 0.48]} rotation-y={-0.45}><B at={[0, 0, 0]} s={[0.42, 0.28, 0.17]} m={p.dark} r={0.05} /><mesh material={p.steel} rotation-x={Math.PI / 2} position={[0, 0, 0.12]}><cylinderGeometry args={[0.1, 0.11, 0.12, 28]} /></mesh><B at={[0.1, 0.16, 0]} s={[0.12, 0.06, 0.1]} m={p.red} /></group>
    case 'skateboard': return <group position={[0, -0.03, 0.12]}><B at={[0, 0.03, 0]} s={[1.5, 0.06, 0.5]} m={p.red} r={0.03} />{[-0.5, 0.5].map((q) => <mesh key={q} material={p.cream} rotation-x={Math.PI / 2} position={[q, -0.03, 0.2]}><cylinderGeometry args={[0.07, 0.07, 0.1, 18]} /></mesh>)}</group>
    default: return null
  }
}

/** Goes in with the nightcap. `side` is half the width of the head. */
export function Worn({ top, r, ear, ears, side }: { top: P3; r: number; ear: P3; ears: [number, number, number]; side: number }) {
  const wear = useContext(WearNow)
  const neck = useRef<THREE.Group>(null), p = paint()
  const outfit = wear?.outfit ?? 'none'
  const fabric = outfit === 'hoodie' ? p.blue : outfit === 'raincoat' ? p.gold : outfit === 'pajamas' ? p.plum : p.green
  const chest = ear[1] < 0.25 ? -0.48 : Math.max(0.32, ear[1] - 0.63)
  const kind = wear?.neck ?? 'none'
  const g = useMade(() => ({ medal: star(0.07, 0.02), band: new THREE.TorusGeometry(1, 0.05 / ears[0], 12, 44, Math.PI).scale(ears[0], ears[1], ears[0]) }), [ears[0], ears[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  // Every body is another shape, so it feels for its own chest: straight at it from the front, a little below the face.
  useLayoutEffect(() => {
    const n = neck.current
    if (!n || kind === 'none') return
    let host: THREE.Object3D = n
    while (host.parent && !(host.parent instanceof THREE.Scene) && !host.userData.mate) host = host.parent
    const y = Math.max(0.42, ear[1] - (kind === 'scarf' ? 0.34 : 0.4))
    n.visible = false
    host.updateWorldMatrix(true, true)
    const base = n.parent!, from = base.localToWorld(new THREE.Vector3(0, y, 5)), to = base.localToWorld(new THREE.Vector3(0, y, 0)).sub(from).normalize()
    const hit = new THREE.Raycaster(from, to).intersectObject(host, true)[0]
    n.visible = true
    n.position.set(0, y, hit ? base.worldToLocal(hit.point.clone()).z : side)
  }, [kind, ear, side])
  if (!wear) return null
  return (
    <>
      {wear.backpack && <group position={[0, chest + 0.08, -side * 0.84]}>
        <B at={[0, 0, 0]} s={[side * 1.45, .72, .36]} r={.1} m={p.green} />
        <B at={[0, -.1, -.18]} s={[side * 1.15, .32, .14]} r={.05} m={p.navy} />
        <B at={[0, .02, -.26]} s={[.12, .08, .025]} m={p.gold} />
      </group>}
      {outfit !== 'none' && <group position={[0, chest, 0]} scale={[side * 1.08, Math.min(.34, Math.abs(chest) * .8), side * 1.08]}>
        <mesh material={fabric}><sphereGeometry args={[1, 28, 18]} /></mesh>
        {outfit === 'hoodie' || outfit === 'raincoat' ? <>
          <mesh material={fabric} position={[0, .7, -.42]} rotation-x={1.15}><torusGeometry args={[.76, .22, 12, 32]} /></mesh>
          {[-1, 1].map((d) => <B key={d} at={[.16 * d, .2, .97]} s={[.04, .65, .04]} m={p.cream} />)}
        </> : [-.35, .2].map((y) => <mesh key={y} position-y={y} material={p.cream} rotation-x={Math.PI / 2}><torusGeometry args={[Math.sqrt(1 - y*y), .055, 8, 32]} /></mesh>)}
      </group>}
      {wear.hat !== 'none' && <group position={top}><Hat kind={wear.hat} r={r} /></group>}
      {wear.tool === 'headphones' && <group position={ear}><mesh geometry={g.band} material={p.dark} />{[-1, 1].map((s) => <mesh key={s} material={p.red} position={[s * ears[0], 0, 0]} rotation-z={Math.PI / 2}><cylinderGeometry args={[ears[2], ears[2], ears[2] * 0.7, 26]} /></mesh>)}</group>}
      <group ref={neck}>
        {kind === 'bow' && <group position-z={0.03}>{[-1, 1].map((s) => <mesh key={s} material={p.red} position={[s * 0.13, 0, 0]} rotation-z={s * Math.PI / 2} scale={[1, 1, 0.5]}><coneGeometry args={[0.11, 0.2, 20]} /></mesh>)}<mesh material={p.red}><sphereGeometry args={[0.05, 14, 12]} /></mesh></group>}
        {kind === 'scarf' && <group position-z={-0.02}><mesh material={p.red} scale={[1, 0.55, 0.6]} rotation-z={Math.PI}><torusGeometry args={[side * 0.62, 0.085, 14, 36, Math.PI]} /></mesh><B at={[0.16, -0.26, 0.05]} s={[0.15, 0.32, 0.06]} m={p.red} r={0.03} rot={[0, 0, 0.12]} /><B at={[0.18, -0.38, 0.055]} s={[0.155, 0.05, 0.065]} m={p.cream} r={0.02} rot={[0, 0, 0.12]} /></group>}
        {kind === 'medal' && <group position-z={0.02}><B at={[0, 0.03, 0]} s={[0.09, 0.16, 0.02]} m={p.blue} r={0.008} /><mesh material={p.gold} position={[0, -0.09, 0.01]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.1, 0.1, 0.03, 28]} /></mesh><mesh geometry={g.medal} material={p.gold} position={[0, -0.09, 0.02]} scale={0.8} /></group>}
        {kind === 'tag' && <group position-z={0.02}><B at={[0, 0.02, 0]} s={[0.36, 0.19, 0.025]} m={p.cream} r={0.03} /><B at={[0, 0.085, 0.006]} s={[0.36, 0.06, 0.026]} m={p.blue} r={0.02} />{[0.02, -0.03].map((y) => <B key={y} at={[0, y - 0.01, 0.016]} s={[0.22, 0.016, 0.008]} m={p.dark} r={0.003} />)}</group>}
      </group>
      <Tool kind={wear.tool} side={side} />
    </>
  )
}
/** Sits where the eyes are. */
export function Specs({ x, y, z, size }: { x: number; y: number; z: number; size: number }) {
  const kind = useContext(WearNow)?.glasses ?? 'none', p = paint()
  const g = useMade(() => star(size * 1.7, 0.02), [size])
  if (kind === 'none') return null
  return (
    <group position={[0, y, z]}>
      {[-1, 1].map((s) => <group key={s} position={[s * Math.max(x, size * 1.55), 0, 0]}>
        {kind === 'round' && <><mesh material={p.dark}><torusGeometry args={[size * 1.5, size * 0.16, 12, 36]} /></mesh><mesh material={p.glass}><circleGeometry args={[size * 1.5, 32]} /></mesh></>}
        {kind === 'sun' && <mesh material={p.dark} rotation-x={Math.PI / 2} scale={[1.12, 1, 0.92]}><cylinderGeometry args={[size * 1.5, size * 1.4, size * 0.3, 32]} /></mesh>}
        {kind === 'star' && <mesh geometry={g} material={p.gold} />}
      </group>)}
      <mesh material={kind === 'star' ? p.gold : p.dark} rotation-z={Math.PI / 2} position={[0, size * 0.25, 0]}><capsuleGeometry args={[size * 0.13, Math.max(0.02, (Math.max(x, size * 1.55) - size * 1.5) * 2), 4, 10]} /></mesh>
    </group>
  )
}
