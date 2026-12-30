import { useState } from 'react'
import { allActions } from '../core/actions'
import { endMeeting, kinds, lines, problem, runRoutine, stopRoutine, useProgress, useRoutines, type Routine, type Step } from '../engine/routines'
import { isTrusted, useDeck } from '../store/deck'
import { useLayout } from '../store/layout'
import { uid } from '../store/persist'
import { useSettings } from '../store/settings'
import { confirmBox, ui } from '../store/ui'
import { Icon } from './Icon'
import { Button, Dialog } from './kit'

const step = (kind: Step['kind'], value = ''): Step => ({ kind, value })
const ideas: Omit<Routine, 'id'>[] = [
  { name: 'Start my coding setup', icon: 'laptop', steps: [step('quiet', 'on'), step('focus', '50')] },
  { name: 'Start of the day', icon: 'sun', steps: [step('quiet', 'off'), step('list', 'Check my calendar\nPick three tasks')] },
  { name: 'End of the day', icon: 'moon', steps: [step('list', 'Save my work\nPlan tomorrow'), step('quiet', 'on')] },
  { name: 'Meeting mode', icon: 'users', steps: [step('meeting')] },
]
const put = (r: Routine) => useRoutines.setState((s) => ({ routines: [...s.routines.filter((x) => x.id !== r.id), r] }))

export function Routines() {
  const { routines } = useRoutines(), { run } = useProgress()
  const meeting = useSettings((s) => s.meeting)
  const [draft, edit] = useState<Routine | null>(null)
  const profiles = useLayout((s) => s.profiles), deck = useDeck()
  const choices: Partial<Record<Step['kind'], string[][]>> = {
    profile: profiles.map((p) => [p.id, p.name]),
    page: profiles.flatMap((p) => p.pages.map((x) => [x.id, p.name + ' / ' + x.name])),
    deck: allActions(deck).filter((a) => !a.slide && isTrusted(a)).map((a) => [a.id, a.label]),
    quiet: [['on', 'On'], ['off', 'Off']],
  }
  const describe = ({ kind, value }: Step) => [kinds[kind], choices[kind]?.find(([id]) => id === value)?.[1] ?? (kind === 'focus' ? value + ' min' : kind === 'web' ? value : '')].join(' ')
  const why = draft?.steps.map(problem).find(Boolean)
  const close = () => { if (run) stopRoutine(); ui({ sheet: 'none' }) }
  const done = run && (run.error || run.at === run.routine.steps.length)
  return <Dialog open title="Routines" className="drawer" onClose={close}>
    <div className="routine-list">
      {meeting && <Button onClick={endMeeting}>End meeting</Button>}
      {run ? <>
        <h3>{run.routine.name}</h3>
        <ol aria-live="polite">{run.routine.steps.map((s, i) => <li key={i}>
          {describe(s)} <b>{i < run.at ? 'Done' : i === run.at ? run.error || 'Now' : 'Waiting'}</b>
          {i === run.at && run.resume && <div className="routine-list">{lines(s.value).map((x, j) => <label key={j}><input type="checkbox" /> {x}</label>)}<Button tone="main" onClick={run.resume}>Continue</Button></div>}
        </li>)}</ol>
        <Button onClick={stopRoutine}>{done ? 'Back to routines' : 'Stop'}</Button>
      </> : draft ? <>
        <input aria-label="Routine name" placeholder="Name" maxLength={60} value={draft.name} onChange={(e) => edit({ ...draft, name: e.target.value })} />
        <div className="btn-line"><Icon name={draft.icon} /><select aria-label="Icon" value={draft.icon} onChange={(e) => edit({ ...draft, icon: e.target.value })}>{['star', 'laptop', 'sun', 'moon', 'users', 'heart', 'timer'].map((x) => <option key={x}>{x}</option>)}</select></div>
        <label>Daily reminder <input type="time" value={draft.promptAt ?? ''} onChange={(e) => edit({ ...draft, promptAt: e.target.value || undefined })} /></label>
        <p className="fine">While Pharos is open, show a reminder at this time. You decide when to start.</p>
        {draft.steps.map(({ kind, value }, i) => {
          const change = (s: Step) => edit({ ...draft, steps: draft.steps.map((x, j) => j === i ? s : x) })
          const field = { value, 'aria-label': kinds[kind], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => change(step(kind, e.target.value)) }
          return <div className="routine-list" key={i}>
            <div className="btn-line">{i + 1}<select aria-label={'Step ' + (i + 1)} value={kind} onChange={(e) => {
              const k = e.target.value as Step['kind']
              change(step(k, k === 'focus' ? '25' : choices[k]?.[0]?.[0]))
            }}>{Object.entries(kinds).map(([k, name]) => <option key={k} value={k}>{name}</option>)}</select>
            <Button small onClick={() => edit({ ...draft, steps: draft.steps.filter((_, j) => i !== j) })}>Remove</Button></div>
            {choices[kind] ? <select {...field}><option value="" disabled>Choose one</option>{choices[kind].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
              : kind === 'list' ? <textarea {...field} placeholder="One item per line" maxLength={400} />
              : kind === 'focus' ? <label>Minutes <input {...field} type="number" min={1} max={1440} /></label>
              : kind === 'web' && <input {...field} type="url" placeholder="https://" />}
          </div>
        })}
        {why && <p role="status">{why}</p>}
        <div className="btn-line"><Button disabled={draft.steps.length >= 8} onClick={() => edit({ ...draft, steps: [...draft.steps, step('focus', '25')] })}>Add step</Button>
          <Button tone="main" disabled={!draft.name.trim() || !draft.steps.length || !!why} onClick={() => { put({ ...draft, name: draft.name.trim() }); edit(null) }}>Save</Button>
          <Button onClick={() => edit(null)}>Cancel</Button>
          {routines.some((r) => r.id === draft.id) && <Button tone="danger" onClick={async () => {
            if (!await confirmBox({ title: 'Delete this routine?', body: draft.name, yes: 'Delete', danger: true })) return
            useRoutines.setState((s) => ({ routines: s.routines.filter((r) => r.id !== draft.id) })); edit(null) }}>Delete</Button>}
        </div>
      </> : <>
        <Button tone="main" onClick={() => edit({ id: uid(), name: '', icon: 'star', steps: [] })}>New routine</Button>
        {routines.map((r) => <div key={r.id}><div className="btn-line"><Icon name={r.icon} /><b>{r.name}</b><Button small onClick={() => void runRoutine(r.id)}>Start</Button><Button small onClick={() => edit(r)}>Edit</Button></div><small>{r.steps.map(describe).join(', ')}</small></div>)}
        <h3>Suggestions</h3>
        {ideas.map((r) => <div key={r.name}><Button className="idea" disabled={routines.some((x) => x.name === r.name)} onClick={() => put({ ...r, id: uid() })}><Icon name={r.icon} />{routines.some((x) => x.name === r.name) ? 'Added ' : 'Add '}{r.name}</Button><p className="fine">{r.steps.map(describe).join(', ')}</p></div>)}
      </>}
    </div>
  </Dialog>
}
