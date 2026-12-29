import { useEffect, useRef } from 'react'
import { useLook } from '../app/theme'
import { NOISE } from './glsl'
import { courses, MOST, PER_HOUR, perHour, RAYS, waterLine } from '../world/day'
import { lampHue } from '../world/light'
import { useWorld } from '../world/now'
import { pace, pulse, ratio, slowness, tempo } from './pace'
import { cellSize } from './pixel/grid'

const VERT = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0, 1); }`
const HEAD = `#version 300 es
precision highp float;
uniform vec2 size; uniform float t; uniform vec3 bg, bg2, ink, accent, support; uniform float dark; uniform float hit; uniform float hitAge; uniform vec2 point;
// What comes from the person's own day and from the weather. Everything is 0 when there is nothing to show.
uniform vec3 lampTint; uniform float air, wind, known, tide, hour; uniform vec4 echo[${MOST}], ray[${RAYS}];
out vec4 o;
${NOISE}
/** A warm lamp added over a blue-green night turns green, so it starts out a little redder. */
vec3 lampColor(vec3 c) { return c.r > c.b ? mix(c, vec3(1.0, 0.56, 0.24), 0.36 * dark) : c; }
`
/** For 2D: a few steps of brightness, with a narrow weave where one step meets the next. */
const PIXELS = /* glsl */ `
float weave(vec2 p) { ivec2 q = ivec2(p) & 3; int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5); return (float(m[q.y * 4 + q.x]) + 0.5) / 16.0; }
void main() {
  scene(); vec3 c = o.rgb; float l = max(max(c.r, c.g), max(c.b, 0.004)); float v = sqrt(l) * 15.0;
  float q = (floor(v) + step(weave(gl_FragCoord.xy), clamp((fract(v) - 0.5) * 2.6 + 0.5, 0.0, 1.0))) / 15.0;
  o = vec4(clamp(c * (q * q / l), 0.0, 1.0), 1.0);
}`
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]

/** One shader over the whole window. No library, so the lightest backgrounds stay light. */
export default function Quad({ code, still, speed = 1, flat = false }: { code: string; still: boolean; speed?: number; /** As pixel art, on the same grid as the buddies. */ flat?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const { theme } = useLook()
  const colors = useRef(theme)
  colors.current = theme
  const redraw = useRef<() => void>(() => {})
  useEffect(() => { redraw.current() }, [theme])
  useEffect(() => {
    const c = ref.current!
    const gl = c.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power', depth: false })
    // Without WebGL the gradient underneath is what shows.
    if (!gl) { c.hidden = true; return }
    let stop: (() => void) | null = null
    let time = 0
    let at: Record<string, WebGLUniformLocation | null> = {}
    const setup = () => {
      const prog = gl.createProgram()!
      for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, HEAD + (flat && !code.includes('// flat fields') ? code.replace('void main()', 'void scene()') + PIXELS : code)]] as const) {
        const s = gl.createShader(type)!
        gl.shaderSource(s, src); gl.compileShader(s)
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('background:', gl.getShaderInfoLog(s))
        gl.attachShader(prog, s)
      }
      gl.linkProgram(prog)
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { c.hidden = true; return false }
      gl.useProgram(prog)
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      const p = gl.getAttribLocation(prog, 'p')
      gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0)
      at = Object.fromEntries(['size', 't', 'bg', 'bg2', 'ink', 'accent', 'support', 'dark', 'hit', 'hitAge', 'point', 'lampTint', 'air', 'wind', 'known', 'tide', 'hour', 'echo', 'ray'].map((n) => [n, gl.getUniformLocation(prog, n)]))
      return true
    }
    if (!setup()) return
    const fit = () => {
      const cell = flat ? cellSize() : 0
      const r = ratio(), w = flat ? Math.ceil(innerWidth / cell) : Math.round(innerWidth * r), h = flat ? Math.ceil(innerHeight / cell) : Math.round(innerHeight * r)
      if (flat) { c.style.width = `${w * cell}px`; c.style.height = `${h * cell}px` }
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; gl.viewport(0, 0, w, h) }
    }
    const eye = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 }
    const move = (e: PointerEvent) => { eye.tx = e.clientX / innerWidth; eye.ty = 1 - e.clientY / innerHeight }
    // Each of these moves towards what is true now, so a change is seen and never jumps.
    const own = { lamp: null as [number, number, number] | null, air: 40, wind: 0.3, tide: 0, known: 0, shape: 0, hour: PER_HOUR, course: [0, 0] as [number, number], echo: new Float32Array(MOST * 4), ray: new Float32Array(RAYS * 4) }
    const world = (dt: number) => {
      const w = useWorld.getState()
      const k = still || !own.lamp ? 1 : 1 - Math.exp(-dt * 1.7)
      const lamp = rgb(lampHue(colors.current.colors.accent, w.light?.priority))
      own.lamp = own.lamp ? own.lamp.map((v, i) => v + (lamp[i]! - v) * k) as [number, number, number] : lamp
      own.wind += ((w.sky ? w.sky.wind : 0.3) - own.wind) * k
      own.tide += ((w.tide ? waterLine(w.tide.times) : 0) - own.tide) * k
      own.known += ((w.tide ? 1 : 0) - own.known) * k
      const wake = still ? 0 : pulse.force * Math.exp((pulse.at - performance.now()) / 1100)
      own.air += dt * tempo.now * slowness() * (0.4 + 2 * own.wind + 1.3 * wake)
      if (own.shape !== c.width / c.height) { own.shape = c.width / c.height; own.course = courses(own.shape); own.hour = perHour(own.shape) }
      const [way, wide] = own.course
      for (let i = 0; i < MOST; i++) {
        const e = w.echoes[i], at = i * 4
        if (e) { own.echo[at] = way + e.from * wide; own.echo[at + 1] = e.hours * own.hour; own.echo[at + 2] = e.size }
        own.echo[at + 3]! += ((e ? 1 : 0) - own.echo[at + 3]!) * k
      }
      for (let i = 0; i < RAYS; i++) {
        const r = w.rays[i], at = i * 4
        if (r) { own.ray[at] = (((0.36 + i * 0.618034) % 1) - 0.5) * 0.94 * (c.width / c.height); own.ray[at + 1] = r.focus ? 1 : 0 }
        own.ray[at + 2]! += ((r ? 1 : 0) - own.ray[at + 2]!) * k
      }
      gl.uniform3fv(at.lampTint!, own.lamp); gl.uniform1f(at.air!, own.air); gl.uniform1f(at.wind!, own.wind); gl.uniform1f(at.tide!, own.tide); gl.uniform1f(at.known!, own.known); gl.uniform1f(at.hour!, own.hour)
      gl.uniform4fv(at.echo!, own.echo); gl.uniform4fv(at.ray!, own.ray)
    }
    // Starts well into the movement, so a still picture is not the plain first frame.
    const draw = (s: number, dt: number) => {
      const { colors: k, dark } = colors.current
      eye.x += (eye.tx - eye.x) * Math.min(1, dt * 2.5); eye.y += (eye.ty - eye.y) * Math.min(1, dt * 2.5)
      gl.uniform2f(at.size!, c.width, c.height)
      time = s
      world(dt)
      gl.uniform1f(at.t!, 40 + s * speed)
      for (const n of ['bg', 'bg2', 'ink', 'accent', 'support'] as const) gl.uniform3fv(at[n]!, rgb(k[n]))
      gl.uniform1f(at.dark!, dark ? 1 : 0)
      const age = still ? 99 : (performance.now() - pulse.at) / 1000
      gl.uniform1f(at.hitAge!, Math.min(99, age)); gl.uniform1f(at.hit!, pulse.force)
      gl.uniform2f(at.point!, eye.x, eye.y)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    const once = () => { fit(); draw(time, 0) }
    redraw.current = once
    const start = () => { stop?.(); stop = null; once(); if (!still) { const from = time; stop = pace((s, dt) => draw(from + s, dt), fit, flat ? () => 82 : undefined, true) } }
    const lost = (e: Event) => { e.preventDefault(); stop?.(); stop = null }
    const back = () => { if (setup()) start() }
    start()
    const size = () => (still ? once() : fit())
    addEventListener('resize', size)
    const off = still ? useWorld.subscribe(once) : () => {}
    if (!still) addEventListener('pointermove', move, { passive: true })
    c.addEventListener('webglcontextlost', lost); c.addEventListener('webglcontextrestored', back)
    return () => {
      stop?.(); off(); redraw.current = () => {}
      removeEventListener('resize', size); removeEventListener('pointermove', move)
      c.removeEventListener('webglcontextlost', lost); c.removeEventListener('webglcontextrestored', back)
      // React may mount the same canvas twice while developing, and a lost context cannot be used again.
      if (!import.meta.env.DEV) gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [code, still, speed, flat])
  return <canvas ref={ref} className={flat ? 'scene pixels' : 'scene'} />
}
