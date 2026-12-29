import { ChevronLeft, ChevronRight, Ellipsis, ImagePlus, Pause, Play, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { putPicture } from '../../../store/pictures'
import { drop as remove, takeOut, uid, useThings } from '../../../store/things'
import { toast } from '../../../store/ui'
import { Button, cx, IconButton, Menu, pickFile } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../photos'
import { LeftOver, picturesOf, useAllWidgets, useDrop, usePicture, useWidgetId } from './bits'

/** Its own order for every picture, the same until the page is opened again. */
const salt = Math.random() * 1e6
const luck = (id: string) => { let h = salt; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 1000003; return h }

export default function Photos() {
  const o = useMine(options)
  const frame = useWidgetId('photos')
  const all = useThings((s) => s.photos)
  const here = useAllWidgets()
  const mine = all.filter((p) => p.frame === frame)
  const list = o.mixed ? [...mine].sort((a, b) => luck(a.id) - luck(b.id)) : mine
  const [at, setAt] = useState<string | null>(null)
  const [held, setHeld] = useState(false)
  const [busy, setBusy] = useState(0)
  const i = Math.max(0, list.findIndex((p) => p.id === at))
  const now = list[i]
  const url = usePicture(now && (now.of ?? now.id))
  const go = (by: number) => { const next = list[(i + by + list.length) % list.length]; if (next) setAt(next.id) }
  const playing = o.play && !held && list.length > 1
  const next = list[(i + 1) % Math.max(1, list.length)]?.id
  useEffect(() => {
    if (!playing || !next) return
    let t: ReturnType<typeof setTimeout>
    // Nobody is looking while the page is hidden, so the picture waits.
    const wait = () => { clearTimeout(t); if (!document.hidden) t = setTimeout(() => setAt(next), o.every * 1000) }
    wait()
    document.addEventListener('visibilitychange', wait)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', wait) }
  }, [playing, next, o.every])
  const add = async (files: File[]) => {
    if (!files.length) return
    let last = ''
    const wrong: string[] = []
    setBusy(files.length)
    for (const f of files.slice(0, 200)) {
      const id = uid()
      try { await putPicture(id, f); useThings.setState((s) => ({ photos: [...s.photos, { id, frame, name: f.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Picture' }] })); last ||= id } catch (e) { wrong.push((e as Error).message) }
      setBusy((n) => n - 1)
    }
    setBusy(0)
    if (last) setAt(last)
    if (wrong.length) toast(wrong.length === 1 ? wrong[0]! : `${wrong.length} files could not be added.`, 'bad')
  }
  const pick = () => void pickFile('image/*', true).then(add)
  const { over, drop } = useDrop((d) => { const p = picturesOf(d); if (p.length) void add(p); else toast('Only pictures can go in the frame.', 'bad') })
  const clear = () => { const gone = mine; remove('photos', gone.map((p) => p.id)); toast(`${gone.length} pictures taken out.`, 'info', { label: 'Undo', run: () => useThings.setState((s) => ({ photos: [...s.photos, ...gone.filter((p) => !s.photos.some((x) => x.id === p.id))] })) }) }
  const lost = [...new Set(all.filter((p) => !here.has(p.frame)).map((p) => p.frame))].map((id) => ({ id, n: all.filter((p) => p.frame === id).length }))
  if (!now) return (
    <div className={cx('photos blank-frame', over && 'drop-here')} {...drop}>
      <b>Your pictures, up here</b><p className="quiet">Choose some or drop them in. They stay on this device and are not part of a backup.</p>
      <Button small disabled={busy > 0} onClick={pick}><ImagePlus size={14} /> {busy ? 'Adding' : 'Choose pictures'}</Button>
      <LeftOver list={lost.map((l) => ({ id: l.id, name: `${l.n} picture${l.n === 1 ? '' : 's'}` }))} use={(f) => useThings.setState((s) => ({ photos: s.photos.map((p) => (p.frame === f ? { ...p, frame } : p)) }))} bin={(f) => useThings.setState((s) => ({ photos: s.photos.filter((p) => p.frame !== f) }))} />
    </div>
  )
  return (
    <div className={cx('photos', over && 'drop-here')} {...drop} role="group" aria-roledescription="slideshow" aria-label="Photo frame">
      {url ? <img key={now.id} src={url} alt={now.name} className={o.fit} /> : url === null && <p className="quiet">{now.name} is no longer on this device.</p>}
      <div className="photo-bar">
        {list.length > 1 && <><IconButton label="Picture before" onClick={() => go(-1)}><ChevronLeft size={16} /></IconButton><small>{i + 1} of {list.length}</small><IconButton label="Next picture" onClick={() => go(1)}><ChevronRight size={16} /></IconButton>{o.play && <IconButton label={held ? 'Change by itself' : 'Hold this picture'} onClick={() => setHeld(!held)}>{held ? <Play size={14} /> : <Pause size={14} />}</IconButton>}</>}
        <Menu label="More" trigger={<Ellipsis size={16} />} items={[{ label: busy ? 'Adding' : 'Add pictures', icon: <ImagePlus size={14} />, disabled: busy > 0, run: pick }, 'line', { label: 'Take this one out', icon: <Trash2 size={14} />, danger: true, run: () => { const to = list.length > 1 ? list[(i + 1) % list.length]!.id : null; takeOut('photos', now.id, now.name); setAt(to) } }, ...(mine.length > 1 ? [{ label: 'Take all of them out', icon: <Trash2 size={14} />, danger: true, run: clear }] : [])]} />
      </div>
    </div>
  )
}
