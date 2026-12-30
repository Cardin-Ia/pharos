import './crew.css'
import { popKind, popOut } from '../popout/pops'
import { BUDDIES } from '../buddies/list'
import { useSettings } from '../store/settings'
import { ui } from '../store/ui'
import { Button, Dialog, Empty, useNow } from '../ui/kit'
import { CrewLog } from './CrewSettings'
import { playNow, useNowCrew } from './live'
import type { Tone } from './scenes'
import { JOBS, jobOf, matesOf, useCrew } from './state'

const PLAY: [Tone, string][] = [['dance', 'Dance'], ['race', 'Race'], ['catch', 'Play catch'], ['party', 'Party'], ['work', 'Work together'], ['nap', 'Nap'], ['sunset', 'Watch the sunset']]
/** Everybody in the crew in one place, also those there is no room for on a small screen. */
export function CrewSheet() {
  const s = useCrew(), main = useSettings((x) => x.buddy.id), here = useNowCrew((x) => x.here), now = useNow(30_000), mates = matesOf(s, main)
  const close = () => ui({ sheet: 'none' })
  const set = () => ui({ sheet: 'settings', settingsTab: 'crew' })
  return (
    <Dialog open onClose={close} title="Everybody aboard">
      {!mates.length || !s.ways.on ? <Empty title="Nobody else aboard" action={<Button small onClick={set}>Pick a crew</Button>}>Up to seven more can walk about here, each with a job.</Empty> : <>
        <ul className="crew-all">{mates.map((id) => { const b = BUDDIES.find((x) => x.id === id)!, j = jobOf(s, id), wants = s.log.some((e) => e.who === id && e.state === 'offer'); return (
          <li key={id}><button type="button" onClick={() => { close(); useNowCrew.setState({ menu: id, words: null }) }}><img src={`./buddies/${id}.webp`} alt="" width={44} height={62} /><span><b>{s.one[id]?.nick || b.name}</b><small>{wants ? 'Has something for you' : j ? JOBS[j].busy : 'Just here for the company'}</small></span></button></li>
        ) })}</ul>
        {here.length > 1 && <div className="mate-do">{PLAY.map(([t, name]) => <button key={t} type="button" onClick={() => { close(); playNow(t) }}>{name}</button>)}</div>}
        {s.log.length > 0 && <><h3>What they did</h3><CrewLog most={10} now={now} /></>}
        {popKind() !== 'page' && <Button small onClick={() => { close(); void popOut('buddy') }}>Pop out the crew</Button>}
        <Button small onClick={set}>Clothes, jobs and habits</Button>
      </>}
    </Dialog>
  )
}
