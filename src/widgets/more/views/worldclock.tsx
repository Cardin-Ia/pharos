import { Moon, Plus, Sun, X } from 'lucide-react'
import { useState } from 'react'
import { aheadText, findZones, there } from '../../../core/zones'
import { useSettings } from '../../../store/settings'
import { keep, reorder, takeOut, uid, useThings } from '../../../store/things'
import { Button, cx, Empty, IconButton, Slider, useNow } from '../../../ui/kit'
import { useMine } from '../../options'
import { options } from '../worldclock'
import { Grip, useBox, useCarry } from './bits'

const SOME = [['London', 'Europe/London'], ['New York', 'America/New_York'], ['Tokyo', 'Asia/Tokyo'], ['San Francisco', 'America/Los_Angeles']] as const

export default function WorldClock() {
  const o = useMine(options)
  const zones = useThings((s) => s.zones)
  const h24 = useSettings((s) => s.clock24)
  const real = useNow(60e3)
  const [ref, box] = useBox<HTMLDivElement>()
  const [off, setOff] = useState(0)
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const move = (id: string, onto: string) => reorder('zones', id, onto)
  const carry = useCarry('data-row', move)
  // Half hours, so the slider lands on times people name.
  const now = off ? Math.round(real / 1800e3) * 1800e3 + off * 1800e3 : real
  const clock = (zone?: string) => new Date(now).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: !h24, ...(zone && { timeZone: zone }) })
  const add = (name: string, zone: string) => { keep('zones', { id: uid(), name, zone }); setText(''); setAdding(false) }
  const found = findZones(text)
  const open = adding || !zones.length
  return (
    <div className={cx('zones', o.look === 'big' && 'big-zones')} ref={ref}>
      {!open && <header className="thing-top"><span>Here <b>{clock()}</b>{off !== 0 && ` on ${new Date(now).toLocaleDateString(undefined, { weekday: 'long' })}`}</span><IconButton label="Add a city" onClick={() => setAdding(true)}><Plus size={16} /></IconButton></header>}
      {open && <div className="zone-add">
        {!zones.length && !text.trim() && <Empty title="What time is it there?">See the time where your family, friends or team live, next to yours. Type a city, or press one below.</Empty>}
        <span className="field"><input autoFocus={adding} placeholder="A city" aria-label="Find a city" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); add(found[0].name, found[0].zone) } if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); setText('') } }} />{zones.length > 0 && <IconButton label="Close" onClick={() => { setAdding(false); setText('') }}><X size={15} /></IconButton>}</span>
        {text.trim() ? <ul className="lines">{found.map((z) => <li key={z.name + z.zone}><button type="button" onClick={() => add(z.name, z.zone)}><span><b>{z.name}</b></span><small>{clock(z.zone)}</small></button></li>)}{!found.length && <li className="quiet none">No city by that name. Try the next big one.</li>}</ul>
          : !zones.length && <span className="btn-line">{SOME.map(([name, zone]) => <Button key={zone} small onClick={() => add(name, zone)}>{name}</Button>)}</span>}
      </div>}
      <ul className="zone-list">{zones.map((z) => {
        const t = there(z.zone, now)
        const night = t.hour < 6 || t.hour >= 20
        return (
          <li key={z.id} data-row={z.id} className={cx(night && 'night', carry.held?.id === z.id && 'held', carry.held?.over === z.id && carry.held.id !== z.id && 'over')}>
            {night ? <Moon size={14} aria-label="Night" /> : <Sun size={14} aria-label="Day" />}
            <span><b>{z.name}</b><small>{aheadText(t.ahead)}{t.day ? (t.day > 0 ? ', tomorrow' : ', yesterday') : ''}</small></span>
            <time>{clock(z.zone)}</time>
            <span className="row-do"><Grip name={z.name} id={z.id} ids={zones.map((x) => x.id)} move={move} start={carry.start} /><IconButton label={`Remove ${z.name}`} onClick={() => takeOut('zones', z.id, z.name)}><X size={14} /></IconButton></span>
          </li>
        )
      })}</ul>
      {o.slide && zones.length > 0 && !open && box.h > 160 && <div className="zone-slide"><Slider label="Look at another time" value={off} min={-24} max={24} step={1} set={setOff} show={(v) => (v ? `${v > 0 ? '+' : '-'}${Math.abs(v / 2)} h` : 'Now')} />{off !== 0 && <button type="button" className="link" onClick={() => setOff(0)}>Now</button>}</div>}
    </div>
  )
}
