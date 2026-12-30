import { recall } from './rhythm'
import { SCENES } from './scenes'
import { Heart, Mic, Send, Undo2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useModel } from '../ask-model/connection'
import { BUDDIES } from '../buddies/list'
import { useSettings, type BuddyId } from '../store/settings'
import { ui } from '../store/ui'
import { Icon } from '../ui/Icon'
import { Button, IconButton } from '../ui/kit'
import { accept, decline, undoEntry } from './jobs'
import { playNow, tell, useNowCrew } from './live'
import type { Tone } from './scenes'
import { bond, BOND, crew, jobOf, JOBS, toggleMate, useCrew } from './state'
import { canListen, listen } from './hear'
import { answer, doJob, type Answer } from './talk'

const GAMES: [Tone, string][] = [['catch', 'Play catch'], ['race', 'Race'], ['dance', 'Dance'], ['prank', 'Prank'], ['fish', 'Go fishing'], ['work', 'Work together']]
/** What opens when you press somebody of the crew: who it is, what it is doing, and a line to write to it. */
export function MateCard({ id, at, close, hang }: { id: BuddyId; hang?: () => boolean; at: () => { x: number; y: number }; close: () => void }) {
  const s = useCrew(), who = BUDDIES.find((b) => b.id === id)!, one = s.one[id], job = jobOf(s, id), name = one?.nick || who.name
  const here = useNowCrew((x) => x.here), model = useModel((x) => x.choice)
  const [q, setQ] = useState(''), [reply, setReply] = useState<Answer | null>(null), [busy, setBusy] = useState(false), [love, setLove] = useState(0)
  const [hears, setHears] = useState(false), mic = useRef<(() => void) | null>(null)
  useEffect(() => () => mic.current?.(), [])
  const voiceAllowed = useSettings((s) => s.allow?.speech !== false)
  useEffect(() => { if (!voiceAllowed) mic.current?.() }, [voiceAllowed])
  const talk = () => { if (mic.current) { mic.current(); return } setHears(true); mic.current = listen((t) => setQ(t), (why) => { mic.current = null; setHears(false); if (why) setReply({ text: why }); else field.current?.focus({ preventScroll: true }) }) }
  const box = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), work = useRef<AbortController | null>(null)
  useLayoutEffect(() => {
    const el = box.current!, p = at(), w = el.offsetWidth, h = el.offsetHeight
    el.style.left = `${Math.min(innerWidth - w - 10, Math.max(10, p.x - w / 2))}px`
    el.style.top = `${Math.max(10, Math.min(innerHeight - h - 10, p.y - h - 6 > 10 ? p.y - h - 6 : p.y + 70))}px`
  })
  const last = useRef(close); last.current = close
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null
    if (matchMedia('(pointer: fine)').matches) field.current?.focus({ preventScroll: true }); else box.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); last.current() } }
    const out = (e: PointerEvent) => { const t = e.target as Element; if (!box.current?.contains(t) && !t.closest('.mate')) last.current() }
    addEventListener('keydown', key, true); addEventListener('pointerdown', out, true)
    return () => { removeEventListener('keydown', key, true); removeEventListener('pointerdown', out, true); work.current?.abort(); if (box.current?.contains(document.activeElement) || document.activeElement === document.body) was?.focus?.({ preventScroll: true }) }
  }, [id])
  const send = async () => {
    if (!q.trim() || busy) return
    const w = (work.current = new AbortController())
    setBusy(true)
    try { setReply(await answer(id, q, w.signal)); setQ('') } catch (e) { if (!w.signal.aborted) setReply({ text: e instanceof Error ? e.message : 'That did not work.' }) } finally { if (!w.signal.aborted) setBusy(false) }
  }
  const memory = recall(s, id, Date.now())
  const entry = reply ? s.log.find((e) => e.id === reply.entry) : s.log.find((e) => e.who === id && e.state === 'offer')
  const friends = here.filter((x) => x !== id).map((x) => ({ x, ...bond(crew(), id, x) })).sort((a, b) => b.times - a.times || +(a.kind === 'new') - +(b.kind === 'new')).slice(0, 3)
  return createPortal(
    <div ref={box} className="mate-card" role="dialog" aria-label={name} tabIndex={-1} style={{ '--buddy': who.color } as React.CSSProperties}>
      <header><img src={`./buddies/${id}.webp`} alt="" width={42} height={60} /><span><b>{name}</b><small>{who.about}</small></span><IconButton label="Close" onClick={close}><X size={16} /></IconButton></header>
      <small>{memory.mood} · {Math.round(memory.energy * 100)}% energy · Likes {SCENES[memory.favorite]?.name.toLowerCase()}</small>
      {memory.last && !reply && !entry && <details><summary>Last update</summary><p>{memory.last.text}</p></details>}
      {job && <p className="mate-job"><Icon name={JOBS[job].icon} size={15} /><span>{JOBS[job].busy}</span><Button small onClick={() => setReply(doJob(id, job))}>Do it now</Button></p>}
      {(reply || entry) && <div className="mate-reply" role="status">
        <p>{reply?.text ?? entry!.text}</p>
        {entry?.detail && entry.state === 'offer' && <ul>{entry.detail.split('\n').slice(0, 8).map((l, i) => <li key={i}>{l}</li>)}</ul>}
        {reply?.save && <span className="btn-line"><Button small tone="main" onClick={() => { reply.save!(); setReply({ text: reply.yes ? 'On it.' : 'Written down.' }) }}>{reply.yes ?? 'Yes, save it'}</Button><Button small onClick={() => setReply(null)}>No</Button></span>}
        {entry?.state === 'offer' && <span className="btn-line"><Button small tone="main" onClick={() => { accept(entry.id); const e = crew().log.find((x) => x.id === entry.id)!; setReply({ text: e.state === 'failed' ? e.why! : `${e.text}.`, entry: entry.id }) }}>Yes please</Button><Button small onClick={() => { decline(entry.id); setReply(null) }}>Not now</Button></span>}
        {entry?.state === 'done' && entry.undo && <Button small onClick={() => { undoEntry(entry.id); setReply({ text: 'Put back as it was.' }) }}><Undo2 size={13} /> Undo</Button>}
      </div>}
      <form onSubmit={(e) => { e.preventDefault(); void send() }}><input ref={field} value={q} onChange={(e) => setQ(e.target.value)} aria-label={`Ask or tell ${name} something`} placeholder={`Ask or tell ${name} something`} maxLength={400} />{canListen && voiceAllowed && <IconButton label={hears ? 'Stop listening' : 'Say it. Your browser turns speech into text, some send the sound to their maker for that.'} type="button" aria-pressed={hears} onClick={talk}><Mic size={16} /></IconButton>}<IconButton type="submit" label="Send" disabled={busy || !q.trim()}><Send size={16} /></IconButton></form>
      {model?.on && model.model && <p className="fine">What Pharos cannot answer by itself goes to your model{model.share ? ', with your schedule' : ''}.</p>}
      <div className="mate-do">
        <button type="button" onClick={() => { setLove(love + 1); tell(id, ['That is nice.', 'A bit to the left.', 'Again, please.', 'I like you too.'][love % 4]!) }}><Heart size={14} aria-hidden /> Pet</button>
        {hang && <button type="button" onClick={() => { if (hang()) close(); else setReply({ text: 'There is no clear spot under the bar right now.' }) }}>Hang from the bar</button>}
        {here.length > 1 && GAMES.map(([t, n]) => <button key={t} type="button" onClick={() => { close(); playNow(t, id) }}>{n}</button>)}
      </div>
      {love > 0 && <span key={love} className="mate-hearts" aria-hidden>{[0, 1, 2, 3].map((i) => <i key={i} style={{ '--i': i } as React.CSSProperties}>♥</i>)}</span>}
      {friends.length > 0 && <ul className="mate-bonds" aria-label={`How ${name} gets on`}>{friends.map((f) => <li key={f.x}><img src={`./buddies/${f.x}.webp`} alt="" width={20} height={28} /><span><b>{s.one[f.x]?.nick || BUDDIES.find((b) => b.id === f.x)!.name}</b><small>{BOND[f.kind]}</small></span></li>)}</ul>}
      <footer><button type="button" className="link" onClick={() => { close(); ui({ sheet: 'crew' }) }}>Everybody</button><button type="button" className="link" onClick={() => { close(); ui({ sheet: 'settings', settingsTab: 'crew' }) }}>Clothes, job and habits</button><button type="button" className="link" onClick={() => { close(); toggleMate(id) }}>Send home</button></footer>
    </div>, document.body)
}
