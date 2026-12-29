import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { caps, platform } from '../platform'
import { setDemo } from '../platform/storage'
import { useBulk } from '../store/data'
import { useDeck } from '../store/deck'
import { defaultProfiles, useLayout, type WidgetType } from '../store/layout'
import { useLive } from '../store/live'
import { settled } from '../store/persist'
import { useSettings } from '../store/settings'
import { toast, useUi } from '../store/ui'
import { change } from '../store/undo'
import { WIDGETS } from '../widgets'
import { DepthRow } from './Depth'
import { Button, Dialog, Radios, Row } from './kit'
import { CalendarLink, GitHubName, PlacePicker } from './Settings'
import { BuddyPick, Pick } from './Themes'

const STEPS = ['Welcome aboard', 'What should it watch?', 'Pick a buddy', 'Pick a look', 'Pick a layout'] as const
const FOR: Record<string, string> = { work: 'Tasks, calendar, tokens and GitHub', school: 'Classes, deadlines and focus time', chill: 'Music, weather and notes' }

/** The first page of a layout, drawn small. */
function Plan({ id }: { id: string }) {
  const cells = defaultProfiles().find((p) => p.id === id)?.pages[0]?.layouts.lg ?? []
  const rows = Math.max(1, ...cells.map((c) => c.y + c.h))
  return <svg viewBox={`0 0 120 ${rows * 7}`} aria-hidden>{cells.map((c) => <rect key={c.i} x={c.x * 10 + 1} y={c.y * 7 + 1} width={c.w * 10 - 2} height={c.h * 7 - 2} rx="3" />)}</svg>
}

/** Kinds of widgets that have nothing to show on this device yet, because their source is not connected. */
async function waiting() {
  const { place, githubUser } = useSettings.getState()
  const has = await platform.secrets.present()
  const all: [WidgetType, boolean][] = [
    ['weather', !!place], ['calendar', has.ical || !!useBulk.getState().icsFile], ['github', has.github || !!githubUser], ['inbox', has.gmail],
    ['tokens', caps.logs || !!useLive.getState().tokens.data], ['stats', caps.stats], ['media', caps.nowPlaying],
  ]
  return all.filter(([, on]) => !on).map(([t]) => t)
}

/** A short setup for the first start. Every step can be passed over, and each choice counts the moment it is made. */
export default function Welcome() {
  const { name, set, place } = useSettings()
  const { profiles, active, setProfile } = useLayout()
  const boards = useDeck((s) => s.boards)
  const [step, setStep] = useState(0)
  const [starters, setStarters] = useState(false)
  const [idle, setIdle] = useState<WidgetType[]>([])
  const [trim, setTrim] = useState(() => !useUi.getState().again)
  const top = useRef<HTMLParagraphElement>(null)
  const has = Object.values(boards).some((b) => b.slots.length)
  useEffect(() => { if (step) top.current?.focus() }, [step])
  const done = () => { if (starters && !has) useDeck.getState().addStarters(); set({ welcomed: true, name: name.trim() }) }
  const last = step === STEPS.length - 1
  // Only what is really on a page counts, so nothing is offered twice when somebody goes through this again.
  const placed = new Set(profiles.flatMap((p) => p.pages.flatMap((g) => g.items.flatMap((i) => i.widgets.map((w) => w.type)))))
  const out = idle.filter((t) => placed.has(t))
  const names = out.map((t) => WIDGETS[t].name).join(', ')
  useEffect(() => { if (last) void waiting().then(setIdle) }, [last])
  const next = () => {
    if (!last) return setStep(step + 1)
    if (trim && out.length) { change('Leave out empty widgets', () => useLayout.getState().leaveOut(new Set(out)), profiles.flatMap((p) => p.pages)); toast(`Left out for now: ${names}. The pencil can undo this or add them later.`) }
    done()
  }
  return (
    <Dialog open onClose={done} title={STEPS[step]!} className="welcome" footer={<>
      {step ? <Button onClick={() => setStep(step - 1)}><ArrowLeft size={15} /> Back</Button> : <Button onClick={() => { done(); void settled().then(() => setDemo(true)) }}>Look around with demo data</Button>}
      <span className="grow" />
      {!last && <Button onClick={done}>Skip setup</Button>}
      <Button tone="main" onClick={next}>{last ? <><Check size={15} /> Done</> : <>Next <ArrowRight size={15} /></>}</Button>
    </>}>
      <p className="setup-steps" ref={top} tabIndex={-1}>{STEPS.map((_, i) => <i key={i} data-on={i <= step || undefined} aria-hidden />)}<span>Step {step + 1} of {STEPS.length}</span></p>
      {step === 0 && <>
        <p>Pharos keeps watch over your day: deadlines, messages, tasks, tokens and shortcuts. Everything stays on this device. You can leave anything here empty and change it later in Settings.</p>
        <Row title="What should it call you?"><input data-first value={name} maxLength={30} aria-label="Your name" onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); next() } }} /></Row>
        <Row title="Your town, for the weather" hint={place ? place.name : 'Not set'} wide><PlacePicker /></Row>
      </>}
      {step === 1 && <><GitHubName /><CalendarLink /><p className="fine">Mail, tokens and the rest are in Settings, under Connections.</p></>}
      {step === 2 && <BuddyPick short />}
      {step === 3 && <><DepthRow /><Pick edit={() => {}} /></>}
      {step === 4 && <>
        <Radios className="plan-grid" label="Layout">{profiles.map((p) => <button key={p.id} type="button" role="radio" aria-checked={p.id === active} onClick={() => setProfile(p.id)}><Plan id={p.id} /><b>{p.name}</b><small>{FOR[p.id] ?? 'Your own layout'}</small></button>)}</Radios>
        {!has && <label className="check"><input type="checkbox" checked={starters} onChange={(e) => setStarters(e.target.checked)} /> Put a few ready-made buttons on my deck: timers, looks, layouts and two websites.</label>}
        {!!out.length && <label className="check"><input type="checkbox" checked={trim} onChange={(e) => setTrim(e.target.checked)} /> <span>Leave out widgets that have nothing to show yet: {names}. You can add them later with the pencil.</span></label>}
      </>}
    </Dialog>
  )
}
