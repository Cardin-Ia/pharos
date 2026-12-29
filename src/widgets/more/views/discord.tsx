import { MicOff, Volume2 } from 'lucide-react'
import type { DiscordData } from '../../../connect/sources/discord'
import { platform } from '../../../platform'
import { Button } from '../../../ui/kit'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../discord'

const STATUS: Record<string, string> = { online: 'Online', idle: 'Away', dnd: 'Do not disturb' }
const Face = ({ p }: { p: { name: string; status: string; image?: string } }) => <span className={`dc-face ${p.status in STATUS ? p.status : 'idle'}`}>{p.image ? <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" /> : p.name[0]}</span>

export default function Discord() {
  const o = useMine(options)
  return (
    <LinkView<DiscordData> source="discord" only={o.from} say="Your server goes here">{(all) => all.map(({ data: d, link }) => {
      const rooms = d.rooms.filter((r) => r.people.length)
      return (
        <section key={link.id} className="dc">
          <header><span><b>{d.name}</b><small>{d.online.toLocaleString()} online</small></span>{d.invite && <Button small onClick={() => platform.openUrl(d.invite!)}>Open</Button>}</header>
          {rooms.map((r) => <div key={r.id} className="dc-room"><h4><Volume2 size={14} aria-hidden /> {r.name}</h4><ul>{r.people.map((p) => <li key={p.id}><Face p={p} />{p.name}{p.muted && <MicOff size={13} aria-label="muted" />}</li>)}</ul></div>)}
          {!rooms.length && <p className="quiet">Nobody is in voice.</p>}
          {o.people && d.people.length > 0 && <ul className="dc-people">{d.people.slice(0, 40).map((p) => <li key={p.id}><Face p={p} /><span>{p.name}<small>{p.game ?? STATUS[p.status] ?? p.status}</small></span></li>)}</ul>}
        </section>
      )
    })}</LinkView>
  )
}
