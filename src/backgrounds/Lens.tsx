import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useLook } from '../app/theme'
import { lampHue } from '../world/light'
import { useWorld } from '../world/now'
import { pulse, since } from './pace'
import { Scene } from './Scene'

/** One ring of a lighthouse lens. Each is cut like a prism: flat behind, sloped in front, steeper further out. */
function ring(r: number, w: number, slope: number) {
  const p = [[r, 0], [r + w, 0], [r + w, 0.1], [r + w * 0.12, 0.1 + slope], [r, 0.1 + slope * 0.86], [r, 0]].map(([x, y]) => new THREE.Vector2(x, y))
  return new THREE.LatheGeometry(p, 128).toNonIndexed()
}
const RINGS = Array.from({ length: 9 }, (_, i) => ({ r: 1.05 + i * 0.62, w: 0.56, slope: 0.16 + i * 0.075 }))

function World({ still }: { still: boolean }) {
  const { theme } = useLook()
  const { camera, size } = useThree()
  const all = useRef<THREE.Group>(null)
  const eye = useRef({ x: 0, y: 0 })
  const geo = useMemo(() => RINGS.map(({ r, w, slope }) => { const g = ring(r, w, slope); g.computeVertexNormals(); return g.rotateX(Math.PI / 2) }), [])
  const u = useMemo(() => ({ t: { value: 0 }, bg: { value: new THREE.Color() }, bg2: { value: new THREE.Color() }, accent: { value: new THREE.Color() }, lampTo: { value: new THREE.Color() }, support: { value: new THREE.Color() }, dark: { value: 1 }, hit: { value: 0 }, age: { value: 99 } }), [])
  const glass = useMemo(() => new THREE.ShaderMaterial({
    uniforms: u, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    vertexShader: `varying vec3 n, v, l; void main() { vec4 w = modelMatrix * vec4(position, 1.0); n = normalize(mat3(modelMatrix) * normal); v = normalize(cameraPosition - w.xyz); l = position; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 n, v, l; uniform vec3 bg, bg2, accent, support; uniform float t, dark, hit, age;
    float strip(vec3 r, vec3 d, float w) { return smoothstep(w, 0.0, abs(dot(r, d))) * smoothstep(-0.2, 0.7, r.y * 0.6 + r.z * 0.5); }
    void main() {
      vec3 m = normalize(n); if (dot(m, v) < 0.0) m = -m; float f = pow(1.0 - max(dot(m, v), 0.0), 3.0);
      vec3 r = reflect(-v, m); vec3 a = normalize(vec3(cos(t * 0.13), sin(t * 0.13), 0.35)); vec3 b = normalize(vec3(-0.5, 0.8, 0.25));
      // The three colors bend by slightly different amounts, which is where the rainbow edge comes from.
      vec3 split = vec3(strip(refract(-v, m, 0.70), a, 0.13), strip(refract(-v, m, 0.67), a, 0.13), strip(refract(-v, m, 0.64), a, 0.13));
      float d = length(l.xy); float wave = exp(-pow((d - age * 5.2) * 1.4, 2.0)) * hit * exp(-age * 0.7);
      float lampLit = exp(-d * 0.34);
      vec3 e = normalize(vec3(sin(t * 0.09 + 2.0), cos(t * 0.09 + 2.0), -0.2));
      float s1 = strip(r, b, 0.1), s2 = strip(r, e, 0.05);
      // Faces that look at the lamp catch it, which draws a bright edge on every ring.
      float catches = pow(max(dot(m, normalize(vec3(-l.xy, 2.2))), 0.0), 22.0) * lampLit;
      vec3 body = mix(mix(bg2, support, 0.3), accent, 0.7 * lampLit) * (0.3 + 0.7 * f);
      vec3 c = body + split * mix(vec3(1.0), accent, 0.3) + (s1 * mix(support, vec3(1.0), 0.5) + s2 * vec3(0.9)) * 0.8 + accent * (catches * 1.5 + wave * 1.3);
      float alpha = clamp(0.26 + 0.6 * f + dot(split, vec3(0.34)) + s1 * 0.6 + s2 * 0.5 + catches + lampLit * 0.25 + wave, 0.0, 1.0);
      vec3 pale = mix(bg2, support, 0.18) * (0.72 + 0.28 * f) + split * 0.4 + (s1 + s2) * 0.6 + accent * (catches * 0.5 + wave * 0.5);
      gl_FragColor = vec4(mix(pale, c, dark), alpha * mix(0.6, 1.0, dark));
    }`,
  }), [u])
  const sky = useMemo(() => new THREE.ShaderMaterial({
    uniforms: u, depthWrite: false, depthTest: false,
    vertexShader: `varying vec2 q; void main() { q = position.xy; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: `varying vec2 q; uniform vec3 bg, bg2; void main() { gl_FragColor = vec4(mix(bg2, bg, smoothstep(0.1, 1.5, length(q - vec2(0.42, 0.2)))), 1.0); }`,
  }), [u])
  const flame = useMemo(() => new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 p; void main() { p = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 p; uniform vec3 accent; uniform float t, hit, age, dark; void main() { float d = length(p); float k = 1.0 + 0.05 * sin(t * 2.1) + 0.9 * hit * exp(-age * 1.6); gl_FragColor = vec4(mix(accent, vec3(1.0), exp(-d * 14.0)) * (exp(-d * d * 60.0) + 0.5 * exp(-d * 5.0)) * k * smoothstep(1.0, 0.6, d) * mix(0.4, 1.0, dark), 1.0); }`,
  }), [u])
  useLayoutEffect(() => {
    // The flame, and with it everything that catches its light, has the color of what is waiting.
    const lamp = () => u.lampTo.value.setStyle(lampHue(theme.colors.accent, useWorld.getState().light?.priority), THREE.LinearSRGBColorSpace)
    for (const k of ['bg', 'bg2', 'support'] as const) u[k].value.setStyle(theme.colors[k], THREE.LinearSRGBColorSpace)
    u.accent.value.copy(lamp())
    u.dark.value = theme.dark ? 1 : 0
    return useWorld.subscribe((a, b) => { if (a.light !== b.light) lamp() })
  }, [theme, u])
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const [x, y] = size.width < 700 ? [0.7, 0.24] : [0.72, 0.36]
    cam.setViewOffset(size.width, size.height, (0.5 - x) * size.width, (0.5 - y) * size.height, size.width, size.height)
    const root = document.documentElement.style
    root.setProperty('--lamp-x', `${x * 100}%`); root.setProperty('--lamp-y', `${y * 100}%`)
    return () => { root.removeProperty('--lamp-x'); root.removeProperty('--lamp-y') }
  }, [camera, size])
  useLayoutEffect(() => {
    if (still) return
    const on = (e: PointerEvent) => { eye.current = { x: e.clientX / innerWidth - 0.5, y: e.clientY / innerHeight - 0.5 } }
    addEventListener('pointermove', on, { passive: true })
    return () => removeEventListener('pointermove', on)
  }, [still])
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime
    u.t.value = t
    u.accent.value.lerp(u.lampTo.value, still ? 1 : 1 - Math.exp(-dt * 1.7))
    u.age.value = still ? 99 : Math.min(99, (performance.now() - pulse.at) / 1000)
    u.hit.value = pulse.force
    const g = all.current
    if (!g) return
    const k = Math.min(1, dt * 2.2)
    g.rotation.y += (-0.42 + eye.current.x * 0.5 + 0.06 * Math.sin(t * 0.2) - g.rotation.y) * (still ? 1 : k)
    g.rotation.x += (0.2 + eye.current.y * 0.35 - g.rotation.x) * (still ? 1 : k)
    const wake = still ? 0 : since(2600)
    g.children.forEach((c, i) => { c.rotation.z = t * 0.03 * (i % 2 ? 1 : -1); c.position.z = 0.16 * i + Math.sin(t * 0.5 + i * 0.7) * 0.08 + wake * wake * 0.5 * Math.sin(i * 0.9 + t * 6) * pulse.force })
  })
  return (
    <>
      <mesh material={sky} renderOrder={-1} frustumCulled={false}><planeGeometry args={[2, 2]} /></mesh>
      <group ref={all}>{geo.map((g, i) => <mesh key={i} geometry={g} material={glass} renderOrder={i} />)}</group>
      <mesh material={flame} position={[0, 0, 0.6]} renderOrder={20}><planeGeometry args={[7, 7]} /></mesh>
    </>
  )
}

export default function Lens({ still }: { still: boolean }) {
  return <Scene still={still} at={20} camera={{ position: [0, 0, 17], fov: 38 }}><World still={still} /></Scene>
}
