import { withClipboard } from '../../../platform/copy'
import { ArrowUpRight, ClipboardPaste, Copy, Link as LinkIcon, Pin, Type, X } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'
import { hostOf } from '../../../core/embed'
import { asClip, type Clip } from '../../../core/things'
import { platform } from '../../../platform'
import { getPicture, putPicture } from '../../../store/pictures'
import { edit, takeOut, uid, useThings } from '../../../store/things'
import { toast } from '../../../store/ui'
import { ago, Button, cx, IconButton, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../shelf'
import { hasFiles, hasLink, hasText, maybePicture, useLanding } from '../../landing'
import { copy, picturesOf, usePicture } from './bits'
import { HeldRow } from '../../../ui/HeldRow'
import { removeLine } from '../../rowmenu'

/** Browsers only put PNG on the clipboard. */
async function copyPicture(id: string) {
  try {
    const png = getPicture(id).then(async (b) => {
      if (!b) throw new Error('gone')
      if (b.type === 'image/png') return b
      const bmp = await createImageBitmap(b)
      const c = new OffscreenCanvas(bmp.width, bmp.height)
      c.getContext('2d')!.drawImage(bmp, 0, 0)
      bmp.close()
      return c.convertToBlob({ type: 'image/png' })
    })
    await withClipboard(board => board.write([new ClipboardItem({ 'image/png': png })]))
    toast('Picture copied', 'good')
  } catch { toast('That picture could not be copied here.', 'bad') }
}

export default function Shelf() {
  const o = useMine(options)
  const clips = useThings((s) => s.clips)
  const now = useNow(60e3)
  const box = useRef<HTMLDivElement>(null)
  const put = (c: Clip) => useThings.setState((s) => {
    // The same text again only moves up.
    const same = s.clips.find((x) => x.kind !== 'picture' && c.kind !== 'picture' && x.text === c.text)
    let room = o.most
    return { clips: [same ? { ...same, at: c.at } : c, ...s.clips.filter((x) => x !== same)].filter((x) => x.pinned || room-- > 0) }
  })
  const text = (raw: string) => { const c = asClip(raw); if (c) put({ id: uid(), at: Date.now(), ...c }); return !!c }
  const pictures = async (files: Blob[]) => { for (const f of files) { const id = uid(); try { await putPicture(id, f); put({ id, at: Date.now(), kind: 'picture', name: f instanceof File ? f.name.slice(0, 80) : 'Picture' }) } catch (e) { toast((e as Error).message, 'bad') } } }
  const take = (d: DataTransfer) => { const p = picturesOf(d); if (p.length) { void pictures(p); return true } return text(d.getData('text/uri-list').split('\n').find((x) => x && !x.startsWith('#')) || d.getData('text')) }
  const { ref, sign } = useLanding(
    (d) => (hasFiles(d) && !maybePicture(d) ? { says: 'Only text, links and pictures can go here', no: true } : hasFiles(d) || hasLink(d) || hasText(d) ? { says: 'Drop to keep it here' } : null),
    (d) => void (async () => {
      const was = useThings.getState().clips, p = picturesOf(d)
      if (p.length) await pictures(p); else if (!take(d)) { toast('Text, links and pictures can go here.', 'bad'); return }
      const after = useThings.getState().clips, has = (l: Clip[], id: string) => l.some((c) => c.id === id)
      if (after === was) return
      // Back to the order it was in, with what had to make room. What came or went since then stays that way.
      toast('Added to the shelf.', 'good', { label: 'Undo', run: () => useThings.setState((s) => ({ clips: [...s.clips.filter((c) => !has(was, c.id) && !has(after, c.id)), ...was.filter((c) => has(s.clips, c.id) || !has(after, c.id)).map((c) => ({ ...(s.clips.find((x) => x.id === c.id) ?? c), at: c.at }))] })) })
    })())
  const both = useCallback((el: HTMLDivElement | null) => { box.current = el; ref(el) }, [ref])
  const latest = useRef(take)
  latest.current = take
  // Pasting works while the shelf has the focus or the pointer is over it, and never while something is being typed.
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const el = box.current
      const at = e.target as HTMLElement | null
      // With two shelves, the one that has the focus takes it, and only one does.
      const focused = document.activeElement?.closest('.clips')
      if (!el || e.defaultPrevented || (focused && focused !== el) || !e.clipboardData || at?.closest?.('input, textarea, [contenteditable]') || !(focused || el.closest('.card')?.matches(':hover'))) return
      if (latest.current(e.clipboardData)) e.preventDefault()
    }
    addEventListener('paste', paste)
    return () => removeEventListener('paste', paste)
  }, [])
  const read = async () => {
    try {
      const items = await withClipboard(board => board.read())
      let got = false
      for (const it of items) {
        const type = it.types.find((t) => t.startsWith('image/'))
        if (type) { await pictures([await it.getType(type)]); got = true } else if (it.types.includes('text/plain')) got = text(await (await it.getType('text/plain')).text()) || got
      }
      if (!got) toast('There is no text, link or picture to paste.')
    } catch { box.current?.focus(); toast('Press Ctrl V, or Command V on a Mac, to paste here.') }
  }
  const list = [...clips.filter((c) => c.pinned), ...clips.filter((c) => !c.pinned)]
  return (
    <div className="clips" ref={both} tabIndex={-1}>
      {sign}
      {clips.length > 0 && <div className="shelf-top"><Button small onClick={() => void read()}><ClipboardPaste size={14} /> Paste</Button><small className="quiet">Press one to copy it</small></div>}
      {!clips.length && <div className="empty"><b>What do you want at hand?</b><p>Keep text, links and pictures here, and press one to copy it again. Only what you put here is kept, on this device.<span className="by-mouse"> You can also drop them here.</span></p><Button small onClick={() => void read()}><ClipboardPaste size={14} /> Paste what you copied</Button></div>}
      <ul>{list.map((c) => <Row key={c.id} c={c} now={now} />)}</ul>
    </div>
  )
}

function Row({ c, now }: { c: Clip; now: number }) {
  const pic = usePicture(c.kind === 'picture' ? c.id : undefined)
  const name = c.kind === 'picture' ? c.name : c.text.trim().split('\n')[0]!.slice(0, 60)
  const take = () => void (c.kind === 'picture' ? copyPicture(c.id) : copy(c.text))
  const pin = () => edit('clips', c.id, (x) => { const { pinned, ...rest } = x; return (pinned ? rest : { ...rest, pinned: true }) as Clip })
  return (
    <HeldRow name={name} className={cx(c.pinned && 'pinned')} menu={() => [
      { label: 'Copy it', icon: <Copy size={16} />, run: take },
      ...(c.kind === 'link' ? [{ label: 'Open', icon: <ArrowUpRight size={16} />, run: () => void platform.openUrl(c.text) }] : []),
      { label: c.pinned ? 'Unpin' : 'Keep at the top', icon: <Pin size={16} />, run: pin }, 'line', removeLine(() => takeOut('clips', c.id, name)),
    ]}>
      <button type="button" className="clip" aria-label={`Copy ${name}`} onClick={take}>
        {c.kind === 'picture' ? (pic ? <img src={pic} alt="" /> : <i aria-hidden />) : <i aria-hidden>{c.kind === 'link' ? <LinkIcon size={14} /> : <Type size={14} />}</i>}
        <span><b>{c.kind === 'link' ? c.text.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : c.kind === 'picture' ? (pic === null ? 'This picture is no longer here' : c.name) : c.text}</b><small>{c.kind === 'link' ? hostOf(c.text) : c.kind === 'text' && c.text.length > 80 ? `${c.text.length} characters` : ''}{c.kind === 'link' || (c.kind === 'text' && c.text.length > 80) ? ', ' : ''}{ago(c.at, now)}</small></span>
      </button>
      <span className="row-do">
        {c.kind === 'link' && <IconButton label={`Open ${name}`} onClick={() => platform.openUrl(c.text)}><ArrowUpRight size={14} /></IconButton>}
        <IconButton label={c.pinned ? `Unpin ${name}` : `Keep ${name} at the top`} aria-pressed={!!c.pinned} onClick={pin}><Pin size={13} /></IconButton>
        <IconButton label={`Delete ${name}`} onClick={() => takeOut('clips', c.id, name)}><X size={14} /></IconButton>
      </span>
    </HeldRow>
  )
}
