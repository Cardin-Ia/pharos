import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useLook } from '../app/theme'
import { useSettings } from '../store/settings'
import type { Theme } from '../theme/themes'
import { daylight, hourNow } from './daylight'
import { NOISE } from './glsl'
import { pulse, since } from './pace'
import { Scene } from './Scene'

/** The lamp's height above the sea. Everything else is placed around it. */
const LAMP = new THREE.Vector3(0, 11.35, 0)
const EYE = 4.4
const AWAY = 46

const shared = () => ({
  t: { value: 0 }, top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, deep: { value: new THREE.Color() }, lamp: { value: new THREE.Color() },
  stars: { value: 0 }, warm: { value: 0 }, dark: { value: 1 }, turn: { value: new THREE.Vector2(1, 0) }, power: { value: 1 }, orb: { value: new THREE.Vector3(-0.3, 0.2, -1).normalize() }, orbColor: { value: new THREE.Color() }, orbUp: { value: 1 }, side: { value: 1 },
})
type U = ReturnType<typeof shared>

const SKY = /* glsl */ `
uniform vec3 top, low, glow, orb, orbColor; uniform float stars, warm, t, dark, side, orbUp;
${NOISE}
vec3 sky(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(low, top, pow(smoothstep(0.0, 0.42, h), 0.7));
  float to = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(vec2(side * 0.7, -1.0)));
  c = mix(c, glow, warm * exp(-h * 13.0) * (0.12 + 0.88 * to * to * to));
  float cloud = smoothstep(0.52, 0.82, fbm(vec2(d.x / (h + 0.16) * 1.1 + t * 0.006, 3.0 / (h + 0.16) * 0.5)));
  c = mix(c, mix(low, glow, 0.35 * warm), cloud * smoothstep(0.02, 0.16, h) * smoothstep(0.7, 0.25, h) * (0.5 + 0.2 * (1.0 - dark)));
  return c;
}`

/* ---------- Sky ---------- */
function Sky({ u }: { u: U }) {
  const m = useMemo(() => new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 d; ${SKY}
    void main() {
      vec3 n = normalize(d); vec3 c = sky(n);
      vec2 g = vec2(atan(n.x, -n.z), asin(n.y)) * 105.0; float s = hash(floor(g)); vec2 at = fract(g) - 0.5 - 0.3 * (vec2(hash(floor(g) + 7.0), hash(floor(g) + 13.0)) - 0.5);
      c += stars * step(0.955, s) * smoothstep(0.16, 0.02, length(at)) * (0.55 + 0.45 * sin(t * (0.5 + 2.0 * s) + s * 400.0)) * smoothstep(0.03, 0.3, n.y) * (s - 0.94) * 16.0;
      float o = dot(n, orb); c = mix(c, orbColor, smoothstep(0.99984, 0.99988, o) * (0.86 + 0.14 * noise(n.xy * 190.0)) * orbUp) + orbColor * orbUp * (pow(max(o, 0.0), 1400.0) * 0.26 + pow(max(o, 0.0), 160.0) * 0.1);
      gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
    }`,
  }), [u])
  return <mesh material={m} position={[0, EYE, AWAY]} renderOrder={-2}><sphereGeometry args={[900, 32, 24]} /></mesh>
}

/* ---------- Sea ---------- */
function Sea({ u }: { u: U }) {
  const [g, m] = useMemo(() => {
    // Rows crowd together near the camera, where the swell is big enough to see.
    const g = new THREE.PlaneGeometry(1, 1, 110, 150)
    const p = g.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const v = 0.5 - p.getY(i)
      const far = Math.pow(1 - v, 2.6)
      p.setXYZ(i, p.getX(i) * (70 + 1300 * far), 0, AWAY - 2 - far * 760)
    }
    const m = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: `uniform float t; varying vec3 w;
      void main() {
        vec3 p = position; float near = smoothstep(150.0, 10.0, distance(p.xz, cameraPosition.xz));
        p.y += near * (0.34 * sin(p.x * 0.21 + p.z * 0.13 + t * 0.8) + 0.2 * sin(p.x * -0.37 + p.z * 0.31 + t * 1.15) + 0.1 * sin(p.z * 0.83 - t * 1.6 + p.x * 0.4));
        w = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
      fragmentShader: `varying vec3 w; uniform vec3 deep, lamp; uniform vec2 turn; uniform float power; ${SKY}
      float swell(vec2 p) { return noise(p * 0.32 + vec2(t * 0.2, t * 0.32)) + 0.55 * noise(p * 0.83 - vec2(t * 0.42, -t * 0.25)) + 0.26 * noise(p * 2.3 + vec2(t * 0.65, t * 0.5)); }
      void main() {
        vec3 v = cameraPosition - w; float far = length(v); v /= far;
        float e = 0.05 + far * 0.004; float soft = 1.0 / (1.0 + far * 0.016);
        float h = swell(w.xz); vec3 n = normalize(vec3((h - swell(w.xz + vec2(e, 0.0))) / e * 0.55 * soft, 1.0, (h - swell(w.xz + vec2(0.0, e))) / e * 0.55 * soft));
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 c = mix(deep * (0.75 + 0.35 * h), sky(r), clamp(fres * 0.92, 0.0, 1.0));
        vec3 toLamp = normalize(vec3(0.0, ${LAMP.y.toFixed(2)}, 0.0) - w);
        float shine = pow(max(dot(r, toLamp), 0.0), 90.0); c += lamp * shine * 1.15 * power * mix(0.25, 1.0, dark);
        c += orbColor * orbUp * pow(max(dot(r, orb), 0.0), 260.0) * 0.5;
        vec2 out2 = w.xz; float d = length(out2); vec2 dir = out2 / max(d, 0.01);
        float lit = max(pow(max(dot(dir, turn), 0.0), 90.0), pow(max(dot(dir, -turn), 0.0), 90.0));
        c += lamp * lit * (0.10 + 0.5 * smoothstep(0.85, 1.35, h)) * smoothstep(3.0, 12.0, d) * exp(-d * 0.011) * power * mix(0.3, 1.0, dark);
        float shore = d + 1.6 * noise(dir * 3.0 + 4.0) + 0.5 * sin(t * 0.7 + noise(w.xz * 0.5) * 5.0);
        c = mix(c, mix(low, vec3(1.0), 0.55), smoothstep(1.1, 0.0, abs(shore - 9.6)) * smoothstep(0.35, 0.75, noise(w.xz * 2.4 + t * 0.35)) * 0.5);
        c = mix(c, sky(vec3(-v.x, 0.004, -v.z)), smoothstep(120.0, 640.0, far));
        gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
      }`,
    })
    return [g, m]
  }, [u])
  return <mesh geometry={g} material={m} frustumCulled={false} />
}

/* ---------- Rock ---------- */
function rock(size: number, seed: number, flat: number) {
  const g = new THREE.IcosahedronGeometry(size, 3)
  const p = g.attributes.position as THREE.BufferAttribute
  const v = new THREE.Vector3()
  const bump = (x: number, y: number, z: number) => Math.sin(x * 1.7 + seed) * Math.cos(y * 2.1 + seed * 2) * 0.5 + Math.sin(z * 2.6 + x * 1.1 + seed * 3) * 0.35 + Math.sin((x + y + z) * 4.3 + seed) * 0.14
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const k = 1 + 0.2 * bump(v.x / size * 2.2, v.y / size * 2.2, v.z / size * 2.2)
    v.multiplyScalar(k)
    p.setXYZ(i, v.x, v.y > 0 ? v.y * flat : v.y * 0.5, v.z)
  }
  g.computeVertexNormals()
  return g
}

/* ---------- Tower: square, then eight-sided, then round, like the one at Alexandria ---------- */
function Tower({ stone, trim, glass, windows }: { stone: THREE.Material; trim: THREE.Material; glass: THREE.Material; windows: THREE.Material }) {
  const posts = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2)
  return (
    <group position={[0, 1.7, 0]}>
      <mesh material={stone} position={[0, 0.25, 0]} rotation-y={Math.PI / 4}><cylinderGeometry args={[2.75, 2.95, 0.6, 4]} /></mesh>
      <mesh material={stone} position={[0, 2.35, 0]} rotation-y={Math.PI / 4}><cylinderGeometry args={[1.72, 2.2, 3.8, 4]} /></mesh>
      <mesh material={trim} position={[0, 4.32, 0]} rotation-y={Math.PI / 4}><cylinderGeometry args={[2.05, 1.86, 0.24, 4]} /></mesh>
      <mesh material={stone} position={[0, 5.6, 0]} rotation-y={Math.PI / 8}><cylinderGeometry args={[0.96, 1.2, 2.4, 8]} /></mesh>
      <mesh material={trim} position={[0, 6.86, 0]} rotation-y={Math.PI / 8}><cylinderGeometry args={[1.22, 1.04, 0.2, 8]} /></mesh>
      <mesh material={stone} position={[0, 7.75, 0]}><cylinderGeometry args={[0.6, 0.72, 1.65, 24]} /></mesh>
      <mesh material={trim} position={[0, 8.66, 0]}><cylinderGeometry args={[1.02, 0.78, 0.18, 24]} /></mesh>
      {/* Railings */}
      {[[1.1, 7.26, 0.012], [0.96, 9.08, 0.014]].map(([r, y, w]) => <mesh key={y} material={trim} position={[0, y, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[r, w * 1.6, 6, 40]} /></mesh>)}
      {posts.map((a) => <mesh key={a} material={trim} position={[Math.cos(a) * 0.96, 8.9, Math.sin(a) * 0.96]}><cylinderGeometry args={[0.014, 0.014, 0.38, 5]} /></mesh>)}
      {/* Lamp room */}
      <mesh material={glass} position={[0, 9.62, 0]}><cylinderGeometry args={[0.56, 0.56, 1.3, 20, 1, true]} /></mesh>
      {posts.filter((_, i) => i % 2 === 0).map((a) => <mesh key={a} material={trim} position={[Math.cos(a) * 0.57, 9.62, Math.sin(a) * 0.57]}><boxGeometry args={[0.05, 1.3, 0.05]} /></mesh>)}
      <mesh material={trim} position={[0, 10.3, 0]}><cylinderGeometry args={[0.72, 0.72, 0.09, 24]} /></mesh>
      <mesh material={trim} position={[0, 10.34, 0]}><sphereGeometry args={[0.62, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh material={trim} position={[0, 11.16, 0]}><coneGeometry args={[0.045, 0.62, 8]} /></mesh>
      <mesh material={trim} position={[0, 11.02, 0]}><sphereGeometry args={[0.1, 12, 8]} /></mesh>
      {/* Windows and the door face the camera */}
      {[[0, 1.35, 1.52, 0.34, 0.8], [0, 2.7, 1.41, 0.17, 0.36], [0, 3.55, 1.33, 0.17, 0.36], [0, 5.2, 1.13, 0.16, 0.34], [0, 6.1, 1.04, 0.16, 0.34], [0, 7.8, 0.66, 0.11, 0.28]].map(([x, y, z, w, h]) => <mesh key={y} material={windows} position={[x, y, z]}><boxGeometry args={[w, h, 0.08]} /></mesh>)}
    </group>
  )
}

/* ---------- Light ---------- */
function Beams({ u, holder }: { u: U; holder: React.RefObject<THREE.Group | null> }) {
  const [g, m] = useMemo(() => {
    const g = new THREE.CylinderGeometry(9.5, 0.3, 90, 40, 1, true).translate(0, 45, 0).rotateZ(-Math.PI / 2)
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 n, v; varying float a; varying vec3 w; void main() { a = position.x / 90.0; vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; n = normalize(mat3(modelMatrix) * normal); v = normalize(cameraPosition - p.xyz); gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying vec3 n, v, w; varying float a; uniform vec3 lamp; uniform float power, t, dark; ${NOISE}
      void main() {
        float edge = pow(abs(dot(normalize(n), normalize(v))), 2.6);
        float dust = 0.72 + 0.5 * noise(w.xy * 0.35 + vec2(-t * 0.25, t * 0.08));
        float s = edge * dust * (0.62 * exp(-a * 2.6) + 0.2 * exp(-a * 20.0)) * smoothstep(1.0, 0.55, a) * power;
        gl_FragColor = vec4(lamp * s * mix(0.7, 0.8, dark), 1.0);
      }`,
    })
    return [g, m]
  }, [u])
  return <group ref={holder} position={LAMP}><mesh geometry={g} material={m} renderOrder={3} /><mesh geometry={g} material={m} rotation-y={Math.PI} renderOrder={3} /></group>
}

function Halo({ u, flare }: { u: U; flare: { value: number } }) {
  const m = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { ...u, flare }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
    vertexShader: `varying vec2 p; void main() { p = uv * 2.0 - 1.0; vec4 c = viewMatrix * vec4(${LAMP.x}, ${LAMP.y}, ${LAMP.z}, 1.0); c.xy += position.xy; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying vec2 p; uniform vec3 lamp; uniform float power, flare, dark;
    void main() {
      float d = length(p); float core = exp(-d * d * 420.0) * 1.6 + exp(-d * 9.0) * 0.5 + exp(-d * 3.2) * 0.14;
      float streak = exp(-abs(p.y) * 90.0) * exp(-abs(p.x) * 3.6) * flare;
      gl_FragColor = vec4((lamp * core * (0.7 + 0.9 * flare) * power + lamp * streak * 0.8) * smoothstep(1.0, 0.7, d) * mix(0.55, 1.0, dark), 1.0);
    }`,
  }), [u, flare])
  return <mesh material={m} renderOrder={4} frustumCulled={false}><planeGeometry args={[26, 26]} /></mesh>
}

/* ---------- Gulls ---------- */
function Gulls({ color, count }: { color: THREE.Color; count: number }) {
  const ref = useRef<THREE.Group>(null)
  const g = useMemo(() => {
    const g = new THREE.BufferGeometry()
    // Two wings and a body, with the bend of the wing kept in `flap`.
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.14, 0.5, 0.1, 0.02, 0, 0, -0.14, 0.5, 0.1, 0.02, 1.15, 0, -0.16, 0.46, 0.09, -0.16, 0, 0, -0.14, -0.5, 0.1, 0.02, 0, 0, 0.14, -0.46, 0.09, -0.16, -1.15, 0, -0.16, -0.5, 0.1, 0.02, 0, 0.02, 0.34, 0.07, 0, -0.1, -0.07, 0, -0.1], 3))
    return g
  }, [])
  const m = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { t: { value: 0 }, color: { value: new THREE.Color() } },
    vertexShader: `uniform float t; attribute float k; varying float up; void main() { vec4 at = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = abs(position.x); float beat = sin(t * 5.2 + at.x * 0.7) * smoothstep(-0.3, 0.5, sin(t * 0.35 + at.x)); vec3 p = position; p.y += s * s * 0.5 * beat + s * 0.12; up = 0.8 + 0.2 * beat; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `uniform vec3 color; varying float up; void main() { gl_FragColor = vec4(color * up, 1.0); }`,
  }), [])
  useFrame(({ clock }) => {
    m.uniforms.t.value = clock.elapsedTime
    m.uniforms.color.value.copy(color)
    ref.current?.children.forEach((b, i) => {
      const a = clock.elapsedTime * (0.1 + i * 0.013) + i * 2.4
      const r = 9 + i * 2.6
      b.position.set(Math.cos(a) * r, 9 + i * 1.1 + Math.sin(a * 2.3) * 0.8, Math.sin(a) * r * 0.7)
      b.rotation.set(0.1, -a, -0.28)
    })
  })
  return <group ref={ref}>{Array.from({ length: count }, (_, i) => <mesh key={i} geometry={g} material={m} scale={0.62} />)}</group>
}

/** Where the lamp and the moon should sit on the screen, so that cards and clocks do not cover them. */
function spot(mode: string, w: number): { lamp: [number, number]; orb: [number, number] } {
  const phone = w < 700
  if (mode === 'dashboard') return phone ? { lamp: [0.84, 0.2], orb: [0.6, 0.11] } : { lamp: [0.44, 0.165], orb: [0.36, 0.23] }
  if (mode === 'minimal') return phone ? { lamp: [0.78, 0.2], orb: [0.3, 0.12] } : { lamp: [0.8, 0.27], orb: [0.62, 0.14] }
  return phone ? { lamp: [0.76, 0.2], orb: [0.3, 0.12] } : { lamp: [0.76, 0.34], orb: [0.55, 0.17] }
}

/** Light added over a blue-green night turns greenish, so a warm lamp starts out a little redder than the theme's own color. */
const lampOf = (a: THREE.Color) => (a.r > a.b ? a.lerp(new THREE.Color(1, 0.58, 0.3), 0.34) : a)

function tint(theme: Theme, u: U) {
  const { day, night, glow, evening } = daylight(hourNow())
  // These go straight to the screen, so they are kept exactly as the theme wrote them.
  const c = (hex: string) => new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace)
  const { bg, bg2, accent, support } = theme.colors
  const L = (x: THREE.Color, y: THREE.Color | string, k: number) => x.lerp(typeof y === 'string' ? c(y) : y, k)
  if (theme.dark) {
    u.top.value.copy(L(c(bg), bg2, 0.12 + 0.5 * day))
    u.low.value.copy(L(L(c(bg2), support, 0.05 + 0.15 * day), bg, 0.25 * night))
    u.deep.value.copy(L(c(bg), bg2, 0.1 + 0.25 * day).multiplyScalar(0.8))
    u.glow.value.copy(L(c('#ff7a5c'), accent, evening ? 0.15 : 0.5))
    u.stars.value = 0.9 * night + 0.12
  } else {
    u.top.value.copy(L(c(bg), '#23608a', 0.3 * night))
    u.low.value.copy(L(L(c(bg2), '#ffffff', 0.25), bg, 0.25 * night))
    // Water takes whichever of the theme's colors is the coolest.
    const cool = [bg, bg2, accent, support].map(c).sort((a, b) => b.b - b.r - (a.b - a.r))[0]!
    u.deep.value.copy(L(cool, '#0f6f8c', 0.3))
    u.glow.value.copy(L(c('#ffb27a'), support, 0.12))
    u.stars.value = 0
  }
  u.warm.value = glow * (theme.dark ? 0.85 : 0.8)
  u.side.value = evening ? 1 : -1
  u.dark.value = theme.dark ? 1 : 0
  u.lamp.value.copy(theme.dark ? lampOf(c(accent)) : c('#fff0c8'))
  u.orbColor.value.copy(theme.dark ? L(c('#f3ecd8'), support, 0.12) : c('#fffdf4'))
  u.orbUp.value = theme.dark ? Math.max(0, night * 1.4 - 0.4) : 1
  return { day, night, glow }
}
/** A lamp shows less by day. Behind the clock on the dashboard it is softer too, so the time stays easy to read. */
const lampPower = (dark: boolean, night: number, mode: string) => (dark ? 0.5 + 0.5 * night : 0.5) * (mode === 'dashboard' ? 0.72 : 1)

function World({ still }: { still: boolean }) {
  const { theme } = useLook()
  const mode = useSettings((s) => s.mode)
  const { camera, size } = useThree()
  const u = useMemo(shared, [])
  const flare = useMemo(() => ({ value: 0 }), [])
  const beams = useRef<THREE.Group>(null)
  const light = useRef<THREE.PointLight>(null)
  const sun = useRef<THREE.DirectionalLight>(null)
  const sky = useRef<THREE.HemisphereLight>(null)
  const head = useRef({ angle: 2.5, speed: 0.34, minute: -1, power: 1 })
  const mats = useMemo(() => {
    const stone = new THREE.MeshLambertMaterial({ flatShading: true })
    const trim = new THREE.MeshLambertMaterial({ flatShading: true })
    const land = new THREE.MeshLambertMaterial({ flatShading: true })
    const glass = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false })
    const windows = new THREE.MeshBasicMaterial()
    return { stone, trim, land, glass, windows }
  }, [])
  const gull = useMemo(() => new THREE.Color(), [])
  const rocks = useMemo(() => [rock(6.6, 1.3, 0.34), rock(3.2, 4.1, 0.5), rock(2.3, 7.7, 0.62), rock(1.3, 2.2, 0.7), rock(0.9, 9.4, 0.7)], [])

  const paint = () => {
    const { day, night } = tint(theme, u)
    head.current.power = lampPower(theme.dark, night, mode)
    const { bg, bg2, ink } = theme.colors
    mats.stone.color.set(theme.dark ? '#d9d3c0' : '#fbf6e9')
    mats.trim.color.set(theme.dark ? bg2 : ink).lerp(new THREE.Color(theme.dark ? '#7fa5a3' : '#d9b27c'), theme.dark ? 0.25 : 0.55)
    mats.land.color.set(theme.dark ? bg2 : '#c9b796').lerp(new THREE.Color(theme.dark ? '#46585a' : bg), theme.dark ? 0.5 : 0.18)
    mats.glass.color.copy(u.lamp.value)
    mats.windows.color.set(theme.dark ? '#ffd58a' : '#5b6f78').multiplyScalar(theme.dark ? 0.55 + 0.4 * night : 1)
    gull.set(theme.dark ? bg2 : '#ffffff').lerp(new THREE.Color(theme.dark ? '#dfeeea' : bg), theme.dark ? 0.4 : 0.05)
    sky.current!.color.copy(u.low.value)
    sky.current!.groundColor.set(bg)
    sky.current!.intensity = theme.dark ? 1.5 + 1.3 * day : 2.1
    sun.current!.color.copy(u.orbColor.value).lerp(u.glow.value, u.warm.value * 0.7)
    sun.current!.intensity = theme.dark ? 0.55 + 0.9 * day : 1.9
    light.current!.color.copy(u.lamp.value)
  }
  useLayoutEffect(paint)

  // Slides the picture so the lamp lands on its spot whatever the window's shape, and tells the page where that is.
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const { lamp: [x, y], orb } = spot(mode, size.width)
    cam.fov = size.width < 700 ? 40 : 34
    cam.position.set(0, EYE, AWAY)
    cam.rotation.set(0, 0, 0)
    cam.clearViewOffset()
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const at = LAMP.clone().project(cam)
    cam.setViewOffset(size.width, size.height, ((at.x + 1) / 2 - x) * size.width, ((1 - at.y) / 2 - y) * size.height, size.width, size.height)
    cam.updateProjectionMatrix()
    u.orb.value.set(orb[0] * 2 - 1, 1 - orb[1] * 2, 0.5).unproject(cam).sub(cam.position).normalize()
    const root = document.documentElement.style
    root.setProperty('--lamp-x', `${x * 100}%`)
    root.setProperty('--lamp-y', `${y * 100}%`)
    return () => { root.removeProperty('--lamp-x'); root.removeProperty('--lamp-y') }
  }, [camera, size, mode, u])

  useFrame(({ clock }, dt) => {
    const h = head.current
    const minute = Math.floor(Date.now() / 60000)
    if (h.minute !== minute) { h.minute = minute; paint() }
    // A new signal swings the lamp round faster, then it settles back into its slow turn.
    const wake = still ? 0 : since(pulse.urgent ? 5200 : 2600)
    const want = 0.34 + wake * wake * 5.2 * pulse.force
    h.speed += (want - h.speed) * Math.min(1, dt * 4)
    if (!still) h.angle += h.speed * dt
    u.t.value = clock.elapsedTime
    u.turn.value.set(Math.cos(h.angle), Math.sin(h.angle))
    u.power.value = h.power * (1 + 0.8 * wake * pulse.force)
    // The beam points along x, so the lamp faces the camera when it is turned towards z.
    flare.value = Math.pow(Math.abs(Math.sin(h.angle)), 26)
    if (beams.current) beams.current.rotation.y = -h.angle
    if (light.current) light.current.intensity = (theme.dark ? 46 : 8) * (1 + wake)
  })

  return (
    <>
      <hemisphereLight ref={sky} />
      <directionalLight ref={sun} position={[-14, 16, 16]} />
      <pointLight ref={light} position={[0, LAMP.y, 0.9]} distance={26} decay={1.5} />
      <Sky u={u} />
      <Sea u={u} />
      <mesh geometry={rocks[0]} material={mats.land} position={[0, -0.35, 0]} scale={[1.1, 1, 0.9]} />
      <mesh geometry={rocks[1]} material={mats.land} position={[5.4, -0.3, 1.2]} />
      <mesh geometry={rocks[2]} material={mats.land} position={[-5.9, -0.3, 1.9]} />
      <mesh geometry={rocks[3]} material={mats.land} position={[9.2, -0.25, 3]} />
      <mesh geometry={rocks[4]} material={mats.land} position={[-9, -0.2, 0.4]} />
      <Tower stone={mats.stone} trim={mats.trim} glass={mats.glass} windows={mats.windows} />
      <Gulls color={gull} count={theme.dark ? 3 : 6} />
      <Beams u={u} holder={beams} />
      <Halo u={u} flare={flare} />
    </>
  )
}

export default function Lighthouse({ still }: { still: boolean }) {
  return <Scene still={still} at={30} camera={{ position: [0, EYE, AWAY], fov: 34, near: 0.5, far: 2000 }}><World still={still} /></Scene>
}
