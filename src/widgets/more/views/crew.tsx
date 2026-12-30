import '../../../crew/crew.css'
import { CrewLog } from '../../../crew/CrewSettings'
import { JOBS, jobOf, matesOf, useCrew } from '../../../crew/state'
import { BUDDIES } from '../../../buddies/list'
import { tell } from '../../../crew/live'
import { doJob } from '../../../crew/talk'
import { useSettings } from '../../../store/settings'
import { ui } from '../../../store/ui'
import { Button, Empty, useNow } from '../../../ui/kit'

export default function CrewWidget() {
  const s = useCrew(), main = useSettings((x) => x.buddy.id), now = useNow(30_000), mates = matesOf(s, main)
  if (!mates.length || !s.ways.on) return <Empty title="Nobody else aboard" action={<Button small onClick={() => ui({ sheet: 'settings', settingsTab: 'crew' })}>Pick a crew</Button>}>Up to seven more can walk about here, each with a job.</Empty>
  return (
    <>
      <ul className="crew-now">{mates.map((m) => { const j = jobOf(s, m); return <li key={m}><button type="button" disabled={!j} title={j ? JOBS[j].name : undefined} onClick={() => { const a = doJob(m, j!); tell(m, a.text, a.entry) }}><img src={`./buddies/${m}.webp`} alt="" /><b>{s.one[m]?.nick || BUDDIES.find((b) => b.id === m)!.name}</b><small>{j ? JOBS[j].name : 'Free'}</small></button></li> })}</ul>
      {s.log.length ? <CrewLog most={20} now={now} /> : <p className="fine">Press somebody and it does its job. What it changes shows up here, with a way back.</p>}
    </>
  )
}
