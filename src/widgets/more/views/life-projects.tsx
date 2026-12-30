import { ArrowLeft, Check, Lock, Pencil, Play, Plus, Square, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { mayNeed, partDone, waitsFor, type Project, type PStep, type Track } from '../../../core/life'
import { dayKey, hoursText, plusDays, weekStartOf } from '../../../core/numbers'
import { dueText } from '../../../core/when'
import { useData } from '../../../store/data'
import { alter, fresh, put, take, useLife } from '../../../store/life'
import { useSettings } from '../../../store/settings'
import { cheer, toast } from '../../../store/ui'
import { Button, cx, Digits, Empty, IconButton, localInput, Menu, timeOf, useNow } from '../../../ui/kit'
import { AddLine, DayInput, Edit, F, Tints } from './bits'
import { Ring } from './life-bits'

const blank = (): Project => fresh({ title: '', tint: useLife.getState().projects.length % 6, steps: [], createdAt: Date.now() })
export function Projects() {
  const projects = useLife((s) => s.projects)
  const now = useNow(60e3)
  const [open, setOpen] = useState<string | null>(null)
  const [form, setForm] = useState<Project | null>(null)
  const p = projects.find((x) => x.id === open)
  const sheet = form && <Form first={form} old={projects.some((x) => x.id === form.id)} close={() => setForm(null)} done={(id) => setOpen(id)} />
  if (!projects.length) return <div className="life"><Empty title="What are you building?" action={<Button small onClick={() => setForm(blank())}><Plus size={14} /> Start a project</Button>}>Break it into steps, say what waits for what, and watch it fill up.</Empty>{sheet}</div>
  if (p) return <><One p={p} now={now} back={() => setOpen(null)} edit={() => setForm(p)} />{sheet}</>
  return (
    <div className="life proj">
      <ul className="proj-list">{[...projects].sort((a, b) => Number(partDone(a) === 1) - Number(partDone(b) === 1) || (a.due ?? '9').localeCompare(b.due ?? '9')).map((x) => { const part = partDone(x); const next = x.steps.find((s) => !s.done && !waitsFor(x, s).length); return (
        <li key={x.id} data-tint={x.tint}><button type="button" onClick={() => setOpen(x.id)}>
          <Ring part={part} tone="var(--tint)">{part === 1 ? <Check size={15} strokeWidth={3} /> : `${Math.round(part * 100)}`}</Ring>
          <span><b>{x.title}</b><small>{next ? `Next: ${next.title}` : part === 1 ? 'All done' : 'No steps yet'}</small></span>
          {x.due && part < 1 && <time className={cx(x.due < dayKey(now) && 'late')}>{dueText(new Date(`${x.due}T12:00`).getTime(), now, { allDay: true })}</time>}
        </button></li>) })}</ul>
      <Button small className="l-add" onClick={() => setForm(blank())}><Plus size={14} /> New project</Button>
      {sheet}
    </div>
  )
}
function One({ p, now, back, edit }: { p: Project; now: number; back: () => void; edit: () => void }) {
  const steps = (fn: (s: PStep[]) => PStep[]) => alter('projects', p.id, { steps: fn(useLife.getState().projects.find((x) => x.id === p.id)?.steps ?? p.steps) })
  const change = (id: string, x: Partial<PStep>) => steps((l) => l.map((s) => (s.id === id ? { ...s, ...x } : s)))
  const done = (s: PStep) => { change(s.id, { done: !s.done }); if (!s.done) cheer() }
  const need = (s: PStep, on: string) => change(s.id, { needs: s.needs?.includes(on) ? s.needs.filter((n) => n !== on) : [...(s.needs ?? []), on] })
  const part = partDone(p)
  const toTasks = (s: PStep) => { useData.getState().addTask(`${s.title} (${p.title})`); toast('It is on your task list as well.', 'good') }
  return (
    <div className="life proj one" data-tint={p.tint}>
      <header className="l-head"><IconButton label="All projects" onClick={back}><ArrowLeft size={16} /></IconButton><div className="grow"><h3>{p.title}</h3><small className="quiet">{p.steps.filter((s) => s.done).length} of {p.steps.length} steps{p.due && `. ${dueText(new Date(`${p.due}T12:00`).getTime(), now, { allDay: true })}`}</small></div><IconButton label="Change the project" onClick={edit}><Pencil size={15} /></IconButton></header>
      <span className="proj-bar" role="progressbar" aria-label="Progress" aria-valuenow={Math.round(part * 100)}>{p.steps.map((s) => <i key={s.id} className={cx(s.done && 'on')} />)}</span>
      {p.note && <p className="quiet proj-note">{p.note}</p>}
      <ol className="proj-steps">{p.steps.map((s) => { const wait = waitsFor(p, s); return (
        <li key={s.id} className={cx(s.done && 'done', wait.length > 0 && 'wait')}>
          <button type="button" className="l-tick" role="checkbox" aria-checked={s.done} aria-label={wait.length ? `${s.title}, waits for ${wait.map((w) => w.title).join(' and ')}` : s.title} disabled={wait.length > 0} onClick={() => done(s)}>{s.done ? <Check size={11} strokeWidth={3.5} /> : wait.length > 0 && <Lock size={10} />}</button>
          <span className="grow"><b>{s.title}</b>{wait.length > 0 && <small>Waits for {wait.map((w) => w.title).join(' and ')}</small>}</span>
          <Menu label={`More for ${s.title}`} trigger={<Pencil size={13} />} items={[{ label: 'Copy to my tasks', run: () => toTasks(s) }, ...(p.steps.length > 1 ? ['line' as const] : []), ...p.steps.filter((x) => mayNeed(p.steps, s.id, x.id)).slice(0, 12).map((x) => ({ key: x.id, label: `Waits for ${x.title}`, checked: !!s.needs?.includes(x.id), run: () => need(s, x.id) })), 'line' as const, { label: 'Delete the step', danger: true, run: () => { const was = p.steps; steps((l) => l.filter((x) => x.id !== s.id).map((x) => (x.needs ? { ...x, needs: x.needs.filter((n) => n !== s.id) } : x))); toast(`${s.title} is gone.`, 'info', { label: 'Undo', run: () => alter('projects', p.id, { steps: was }) }) } }]} />
        </li>) })}{!p.steps.length && <li className="quiet none">What is the first thing to do?</li>}</ol>
      <AddLine hint="Next step" label="Add a step" add={(title) => steps((l) => [...l, fresh({ title: title.slice(0, 300), done: false })])} />
    </div>
  )
}
function Form({ first, old, close, done }: { first: Project; old: boolean; close: () => void; done: (id: string) => void }) {
  const [p, set] = useState(first)
  return (
    <Edit title={old ? 'Project' : 'New project'} onClose={close} can={!!p.title.trim()} onSave={() => { const { title, due, tint, note } = p; if (old) alter('projects', p.id, { title: title.trim(), due, tint, note }); else { put('projects', { ...p, title: title.trim() }); done(p.id) } }} onDelete={old ? () => take('projects', p.id) : undefined}>
      <F name="Name"><input data-first value={p.title} maxLength={120} placeholder="Move to the new flat" onChange={(e) => set({ ...p, title: e.target.value })} /></F>
      <F name="Done by"><DayInput value={p.due} set={(due) => set({ ...p, due })} /></F>
      <div className="f all"><span>Color</span><Tints value={p.tint} set={(tint) => set({ ...p, tint })} /></div>
      <F name="What it is about" wide><textarea rows={3} maxLength={5000} value={p.note ?? ''} onChange={(e) => set({ ...p, note: e.target.value || undefined })} /></F>
    </Edit>
  )
}

export function Tracker() {
  const tracks = useLife((s) => s.tracks)
  const tasks = useData((s) => s.tasks)
  const h24 = useSettings((s) => s.clock24)
  const on = tracks.find((t) => !t.to)
  const now = useNow(on ? 1000 : 30e3)
  const [title, setTitle] = useState('')
  const [form, setForm] = useState<Track | null>(null)
  const stop = () => { if (on) alter('tracks', on.id, { to: Date.now() }) }
  const start = (name: string) => { stop(); const n = name.trim(); put('tracks', fresh({ title: n, from: Date.now(), tint: tracks.find((t) => t.title === n)?.tint ?? new Set(tracks.map((t) => t.title)).size % 6 })); setTitle('') }
  const byHand = () => setForm(fresh({ title: '', from: Date.now() - 3600e3, to: Date.now(), tint: 0 }))
  const today = plusDays(now, 0)
  const week = weekStartOf(now)
  const long = (t: Track, from: number) => Math.max(0, (t.to ?? now) - Math.max(t.from, from)) / 60e3
  const mine = tracks.filter((t) => (t.to ?? now) > today)
  const sums = new Map<string, { n: number; tint: number }>()
  for (const t of tracks) { const n = long(t, week); if (n > 0) { const k = t.title || 'Without a name'; sums.set(k, { n: (sums.get(k)?.n ?? 0) + n, tint: t.tint }) } }
  const all = [...sums].sort((a, b) => b[1].n - a[1].n)
  const total = all.reduce((a, [, x]) => a + x.n, 0)
  const s = on ? Math.floor((now - on.from) / 1000) : 0
  const two = (n: number) => String(n).padStart(2, '0')
  return (
    <div className="life track">
      <form className={cx('track-now', on && 'on')} data-tint={on?.tint} onSubmit={(e) => { e.preventDefault(); if (on) stop(); else start(title) }}>
        <div className="grow">{on ? <><b className="track-clock"><Digits>{`${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`}</Digits></b><small>{on.title || 'Without a name'}</small></> : <input aria-label="What are you working on?" placeholder="What are you working on?" list="track-names" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />}</div>
        <datalist id="track-names">{[...new Set([...tracks.map((t) => t.title), ...tasks.filter((t) => !t.done).map((t) => t.title)])].filter(Boolean).slice(0, 30).map((x) => <option key={x} value={x} />)}</datalist>
        <button type="submit" className="track-go" aria-label={on ? 'Stop the clock' : 'Start the clock'}>{on ? <Square size={17} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
      </form>
      {total > 0 && <section><header className="l-sub"><h3>This week</h3><b>{hoursText(Math.round(total))}</b></header>
        <div className="l-split" aria-hidden>{all.map(([k, x]) => <i key={k} data-tint={x.tint} style={{ flexGrow: x.n }} />)}</div>
        <ul className="l-legend">{all.slice(0, 6).map(([k, x]) => <li key={k} data-tint={x.tint}><i aria-hidden /><button type="button" title="Start this again" onClick={() => start(k === 'Without a name' ? '' : k)}>{k}</button><b>{hoursText(Math.round(x.n))}</b></li>)}</ul></section>}
      {!tracks.length ? <Empty title="Where does your time go?" action={<Button small onClick={byHand}><Plus size={14} /> Add time by hand</Button>}>Type what you are working on above and press play. Press stop when you are done, and this adds up your day and your week.</Empty> : <section className="grow"><header className="l-sub"><h3>Today</h3><IconButton label="Add time by hand" onClick={byHand}><Plus size={15} /></IconButton></header>
        <ul className="l-list">{mine.map((t) => <li key={t.id} data-tint={t.tint}><button type="button" className="grow" onClick={() => setForm(t)}><b>{t.title || 'Without a name'}</b><small>{timeOf(t.from, h24)} to {t.to ? timeOf(t.to, h24) : 'now'}</small></button><em>{hoursText(Math.floor(long(t, 0)))}</em><IconButton label={`Delete ${t.title || 'this time'}`} onClick={() => take('tracks', t.id)}><Trash2 size={13} /></IconButton></li>)}
          {!mine.length && <li className="quiet none">Nothing on the clock yet today.</li>}</ul></section>}
      {form && <TrackForm first={form} old={tracks.some((t) => t.id === form.id)} close={() => setForm(null)} />}
    </div>
  )
}
function TrackForm({ first, old, close }: { first: Track; old: boolean; close: () => void }) {
  const [t, set] = useState(first)
  const at = (v: string) => { const n = new Date(v).getTime(); return Number.isNaN(n) ? undefined : n }
  const bad = !!t.to && t.to <= t.from
  return (
    <Edit title="Time" onClose={close} can={!bad} onSave={() => put('tracks', { ...t, title: t.title.trim() })} onDelete={old ? () => take('tracks', t.id) : undefined}>
      <F name="On what" wide><input data-first value={t.title} maxLength={200} onChange={(e) => set({ ...t, title: e.target.value })} /></F>
      <F name="From"><input type="datetime-local" value={localInput(t.from)} onChange={(e) => { const from = at(e.target.value); if (from) set({ ...t, from }) }} /></F>
      {t.to && <F name="Until"><input type="datetime-local" value={localInput(t.to)} onChange={(e) => { const to = at(e.target.value); if (to) set({ ...t, to }) }} /></F>}
      <div className="f all"><span>Color</span><Tints value={t.tint} set={(tint) => set({ ...t, tint })} /></div>
      {bad && <p className="error all">It has to end after it starts.</p>}
    </Edit>
  )
}
