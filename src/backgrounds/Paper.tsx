import { GodRays, MeshGradient } from '@paper-design/shaders-react'
import { useLook } from '../app/theme'
import { useWorld } from '../world/now'
import { ratio } from './pace'

/** Two backgrounds drawn with Paper Shaders. They pause by themselves when the window is hidden. */
export default function Paper({ kind, still }: { kind: 'godrays' | 'mesh'; still: boolean }) {
  const { theme } = useLook()
  const pace = useWorld((s) => s.focus) ? 0.4 : 1
  const { bg, bg2, accent, support } = theme.colors
  const common = { className: 'scene', minPixelRatio: 1, maxPixelCount: Math.round(1600 * 900 * ratio()), width: '100%', height: '100%', frame: 42_000 }
  const soft = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, '0')
  if (kind === 'mesh') return <MeshGradient {...common} speed={still ? 0 : 0.28 * pace} colors={[bg, bg2, theme.dark ? support : '#ffffff', bg, theme.dark ? bg2 : accent + '55']} distortion={0.85} swirl={0.35} grainOverlay={0.04} />
  return <GodRays {...common} speed={still ? 0 : 0.5 * pace} offsetX={0.26} offsetY={-0.55} colorBack={bg} colorBloom={soft(accent, 0.7)} colors={[soft(accent, theme.dark ? 0.34 : 0.4), soft(support, theme.dark ? 0.28 : 0.3), soft(theme.dark ? bg2 : '#ffffff', 0.7)]} density={0.32} spotty={0.28} midSize={0.16} midIntensity={0.35} intensity={0.72} bloom={0.35} />
}
