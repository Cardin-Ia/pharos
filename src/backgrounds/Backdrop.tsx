import { useEffect, useState } from 'react'
import { useLook } from '../app/theme'
import { useSettings } from '../store/settings'
import { getMedia } from './media'

/** The person's own picture or clip, read from this device. */
function Mine({ kind, still }: { kind: 'image' | 'video'; still: boolean }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let u: string | null = null
    let gone = false
    void getMedia(kind).then((f) => { if (!f || gone) return; u = URL.createObjectURL(f); setUrl(u) }).catch(() => {})
    return () => { gone = true; if (u) URL.revokeObjectURL(u) }
  }, [kind])
  if (!url) return null
  return kind === 'image' ? <img src={url} alt="" /> : <video src={url} muted loop playsInline autoPlay={!still} />
}

export function Backdrop() {
  const { background, calm, low } = useLook()
  // A theme that asks for a gradient gets one from its own colors. Picked colors only count once a gradient was picked.
  const { backgroundDim, gradient, background: picked } = useSettings()
  return (
    <div className="backdrop" data-bg={background} aria-hidden style={picked === 'gradient' ? { background: `linear-gradient(${gradient.angle}deg, ${gradient.from}, ${gradient.to})` } : undefined}>
      {(background === 'image' || background === 'video') && <Mine key={background} kind={background} still={calm || low} />}
      <i className="dimmer" style={{ opacity: backgroundDim }} />
    </div>
  )
}
