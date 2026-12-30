import { useEffect } from 'react'
import { endMeeting, findRoutine, runRoutine } from '../engine/routines'
import { setMode } from '../engine/run'
import { useLayout } from '../store/layout'
import { settings, useSettings } from '../store/settings'
import { openSettings, ui, useUi } from '../store/ui'
import { Button } from './kit'

const steps: [string, string, () => void][] = [
  ['Want me to show you around in six short steps?', 'Start tutorial', () => {}],
  ['Drag a widget by its handle. Press Done when you like its spot.', 'Move a widget', () => {
    if (settings().mode !== 'dashboard') setMode('dashboard')
    ui({ editing: true })
  }],
  ['Find a command or try a sum like 7 + 5. Close the bar to come back.', 'Open command bar', () => ui({ palette: true })],
  ['Press me to say hello, or press one of my friends to ask a question.', 'Say hello', () => document.querySelector<HTMLButtonElement>('.buddy-touch, .mate button')?.click() ?? undefined],
  ['Pick a look for your page. You can change it again anytime.', 'See looks', () => ui({ sheet: 'themes' })],
  ['See what I can show you from your calendar, music and more.', 'See connections', () => openSettings('connections')],
  ['Take your deck with you. I’ll show you where to connect a phone.', 'See phone settings', () => openSettings('phone')],
]

export function Guides() {
  const { tour, sheet, palette, editing } = useUi()
  const { buddy, meeting } = useSettings()
  const trial = useLayout((s) => s.trial)
  useEffect(() => {
    // A saved routine takes precedence over sending a question to a model.
    const submit = (e: SubmitEvent) => {
      const form = e.target
      if (!(form instanceof HTMLFormElement) || !form.closest('.mate-card')) return
      const routine = findRoutine(form.querySelector('input')?.value ?? '')
      if (!routine) return
      e.preventDefault()
      e.stopPropagation()
      void runRoutine(routine.id)
    }
    document.addEventListener('submit', submit, true)
    return () => document.removeEventListener('submit', submit, true)
  }, [])
  const next = () => ui({ tour: tour + 1 < steps.length ? tour + 1 : -1 })
  const part = steps[tour]
  const finish = (keep: boolean) => { useLayout.getState().finishTrial(keep); ui({ editing: false }) }
  return <>
    {trial && <div className="guide">Trying changes to {trial.original.name}<Button small onClick={() => finish(true)}>Keep changes</Button><Button small onClick={() => finish(false)}>Discard changes</Button></div>}
    {meeting && <div className="guide"><Button small onClick={endMeeting}>End meeting</Button></div>}
    {part && sheet === 'none' && !palette && !editing && <aside className="guide">
      <img src={'./buddies/' + buddy.id + '.webp'} width={42} height={60} alt="" />
      <div><p>{tour > 0 && <b>{tour} / 6 </b>}{part[0]}</p>
        <div className="btn-line"><Button small tone="main" onClick={() => { next(); part[2]() }}>{part[1]}</Button>
          {tour > 0 && <Button small onClick={next}>Skip</Button>}
          <Button small onClick={() => ui({ tour: -1 })}>{tour ? 'End tutorial' : 'No thanks'}</Button>
        </div>
      </div>
    </aside>}
  </>
}
