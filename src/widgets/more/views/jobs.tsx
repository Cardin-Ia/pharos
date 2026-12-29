import { ArrowUpRight, GripVertical, Plus } from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { hostOf, toUrl } from '../../../core/embed'
import { dayKey } from '../../../core/numbers'
import { jobName, moveTo, STAGE, STAGES, type Job, type Stage } from '../../../core/things'
import { daysTo, dueText } from '../../../core/when'
import { platform } from '../../../platform'
import { change, keep, moveJob, takeOut, uid, unmoveJob, useThings } from '../../../store/things'
import { cheer, toast } from '../../../store/ui'
import { Button, cx, Empty, IconButton, Radios, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../jobs'
import { AddLine, DayInput, Edit, F, useBox, useCarry } from './bits'

const noon = (day: string) => new Date(`${day}T12:00`).getTime()
const dayText = (day: string, now: number) => dueText(noon(day), now, { allDay: true })
/** The same in the middle of a line: "Follow up today". */
const onText = (day: string, now: number) => dayText(day, now).replace(/^(Today|Tomorrow|Yesterday)/, (x) => x.toLowerCase())
const blank = (stage: Stage = 'saved'): Job => ({ id: uid(), company: '', role: '', stage, dates: { [stage]: dayKey(Date.now()) }, createdAt: Date.now() })
const waiting = (j: Job) => !!j.follow && j.stage !== 'no' && j.stage !== 'offer'

export default function Jobs() {
  const o = useMine(options)
  const jobs = useThings((s) => s.jobs)
  const now = useNow(60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const [form, setForm] = useState<Job | null>(null)
  const [stage, setStage] = useState<Stage | null>(null)
  const [told, setTold] = useState('')
  const say = (j: Job, to: Stage) => { setTold(`${j.company}: ${STAGE[to].name}`); if (to === 'offer') cheer() }
  const go = (id: string, to: Stage) => { const j = jobs.find((x) => x.id === id); if (j && j.stage !== to) { moveJob(id, to); say(j, to); if (to === 'no') toast(`${j.company} moved to No.`, 'info', { label: 'Undo', run: () => unmoveJob(j, to) }) } }
  const carry = useCarry('data-stage', (id, to) => go(id, to as Stage))
  const stages = STAGES.filter((s) => s !== 'no' || o.no)
  const today = dayKey(now)
  /** Who is waiting to hear from you comes first, then the newest. */
  const of = (s: Stage) => jobs.filter((j) => j.stage === s).sort((a, b) => Number(waiting(b) && b.follow! <= today) - Number(waiting(a) && a.follow! <= today) || (b.dates[s] ?? '').localeCompare(a.dates[s] ?? '') || b.createdAt - a.createdAt)
  const add = (text: string) => {
    const url = toUrl(text)
    if (url && !/\s|,/.test(text)) { const name = hostOf(url).split('.').at(-2) ?? ''; setForm({ ...blank(stage ?? 'saved'), company: name[0]?.toUpperCase() + name.slice(1), url }); return }
    const [company, ...role] = text.split(',')
    if (!company!.trim()) return false
    keep('jobs', { ...blank(), company: company!.trim().slice(0, 120), role: role.join(',').trim().slice(0, 160) }, true)
    setStage('saved')
  }
  const sheet = form && <Form key={form.id} first={form} old={jobs.some((j) => j.id === form.id)} close={() => setForm(null)} />
  if (!jobs.length) return <div className="jobs" ref={ref}><Empty title="Where are you applying?" action={<Button small onClick={() => setForm(blank())}><Plus size={14} /> Add an application</Button>}>Keep each one here and move it along, from saved to offer.</Empty>{sheet}</div>
  const board = o.view === 'board' || (o.view === 'auto' && box.w >= 620 && box.h >= 200)
  const tiny = box.w < 250 || box.h < 170
  const card = (j: Job) => <Card key={j.id} j={j} now={now} held={carry.held?.id === j.id} grab={(mouse) => carry.start(j.id, j.company, mouse)} open={() => setForm(j)} stages={stages} go={(to) => { go(j.id, to); if (!board) setStage(to) }} />
  const next = jobs.filter(waiting).sort((a, b) => a.follow!.localeCompare(b.follow!))[0]
  if (tiny && o.view === 'auto') return (
    <div className="jobs tiny" ref={ref}>
      <div className="job-sum">{(['applied', 'interview', 'offer'] as const).map((s) => <span key={s}><b>{of(s).length}</b><small>{STAGE[s].name}</small></span>)}<IconButton label="Add an application" onClick={() => setForm(blank())}><Plus size={15} /></IconButton></div>
      {next && <button type="button" className="job-next" onClick={() => setForm(next)}><b>{next.company}</b><small className={cx(next.follow! < today && 'late')}>Follow up {onText(next.follow!, now)}</small></button>}
      {sheet}
    </div>
  )
  const shown = stage && stages.includes(stage) ? stage : (stages.find((s) => s === 'applied' && of(s).length) ?? stages.find((s) => of(s).length) ?? 'saved')
  return (
    <div className="jobs" ref={ref}>
      <span className="sr" aria-live="polite">{told}</span>
      {board ? (
        <div className="job-board">{stages.map((s) => { const list = of(s); return (
          <section key={s} data-stage={s} className={cx(carry.held && 'open', carry.held?.over === s && 'over')} aria-label={`${STAGE[s].name}, ${list.length}`}>
            <header><h3>{STAGE[s].name}</h3><b>{list.length}</b><IconButton label={`Add to ${STAGE[s].name}`} onClick={() => setForm(blank(s))}><Plus size={14} /></IconButton></header>
            <ul>{list.map(card)}</ul>
          </section>
        ) })}</div>
      ) : (
        <>
          <Radios className="job-tabs" label="Stage" manual>{stages.map((s) => <button key={s} type="button" role="radio" aria-checked={s === shown} data-stage={s} className={cx(carry.held?.over === s && 'over')} onClick={() => setStage(s)}><b>{of(s).length}</b><small>{STAGE[s].name}</small></button>)}</Radios>
          <ul className="job-list">{of(shown).map(card)}{!of(shown).length && <li className="quiet none">Nothing here yet.</li>}</ul>
          <AddLine hint="Company, role, or a link" label="Add an application" add={add} />
        </>
      )}
      {sheet}
    </div>
  )
}

function Card({ j, now, held, grab, open, stages, go }: { j: Job; now: number; held: boolean; grab: (mouse?: boolean) => (e: React.PointerEvent<HTMLElement>) => void; open: () => void; stages: Stage[]; go: (to: Stage) => void }) {
  const li = useRef<HTMLLIElement>(null)
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[e.key]
    if (!by) return
    e.preventDefault()
    const to = stages[stages.indexOf(j.stage) + by]
    if (!to) return
    go(to)
    // The card is drawn anew in its next column. The handle there takes the keys over.
    const box = li.current?.closest('.jobs')
    requestAnimationFrame(() => requestAnimationFrame(() => box?.querySelector<HTMLElement>(`[data-grip="${j.id}"]`)?.focus()))
  }
  const date = j.stage === 'saved' && j.due ? { text: `Apply by ${onText(j.due, now)}`, late: daysTo(noon(j.due), now) < 0 } : j.dates[j.stage] ? { text: j.stage === 'interview' && daysTo(noon(j.dates[j.stage]!), now) >= 0 ? `Interview ${onText(j.dates[j.stage]!, now)}` : dayText(j.dates[j.stage]!, now), late: false } : null
  return (
    <li ref={li} className={cx('job', held && 'held')} onPointerDown={grab(true)}>
      <button type="button" className="job-open" onClick={open}>
        <b>{j.company}</b>{j.role && <span>{j.role}</span>}
        {date && <small className={cx(date.late && 'late')}>{date.text}</small>}
        {waiting(j) && <small className={cx('follow', daysTo(noon(j.follow!), now) <= 0 && 'late')}>Follow up {onText(j.follow!, now)}</small>}
      </button>
      <span className="job-side">
        <button type="button" className="icon-btn grip" data-grip={j.id} aria-label={`Move ${j.company}, now ${STAGE[j.stage].name}. Drag it, or use the arrow keys.`} title="Drag to another stage" onPointerDown={(e) => { e.stopPropagation(); grab()(e) }} onKeyDown={key}><GripVertical size={14} aria-hidden /></button>
        {j.url && <IconButton label={`Open the page of ${j.company}`} onPointerDown={(e) => e.stopPropagation()} onClick={() => platform.openUrl(j.url!)}><ArrowUpRight size={14} /></IconButton>}
      </span>
    </li>
  )
}

function Form({ first, close, old }: { first: Job; close: () => void; old: boolean }) {
  const [j, set] = useState(first)
  const [link, setLink] = useState(first.url ?? '')
  const patch = (p: Partial<Job>) => set((x) => ({ ...x, ...p }))
  const url = link.trim() ? toUrl(link) : undefined
  const bad = !!link.trim() && !url
  const save = () => { change('jobs', first, { ...j, company: j.company.trim(), role: j.role.trim(), url, notes: j.notes?.trim() || undefined }, old, jobName(first)); if (j.stage === 'offer' && first.stage !== 'offer') cheer() }
  return (
    <Edit title={old ? jobName(first) : 'Add an application'} onClose={close} can={!!j.company.trim() && !bad} onSave={save} onDelete={old ? () => takeOut('jobs', j.id, jobName(first)) : undefined}>
      <F name="Company"><input data-first value={j.company} maxLength={120} onChange={(e) => patch({ company: e.target.value })} /></F>
      <F name="Role"><input value={j.role} maxLength={160} placeholder="Software intern" onChange={(e) => patch({ role: e.target.value })} /></F>
      <F name="Stage"><select value={j.stage} onChange={(e) => set(moveTo(j, e.target.value as Stage, Date.now()))}>{STAGES.map((s) => <option key={s} value={s}>{STAGE[s].name}</option>)}</select></F>
      {j.stage === 'saved' ? <F name="Apply by"><DayInput value={j.due} set={(due) => patch({ due })} /></F> : <F name="Follow up on"><DayInput value={j.follow} set={(follow) => patch({ follow })} /></F>}
      {STAGES.filter((s) => s in j.dates && (s !== 'saved' || j.stage === 'saved')).map((s) => <F key={s} name={STAGE[s].date}><DayInput value={j.dates[s]} set={(d) => patch({ dates: { ...j.dates, [s]: d } })} /></F>)}
      <F name="Link" wide><input inputMode="url" value={link} placeholder="https://" onChange={(e) => setLink(e.target.value)} /></F>
      {bad && <p className="error all">That is not a web address.</p>}
      <F name="Notes" wide><textarea rows={4} maxLength={20_000} value={j.notes ?? ''} placeholder="People, questions, what to say next" onChange={(e) => patch({ notes: e.target.value })} /></F>
    </Edit>
  )
}
