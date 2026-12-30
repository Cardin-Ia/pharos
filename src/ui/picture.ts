import { useEffect, useState } from 'react'
import { everyWidget } from '../store/contents'
import { useData } from '../store/data'
import { useLayout, type WidgetRef } from '../store/layout'
import { getPicture } from '../store/pictures'
import { useThings } from '../store/things'
import { useUndo } from '../store/undo'

const photoOf = (w: WidgetRef) => (typeof w.set?.photo === 'string' ? [w.set.photo] : [])
/** Every picture that something still goes by: in a photo frame, on the shelf, behind a widget, or in a step that can be undone here. */
export const usedPictures = () => {
  const { photos, clips } = useThings.getState()
  const { tasks } = useData.getState()
  const { past, next } = useUndo.getState()
  const trial = useLayout.getState().trial?.original.pages.flatMap((p) => p.items.flatMap((i) => i.widgets)) ?? []
  const back = [...past, ...next].flatMap((x) => [...x.pages.flatMap((p) => [p.page, p.after]).flatMap((p) => p.items).flatMap((i) => i.widgets), ...(x.fill ? [...x.fill.was, ...x.fill.after] : [])])
  return new Set([...photos.map((p) => p.of ?? p.id), ...clips.map((c) => c.id), ...tasks.flatMap((t) => t.picture ?? []), ...[...everyWidget(), ...trial, ...back].flatMap(photoOf)])
}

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
  return got?.id === id ? got?.url : undefined
}
