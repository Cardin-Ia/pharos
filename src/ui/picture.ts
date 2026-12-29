import { useEffect, useState } from 'react'
import { everyWidget } from '../store/contents'
import { getPicture, sweep } from '../store/pictures'
import { useThings } from '../store/things'

/** Every picture that something still goes by: in a photo frame, on the shelf, or behind a widget. */
const used = () => { const s = useThings.getState(); return new Set([...[...s.photos, ...s.clips].map((x) => x.id), ...everyWidget().flatMap((w) => (typeof w.set?.photo === 'string' ? [w.set.photo] : []))]) }

/** The address of a kept picture. Undefined while it is being fetched, null when it is gone. */
export function usePicture(id: string | undefined): string | null | undefined {
  const [got, set] = useState<{ id: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!id) return
    let url: string | null = null
    let off = false
    void getPicture(id).catch(() => null).then((b) => { if (off) return; url = b && URL.createObjectURL(b); set({ id, url }) })
    return () => { off = true; if (url) URL.revokeObjectURL(url) }
  }, [id])
  useEffect(() => { if (id) sweep(used) }, [id])
  return got?.id === id ? got?.url : undefined
}
