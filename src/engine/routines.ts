import { create } from 'zustand'
import { findAction } from '../core/actions'
import { safeUrl } from '../core/notify'
import { platform } from '../platform'
import { useData } from '../store/data'
import { isTrusted, useDeck } from '../store/deck'
import { useLayout } from '../store/layout'
import { saved } from '../store/persist'
import { useSettings } from '../store/settings'
import { toast, ui } from '../store/ui'
import { endQuiet, runAction, toggleDnd } from './run'

export const kinds = { profile: 'Switch layout', page: 'Switch page', focus: 'Start focus', quiet: 'Quiet', deck: 'Press a button', web: 'Open a website', list: 'Checklist', meeting: 'Quiet on and focus scene off' }
export type Step = { kind: keyof typeof kinds; value: string }
export interface Routine { id: string; name: string; icon: string; steps: Step[]; promptAt?: string }
export const useRoutines = saved<{ routines: Routine[] }>('routines', () => ({ routines: [] }))

const prompted = new Map<string, string>()
// A clock may suggest opening a routine. Only a press can run it.
export function remindRoutines(now: number) {
  const d = new Date(now), time = d.toTimeString().slice(0, 5)
  if (useSettings.getState().dnd || useProgress.getState().run) return
  const due = useRoutines.getState().routines.filter((r) => r.promptAt === time && prompted.get(r.id) !== d.toDateString())
  if (!due.length) return
  for (const r of due) prompted.set(r.id, d.toDateString())
  toast('Ready for ' + due.map((r) => r.name).join(', ') + '?', 'info', { label: 'Review', run: () => ui({ sheet: 'routines' }) })
}

const wordsOf = (s: string) => s.trim().toLowerCase().replace(/[.!?]+$/, '').replace(/\s+/g, ' ')
export function findRoutine(words: string) {
  const q = wordsOf(words), { routines } = useRoutines.getState()
  return routines.find((r) => wordsOf(r.name) === q) ?? routines.find((r) => wordsOf(r.name) === q.replace(/^(start|run) /, ''))
}

export function endMeeting() {
  useSettings.setState(({ meeting, world, dnd, dndUntil }) => meeting ? {
    meeting: undefined, world: { ...world, focus: meeting.focus },
    ...(dnd && !dndUntil && { dnd: meeting.dnd, dndUntil: meeting.dndUntil }),
  } : {})
}

interface Progress { routine: Routine; at: number; error?: string; resume?: () => void }
export const useProgress = create<{ run: Progress | null }>(() => ({ run: null }))
export function stopRoutine() {
  const { run } = useProgress.getState()
  useProgress.setState({ run: null })
  run?.resume?.()
}

export const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
export function problem({ kind, value }: Step) {
  const { profiles } = useLayout.getState()
  switch (kind) {
    case 'profile': return profiles.some((p) => p.id === value) ? '' : 'Choose a layout.'
    case 'page': return profiles.some((p) => p.pages.some((x) => x.id === value)) ? '' : 'Choose a page.'
    case 'focus': return Number.isInteger(+value) && +value > 0 && +value <= 1440 ? '' : 'Enter 1 to 1440 minutes.'
    case 'quiet': return value === 'on' || value === 'off' ? '' : 'Choose on or off.'
    case 'deck': {
      const a = findAction(useDeck.getState(), value)
      return a && !a.slide && isTrusted(a) ? '' : 'Choose an approved deck button.'
    }
    case 'web': return safeUrl(value) ? '' : 'Enter a web address starting with https:// or http://.'
    case 'list': return lines(value).length && lines(value).length <= 8 ? '' : 'Enter one to eight lines.'
    case 'meeting': return ''
    default: return 'Unknown step.'
  }
}

export async function runRoutine(id: string) {
  const routine = useRoutines.getState().routines.find((r) => r.id === id)
  if (!routine?.steps.length || routine.steps.length > 8) { toast('That routine is missing or incomplete.', 'bad'); return false }
  ui({ sheet: 'routines' })
  const previous = useProgress.getState().run
  if (previous && !previous.error && previous.at < previous.routine.steps.length) { toast('Stop the current routine first.'); return false }
  let run: Progress = { routine, at: 0 }
  const current = () => useProgress.getState().run === run
  const show = (patch: Partial<Progress>) => { run = { ...run, ...patch }; useProgress.setState({ run }) }
  show({})
  for (const [at, step] of routine.steps.entries()) {
    if (!current()) return false
    show({ at, resume: undefined })
    try {
      const why = problem(step)
      if (why) throw new Error(why)
      const { value } = step, layout = useLayout.getState()
      switch (step.kind) {
        case 'profile': layout.setProfile(value); break
        case 'page':
          layout.setProfile(layout.profiles.find((p) => p.pages.some((x) => x.id === value))!.id)
          layout.setPage(value)
          break
        case 'focus': useData.getState().startTimer(+value, 'work'); break
        case 'quiet': if (value === 'on') toggleDnd('on'); else endQuiet(); break
        case 'deck': if (!await runAction(value)) throw new Error('The button failed or was cancelled.'); break
        case 'web': platform.openUrl(safeUrl(value)!); break
        case 'list': await new Promise<void>((resume) => show({ resume })); break
        case 'meeting':
          useSettings.setState(({ meeting, dnd, dndUntil, world }) => meeting ? {} : {
            meeting: { dnd, dndUntil, focus: world.focus }, dnd: true, dndUntil: undefined, world: { ...world, focus: false },
          })
          break
      }
      if (at + 1 < routine.steps.length && current()) await new Promise((done) => setTimeout(done, 400))
    } catch (e) {
      if (current()) show({ error: e instanceof Error ? e.message : 'This step failed.' })
      return false
    }
  }
  if (!current()) return false
  show({ at: routine.steps.length, resume: undefined })
  return true
}
