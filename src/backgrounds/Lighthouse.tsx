import { Keeper } from './Keeper'
import { useFrame, useThree } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useLook } from '../app/theme'
import { useSettings } from '../store/settings'
import type { Priority } from '../core/types'
import type { Theme } from '../theme/themes'
import { airNow, drift, overcast, sheetLight, type Air } from '../world/air'
import { lampHue } from '../world/light'
import { useWorld } from '../world/now'
import { moonAge } from '../world/sky'
import { buoy, pennant, swell } from './coast'
import { daylight, hourNow } from './daylight'
import { Fall } from './Fall'
import { NOISE } from './glsl'
import { pulse, since, slowness } from './pace'
import { Scene } from './Scene'
import { spot } from './spot'
import { rock, Tower, useStone } from './tower'

/** The lamp's height above the sea. Everything else is placed around it. */
const LAMP = new THREE.Vector3(0, 11.35, 0)
const EYE = 4.4
const AWAY = 46

const shared = () => ({
  t: { value: 0 }, top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, deep: { value: new THREE.Color() }, lamp: { value: new THREE.Color() },
  stars: { value: 0 }, warm: { value: 0 }, dark: { value: 1 }, turn: { value: new THREE.Vector2(1, 0) }, power: { value: 1 }, orb: { value: new THREE.Vector3(-0.3, 0.2, -1).normalize() }, orbColor: { value: new THREE.Color() }, orbUp: { value: 1 }, side: { value: 1 },
  // The weather: how much of each, how far the clouds and the sea have moved on, and where the light on the moon comes from.
  cloud: { value: 0.4 }, fog: { value: 0 }, wind: { value: 0.3 }, wet: { value: 0 }, haze: { value: new THREE.Color() }, blown: { value: 0 }, sea: { value: 0 }, bolt: { value: 0 }, moon: { value: new THREE.Vector2(0.42, 0.9) },
})
type U = ReturnType<typeof shared>

const SKY = /* glsl */ `
uniform vec3 top, low, glow, orb, orbColor, haze; uniform float stars, warm, t, dark, side, orbUp, cloud, fog, blown, bolt;
${NOISE}
vec3 sky(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(low, top, pow(smoothstep(0.0, 0.42, h), 0.7));
  float to = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(vec2(side * 0.7, -1.0)));
  c = mix(c, glow, warm * exp(-h * 13.0) * (0.12 + 0.88 * to * to * to));
  // Few clouds leave the sky as it is. When it closes, a sheet comes in behind them and they get dark undersides.
  float shut = smoothstep(0.45, 1.0, cloud); float more = cloud - 0.4;
  c = mix(c, mix(low, top, 0.36), shut * 0.72);
  float body = fbm(vec2(d.x / (h + 0.16) * 1.1 + blown, 3.0 / (h + 0.16) * 0.5));
  float puff = smoothstep(0.52 - 0.36 * more, 0.82 - 0.22 * more, body);
  vec3 lit = mix(mix(low, glow, 0.35 * warm), mix(low, top, 0.8) * mix(0.9, 0.72, dark), shut * smoothstep(0.42, 0.74, body));
  c = mix(c, lit, puff * smoothstep(0.02, 0.16, h) * smoothstep(0.7 + 0.5 * shut, 0.25 + 0.4 * shut, h) * (0.5 + 0.2 * (1.0 - dark) + 0.25 * shut));
  c += mix(low, vec3(1.0), 0.35) * bolt * puff * 0.3;
  if (fog > 0.0) c = mix(c, haze, fog * exp(-h * mix(14.0, 3.0, fog)));
  return c;
}`

/* ---------- Sky ---------- */
function Sky({ u }: { u: U }) {
  const m = useMemo(() => new THREE.ShaderMaterial({
    uniforms: u, side: THREE.BackSide, depthWrite: false,
    vertexShader: `varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 d; uniform vec2 moon; ${SKY}
    void main() {
      vec3 n = normalize(d); vec3 c = sky(n);
      vec2 g = vec2(atan(n.x, -n.z), asin(n.y)) * 105.0; float s = hash(floor(g)); vec2 at = fract(g) - 0.5 - 0.3 * (vec2(hash(floor(g) + 7.0), hash(floor(g) + 13.0)) - 0.5);
      c += stars * step(0.955, s) * smoothstep(0.16, 0.02, length(at)) * (0.55 + 0.45 * sin(t * (0.5 + 2.0 * s) + s * 400.0)) * smoothstep(0.03, 0.3, n.y) * (s - 0.94) * 16.0;
      float o = dot(n, orb); vec3 mr = normalize(cross(orb, vec3(0.0, 1.0, 0.0))); vec3 mu = cross(mr, orb); vec2 mq = vec2(dot(n, mr), dot(n, mu)) / 0.0165; float md = length(mq); float face = 0.86 + 0.14 * smoothstep(0.25, 0.75, noise(mq * 1.25 + 4.0)); face *= mix(1.0, 0.16 + 0.84 * smoothstep(-0.1, 0.3, mq.x * moon.x + sqrt(max(0.0, 1.0 - md * md)) * moon.y), dark); c = mix(c, mix(orbColor, orbColor * face, dark), smoothstep(1.0, 0.965, md) * orbUp) + orbColor * orbUp * (pow(max(o, 0.0), 1400.0) * 0.26 + pow(max(o, 0.0), 160.0) * 0.1);
      if(n.y < .12) {
        float ridge = smoothstep(.09,.45,abs(n.x)) * (.019 + .075 * fbm(vec2(n.x * 13.,4.)));
        c = mix(c, top * .68, .79 * smoothstep(-.001,.001,ridge-n.y));
        c = mix(c,haze,(.28+.33*fog)*exp(-abs(n.y)*48.)*(.6+.4*noise(vec2(n.x*13.+t*.06,n.y*125.))));
      }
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
      vertexShader: `uniform float sea, wind; varying vec3 w;
      void main() {
        vec3 p = position; float near = smoothstep(150.0, 10.0, distance(p.xz, cameraPosition.xz));
        p.y += near * (0.7 + wind) * (0.34 * sin(p.x * 0.21 + p.z * 0.13 + sea * 0.8) + 0.2 * sin(p.x * -0.37 + p.z * 0.31 + sea * 1.15) + 0.1 * sin(p.z * 0.83 - sea * 1.6 + p.x * 0.4));
        w = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
      fragmentShader: `varying vec3 w; uniform vec3 deep, lamp; uniform vec2 turn; uniform float power, sea, wind, wet; ${SKY}
      // A calm sea: long, low swell with a fine ripple on top.
      float swell(vec2 p) { p *= vec2(0.5, 1.0); return noise(p * 0.3 + vec2(sea * 0.1, sea * 0.2)) + 0.42 * noise(p * 0.9 + vec2(-sea * 0.16, sea * 0.3)) + (0.12 + 0.17 * wind) * noise(p * 2.6 + vec2(sea * 0.24, sea * 0.42)) + (0.06 + 0.07 * wet) * noise(p * 6.5 + vec2(-sea * 0.4, sea * 0.6)); }
      void main() {
        vec3 v = cameraPosition - w; float far = length(v); v /= far;
        float e = 0.03 + far * 0.0025; float soft = (0.33 + 0.3 * wind) / (1.0 + far * 0.004);
        float h = swell(w.xz); vec3 n = normalize(vec3((h - swell(w.xz + vec2(e, 0.0))) / e * 0.4 * soft, 1.0, (h - swell(w.xz + vec2(0.0, e))) / e * 0.4 * soft));
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
        vec3 r = reflect(-v, n); r.y = abs(r.y);
        vec3 c = mix(deep * (0.8 + 0.25 * h), sky(r), clamp(fres * 0.92, 0.0, 1.0));
        vec3 toLamp = normalize(vec3(0.0, ${LAMP.y.toFixed(2)}, 0.0) - w);
        float shine = pow(max(dot(r, toLamp), 0.0), 130.0); c += lamp * shine * 1.3 * power * mix(0.25, 1.0, dark);
        vec3 toBuoy = vec3(${buoy.x}, 1.53, ${buoy.z.toFixed(1)}) - w;
        c += lamp * pow(max(dot(r, normalize(toBuoy)), 0.0), 55.0) * exp(-length(toBuoy) * 0.19);
        c += orbColor * orbUp * pow(max(dot(r, orb), 0.0), 260.0) * 0.5;
        // White horses, only when it really blows.
        if (wind > 0.4 && far < 260.0) c = mix(c, mix(low, vec3(1.0), 0.5), smoothstep(0.4, 0.9, wind) * smoothstep(1.0, 1.35, h + 0.18 * wind) * smoothstep(0.56, 0.8, noise(w.xz * vec2(1.5, 4.2) + vec2(sea * 0.5, sea * 0.3)) * 0.6 + noise(w.xz * vec2(5.0, 11.0) - sea * 0.4) * 0.45) * exp(-far * 0.012) * mix(0.75, 0.42, dark));
        vec2 out2 = w.xz; float d = length(out2); vec2 dir = out2 / max(d, 0.01);
        float lit = max(pow(max(dot(dir, turn), 0.0), 90.0), pow(max(dot(dir, -turn), 0.0), 90.0));
        c += lamp * lit * (0.12 + 0.4 * smoothstep(0.75, 1.15, h)) * smoothstep(3.0, 12.0, d) * exp(-d * 0.011) * power * mix(0.3, 1.0, dark);
        float shore = d + 1.6 * noise(dir * 3.0 + 4.0) + 0.5 * sin(t * 0.7 + noise(w.xz * 0.5) * 5.0);
        c = mix(c, mix(low, vec3(1.0), 0.55), smoothstep(1.1, 0.0, abs(shore - 9.6)) * smoothstep(0.35, 0.75, noise(w.xz * 2.4 + t * 0.35)) * 0.5);
        c = mix(c, sky(vec3(-v.x, 0.004, -v.z)), smoothstep(mix(120.0, 14.0, fog), mix(640.0, 110.0, fog), far) * mix(1.0, 0.94, fog));
        gl_FragColor = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
      }`,
    })
    return [g, m]
  }, [u])
  return <mesh geometry={g} material={m} frustumCulled={false} />
}

/* ---------- Light ---------- */
function Beams({ u, holder }: { u: U; holder: React.RefObject<THREE.Group | null> }) {
  const [g, m] = useMemo(() => {
    const g = new THREE.CylinderGeometry(9.5, 0.3, 90, 160, 1, true).translate(0, 45, 0).rotateZ(-Math.PI / 2)
    const m = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 n, v; varying float a; varying vec3 w; void main() { a = position.x / 90.0; vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; n = normalize(mat3(modelMatrix) * normal); v = normalize(cameraPosition - p.xyz); gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying vec3 n, v, w; varying float a; uniform vec3 lamp; uniform float power, t, dark; ${NOISE}
      void main() {
        float edge = pow(abs(dot(normalize(n), normalize(v))), 3.4);
        float dust = 0.62 + 0.5 * fbm(w.xy * vec2(0.13, 0.4) + vec2(-t * 0.16, t * 0.05)) + 0.02 * hash(gl_FragCoord.xy);
        float s = edge * dust * (0.62 * exp(-a * 2.6) + 0.2 * exp(-a * 20.0)) * smoothstep(1.0, 0.55, a) * power;
        gl_FragColor = vec4(lamp * s * mix(0.34, 0.8, dark), 1.0);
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
      float d = length(p); float core = exp(-d * d * 300.0) * (0.22 + 1.2 * flare) + exp(-d * 9.0) * 0.42 + exp(-d * 3.2) * 0.13;
      float streak = exp(-abs(p.y) * 90.0) * exp(-abs(p.x) * 3.6) * flare;
      gl_FragColor = vec4((lamp * core * (0.7 + 0.9 * flare) * power + lamp * streak * 0.8) * smoothstep(1.0, 0.7, d) * mix(0.55, 1.0, dark), 1.0);
    }`,
  }), [u, flare])
  return <mesh material={m} renderOrder={4} frustumCulled={false}><planeGeometry args={[26, 26]} /></mesh>
}

/* ---------- Boats and gulls ---------- */
/** A cottage on the sheltered side of the rock and a marker in the channel. */
function Coast({ u, s }: { u: U; s: ReturnType<typeof useStone> }) {
  const flag = useRef<THREE.Group>(null)
  const marker = useRef<THREE.Group>(null)
  const lamp = useRef<THREE.MeshBasicMaterial>(null)
  useFrame(() => {
    const wind = u.wind.value, sea = u.sea.value
    if (flag.current) flag.current.rotation.z = pennant(sea, wind)
    if (marker.current) {
      marker.current.position.y = swell(sea, wind)
      marker.current.rotation.z = (.07 + .14 * wind) * Math.sin(sea * 1.15)
    }
    lamp.current?.color.copy(u.lamp.value)
  })
  return <>
    <group position={[-3.9, 1.67, 1.2]} rotation-y={.24}>
      <mesh castShadow receiveShadow><boxGeometry args={[2.65, 2.6, 1.8]} /><meshStandardMaterial color="#efd7ad" /></mesh>
      <mesh position={[-.86, 1.91, -.24]} material={s.rail}><boxGeometry args={[.35, 1.24, .38]} /></mesh>
      {[-1, 1].map(d => <group key={d}>
        <mesh rotation-x={d * .59} position={[0, 1.62, d * .53]} castShadow>
          <boxGeometry args={[3.08, .18, 1.42]} /><meshStandardMaterial color="#a34137" />
        </mesh>
        <mesh position={[d * .83, .72, .91]} material={s.recess}><boxGeometry args={[.62, .76, .07]} /></mesh>
        <mesh position={[d * .83, .72, .96]} material={s.pane}><boxGeometry args={[.48, .6, .04]} /></mesh>
        <mesh position={[d * .83, .72, 1]} material={s.rail}><boxGeometry args={[.05, .62, .04]} /></mesh>
      </group>)}
      <mesh position={[0, .12, .92]} material={s.rail}><boxGeometry args={[.55, 1.82, .09]} /></mesh>
      <mesh position={[0, .72, .98]} material={s.pane}><boxGeometry args={[.36, .34, .04]} /></mesh>
      <mesh position={[-1.98, .46, .34]} material={s.rail}><cylinderGeometry args={[.032, .052, 4.42, 8]} /></mesh>
      <group ref={flag} position={[-1.98, 2.59, .34]}>
        <mesh rotation-z={Math.PI / 2} position={[-.72, -.28, 0]}>
          <coneGeometry args={[.34, 1.46, 4]} /><meshBasicMaterial color="#f56042" />
        </mesh>
      </group>
    </group>
    <group ref={marker} position={[buoy.x, 0, buoy.z]}>
      <mesh><cylinderGeometry args={[.58, .43, .72, 16]} /><meshStandardMaterial color="#e44a32" /></mesh>
      <mesh position={[0, .44, 0]}><cylinderGeometry args={[.48, .58, .18, 16]} /><meshStandardMaterial color="#ffe6bb" /></mesh>
      <mesh position={[0, .96, 0]} material={s.rail}><cylinderGeometry args={[.1, .24, 1, 8]} /></mesh>
      <mesh position={[0, 1.53, 0]}><sphereGeometry args={[.19, 12, 8]} /><meshBasicMaterial ref={lamp} /></mesh>
    </group>
  </>
}

function Cutters() {
  const boats = useRef<THREE.Group>(null)
  const hull = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const points: number[] = [], colors: number[] = []
    function face(c: string, ...xy: number[]) {
      const color = new THREE.Color(c)
      for (let i = 0; i < xy.length; i += 2) {
        points.push(xy[i], xy[i + 1], 0)
        colors.push(color.r, color.g, color.b)
      }
    }
    face('#182639', -3,.76, 3,.76, 2,-.25, -3,.76, 2,-.25, -2,-.25)
    face('#ebbf88', -.12,.91, -.12,5.7, -2.65,.91)
    face('#b9805c', .08,.91, .08,4.85, 2.16,.91)
    face('#fff4b5', -.23,5.68, .23,5.68, 0,6.13)
    g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    return g
  }, [])
  useLayoutEffect(() => () => hull.dispose(), [hull])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    boats.current?.children.forEach((b, i) => {
      b.position.set((i ? -1 : 1) * (((t - 30) * (1 + i * .4) + 63 - i * 11) % 170 - 85), .04 + .08 * Math.sin(t + i), -24 - i * 26)
      b.rotation.z = .05 * Math.sin(t * 1.4 + i)
    })
  })
  return <group ref={boats}>{[0, 1].map((i) => <mesh key={i} geometry={hull}><meshBasicMaterial side={THREE.DoubleSide} vertexColors /></mesh>)}</group>
}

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
  return <group ref={ref}>{Array.from({ length: count }, (_, i) => <mesh key={i} geometry={g} material={m} scale={0.78} />)}</group>
}

/** Light added over a blue-green night turns greenish, so a warm lamp starts out a little redder than the theme's own color. */
const lampOf = (a: THREE.Color) => (a.r > a.b ? a.lerp(new THREE.Color(1, 0.58, 0.3), 0.34) : a)

function tint(theme: Theme, u: U, air: Air, real: boolean) {
  const { day, night, glow, evening } = daylight(hourNow(), useWorld.getState().sky?.sun)
  const shut = overcast(air.cloud)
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
  u.haze.value.copy(theme.dark ? L(u.low.value.clone(), support, 0.1) : L(u.low.value.clone(), '#ffffff', 0.35))
  u.stars.value *= (1 - 0.96 * shut) * (1 - air.fog)
  u.warm.value = glow * (theme.dark ? 0.85 : 0.8) * (1 - 0.7 * shut)
  u.side.value = evening ? 1 : -1
  u.dark.value = theme.dark ? 1 : 0
  u.orbColor.value.copy(theme.dark ? L(c('#f3ecd8'), support, 0.12) : c('#fffdf4'))
  u.orbUp.value = (theme.dark ? Math.max(0, night * 1.4 - 0.4) : 1) * (1 - 0.86 * shut) * (1 - 0.8 * air.fog)
  // The moon of tonight. South of the equator it is seen the other way round.
  const a = moonAge(Date.now()) * Math.PI * 2
  if (real) u.moon.value.set(Math.sin(a) * ((useSettings.getState().place?.lat ?? 0) < 0 ? -1 : 1), -Math.cos(a))
  else u.moon.value.set(0.42, 0.9)
  return { day, night, glow }
}
/** The light on this theme, colored by what is waiting. */
function lampFor(theme: Theme, p: Priority | undefined) {
  const own = theme.dark ? theme.colors.accent : '#fff0c8'
  const c = new THREE.Color().setStyle(p ? lampHue(own, p) : own, THREE.LinearSRGBColorSpace)
  return p || !theme.dark ? c : lampOf(c)
}
/** A lamp shows less by day. Behind the clock on the dashboard it is softer too, so the time stays easy to read. */
const lampPower = (dark: boolean, night: number, mode: string) => (dark ? 0.5 + 0.5 * night : 0.5) * (mode === 'dashboard' ? 0.72 : 1)

/** How far along the swing to another place is, from when it began. Slower at the end than at the start. */
const eased = (at: number) => { const k = Math.min(1, (performance.now() - at) / 380); return 1 - (1 - k) ** 3 }

function World({ still }: { still: boolean }) {
  const { theme } = useLook()
  const mode = useSettings((s) => s.mode)
  const { camera, size, gl, scene } = useThree()
  const u = useMemo(shared, [])
  const flare = useMemo(() => ({ value: 0 }), [])
  const beams = useRef<THREE.Group>(null)
  const light = useRef<THREE.PointLight>(null)
  const sun = useRef<THREE.DirectionalLight>(null)
  const sky = useRef<THREE.HemisphereLight>(null)
  const fill = useRef<THREE.DirectionalLight>(null)
  const head = useRef({ angle: 2.5, speed: 0.34, minute: -1, power: 1 })
  const s = useStone()
  const air = useRef(airNow(useWorld.getState().sky))
  const told = useMemo(() => ({ value: useWorld.getState().light ? 1 : 0 }), [])
  const lampTo = useMemo(() => lampFor(theme, useWorld.getState().light?.priority), [])
  const mist = useMemo(() => new THREE.FogExp2(0, 0), [])
  const storm = useMemo(sheetLight, [])
  /** Where the lamp stands on the screen, where it is going, and when it set off. */
  const way = useRef<{ from: number[]; to: number[]; at: number; zoom: number } | null>(null)
  const lens = useRef<THREE.Group>(null)
  const gull = useMemo(() => new THREE.Color(), [])
  const rocks = useMemo(() => [rock(6.6, 1.3, 0.34, 30), rock(3.2, 4.1, 0.5, 20), rock(2.3, 7.7, 0.62, 18), rock(1.3, 2.2, 0.7, 12), rock(0.9, 9.4, 0.7, 10)], [])

  const paint = () => {
    const a = air.current
    const { day, night } = tint(theme, u, a, useSettings.getState().world.weather)
    const shut = overcast(a.cloud)
    head.current.power = lampPower(theme.dark, night, mode) * (1 + 0.3 * a.fog)
    mist.color.copy(u.haze.value)
    mist.density = 0.0135 * a.fog + 0.0022 * (a.rain + a.snow)
    const { bg, bg2, ink } = theme.colors
    const C = (hex: string, to: string, k: number) => new THREE.Color(hex).lerp(new THREE.Color(to), k)
    s.wall.color.copy(theme.dark ? C('#ece5d3', bg2, 0.06) : C('#fffaf0', bg, 0.03))
    s.trim.color.copy(theme.dark ? C(bg2, '#6f9a9a', 0.24) : C(ink, '#4f7d8c', 0.55))
    s.rail.color.copy(s.trim.color)
    s.recess.color.copy(s.trim.color).multiplyScalar(0.55)
    s.land.color.copy(theme.dark ? C(bg2, '#5d7072', 0.5) : C('#b9ab93', bg, 0.2))
    if (a.snow) s.land.color.lerp(new THREE.Color(theme.dark ? '#b9cdd2' : '#ffffff'), 0.55 * a.snow)
    s.pane.color.set('#ffbd58').lerp(new THREE.Color('#fff2af'), night * .65)
    gull.set(theme.dark ? bg2 : '#ffffff').lerp(new THREE.Color(theme.dark ? '#dfeeea' : bg), theme.dark ? 0.76 : 0.05)
    sky.current!.color.copy(u.low.value)
    sky.current!.groundColor.set(bg)
    // Against a sky that is nearly white, full sun turns the walls the same white and the middle of the tower disappears.
    const pale = theme.dark ? 0 : THREE.MathUtils.smoothstep((u.low.value.r + u.low.value.g + u.low.value.b) / 3, 0.78, 0.86)
    sky.current!.intensity = theme.dark ? 1.25 + 1.1 * day : 1.55 - 0.35 * pale
    sun.current!.color.copy(u.orbColor.value).lerp(u.glow.value, u.warm.value * 0.7)
    sun.current!.intensity = (theme.dark ? 1.7 + 0.9 * day : 3 - 1.35 * pale) * (1 - 0.5 * Math.max(shut, a.fog))
    // Light thrown back by the sea. Without it the faces turned away from the moon are as dark as the sky, and look cut off.
    fill.current!.color.copy(u.orbColor.value).lerp(u.low.value, 0.35)
    fill.current!.intensity = theme.dark ? 1.15 + 0.35 * day : 0.7
    lampTo.copy(lampFor(theme, useWorld.getState().light?.priority))
  }
  useLayoutEffect(paint)
  useLayoutEffect(() => { u.lamp.value.copy(lampTo) }, [theme, u, lampTo])
  useLayoutEffect(() => { scene.fog = mist; return () => { scene.fog = null } }, [scene, mist])
  // The light changes at the next picture, whatever it is that landed or was dealt with.
  useLayoutEffect(() => useWorld.subscribe((a, b) => { if (a.light !== b.light || a.sky !== b.sky) head.current.minute = -1 }), [])
  // Only the light turns, so the shadows on the stone are drawn once and kept.
  useLayoutEffect(() => {
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap; gl.shadowMap.autoUpdate = false; gl.shadowMap.needsUpdate = true
  }, [gl])

  /** Slides the picture so the lamp lands on its spot whatever the window's shape. A zoom goes towards the lamp. */
  const aim = (x: number, y: number, ox: number, oy: number, zoom: number) => {
    const cam = camera as THREE.PerspectiveCamera
    cam.zoom = zoom
    cam.clearViewOffset()
    const at = LAMP.clone().project(cam)
    cam.setViewOffset(size.width, size.height, ((at.x + 1) / 2 - x) * size.width, ((1 - at.y) / 2 - y) * size.height, size.width, size.height)
    u.orb.value.set(ox * 2 - 1, 1 - oy * 2, 0.5).unproject(cam).sub(cam.position).normalize()
  }
  // Another mode has the lamp somewhere else. The view swings over to it, and the page is told where that is.
  const was = useRef({ size, calm: still })
  useLayoutEffect(() => {
    const cam = camera as THREE.PerspectiveCamera
    const { lamp: [x, y], orb } = spot(mode, size.width)
    cam.fov = size.width < 700 ? 40 : 34
    cam.position.set(0, EYE, AWAY)
    cam.rotation.set(0, 0, 0)
    cam.updateMatrixWorld()
    const to = [x, y, orb[0], orb[1]]
    const old = way.current
    const jump = still || !old || was.current.size !== size
    was.current = { size, calm: still }
    way.current = { from: jump ? to : old.from.map((v, i) => v + (old.to[i]! - v) * eased(old.at)), to, at: jump ? -1e9 : performance.now(), zoom: old?.zoom ?? 1 }
    if (jump) aim(x, y, orb[0], orb[1], way.current.zoom)
    const root = document.documentElement.style
    root.setProperty('--lamp-x', `${x * 100}%`)
    root.setProperty('--lamp-y', `${y * 100}%`)
    return () => { root.removeProperty('--lamp-x'); root.removeProperty('--lamp-y') }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, size, mode, u, still])

  const painted = useRef(0)
  useFrame(({ clock }, dt) => {
    const h = head.current
    const { sky: outside } = useWorld.getState()
    const a = air.current
    const minute = Math.floor(Date.now() / 60000)
    const moving = drift(a, airNow(outside), still ? 99 : dt / Math.max(0.2, slowness()))
    const now = performance.now()
    if (h.minute !== minute || (moving && (still || now - painted.current > 90))) { h.minute = minute; painted.current = now; paint() }
    const k = still ? 1 : 1 - Math.exp(-dt * 1.7)
    u.lamp.value.lerp(lampTo, k)
    told.value += ((useWorld.getState().light ? 1 : 0) - told.value) * k
    light.current?.color.copy(u.lamp.value)
    u.cloud.value = a.cloud; u.fog.value = a.fog; u.wind.value = a.wind; u.wet.value = a.rain
    // Added up rather than worked out from the time, or the clouds would jump whenever the wind changes.
    u.blown.value += dt * (0.003 + 0.01 * a.wind)
    u.sea.value += dt * (0.76 + 0.8 * a.wind)
    u.bolt.value = still ? 0 : storm(clock.elapsedTime, !!outside?.storm)
    const v = way.current
    if (v && !still) {
      const part = eased(v.at)
      const zoom = 1 + 0.075 * (1 - slowness()) / 0.6
      if (part < 1 || v.at > 0 || Math.abs(zoom - v.zoom) > 1e-5) {
        const [x, y, ox, oy] = v.from.map((f, i) => f + (v.to[i]! - f) * part)
        v.zoom = zoom
        aim(x!, y!, ox!, oy!, zoom)
        if (part === 1) v.at = -1e9
      }
    }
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
    if (lens.current) lens.current.rotation.y = -h.angle
    if (light.current) light.current.intensity = (theme.dark ? 46 : 8) * (1 + wake)
  })

  return (
    <>
      <hemisphereLight ref={sky} />
      <directionalLight ref={sun} position={[-20, 15, 15]} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-13} shadow-camera-right={13} shadow-camera-top={15} shadow-camera-bottom={-6} shadow-camera-far={60} shadow-bias={-0.0006} shadow-normalBias={0.03} />
      <directionalLight ref={fill} position={[22, 7, 13]} />
      <pointLight ref={light} position={[0, LAMP.y, 0.9]} distance={26} decay={1.5} />
      <Sky u={u} />
      <Sea u={u} />
      <Cutters />
      <Coast u={u} s={s} />
      <mesh geometry={rocks[0]} material={s.land} castShadow receiveShadow position={[0, -0.12, 0]} scale={[1.1, 1, 0.9]} />
      <mesh geometry={rocks[1]} material={s.land} castShadow receiveShadow position={[5.4, -0.3, 1.2]} />
      <mesh geometry={rocks[2]} material={s.land} castShadow receiveShadow position={[-5.9, -0.3, 1.9]} />
      <mesh geometry={rocks[3]} material={s.land} castShadow receiveShadow position={[9.2, -0.25, 3]} />
      <mesh geometry={rocks[4]} material={s.land} castShadow receiveShadow position={[-9, -0.2, 0.4]} />
      <Keeper still={still} />
      <Tower s={s} lens={lens} lamp={u.lamp} told={told} />
      <Gulls color={gull} count={theme.dark ? 3 : 6} />
      <Beams u={u} holder={beams} />
      <Halo u={u} flare={flare} />
      <Fall air={air} u={u} still={still} from={[0, EYE, AWAY]} />
    </>
  )
}

export default function Lighthouse({ still }: { still: boolean }) {
  return <Scene still={still} at={30} camera={{ position: [0, EYE, AWAY], fov: 34, near: 0.5, far: 2000 }}><World still={still} /></Scene>
}
