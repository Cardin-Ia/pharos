import type { BartData } from '../../../connect/sources/bart'
import { cx, useNow } from '../../../ui/kit'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../transit'

export default function Transit() {
  const o = useMine(options)
  const now = useNow(5000)
  return (
    <LinkView<BartData> source="bart" only={o.from} say="Your next train goes here">{(all) => all.map(({ data: d, link }) => {
      const mins = (at: number) => Math.max(0, Math.floor((at - now + 15e3) / 60e3))
      const trains = d.trains.filter((t) => t.at > now - 30e3)
      // The first one that can still be caught on foot.
      const next = trains.find((t) => mins(t.at) >= o.walk)
      const go = next ? mins(next.at) - o.walk : 0
      return (
        <section key={link.id} className="tr">
          <h3>{d.station}</h3>
          {o.walk > 0 && next && <p className="tr-go">{go ? `Leave in ${go} min` : 'Leave now'} <small>for the train to {next.to}</small></p>}
          {!trains.length && <p className="quiet">No trains are listed right now.</p>}
          <ul>{trains.map((t) => <li key={t.id} className={cx(o.walk > 0 && mins(t.at) < o.walk && 'missed')}><i style={{ background: t.color }} aria-hidden /><span><b>{t.to}</b><small>{[t.platform && `Platform ${t.platform}`, t.cars && `${t.cars} cars`, t.late > 0 && `${t.late} min late`].filter(Boolean).join(' · ')}</small></span><em className="digits">{mins(t.at) || 'Now'}{mins(t.at) > 0 && <small> min</small>}</em></li>)}</ul>
          {o.alerts && d.alerts.map((a) => <p key={a.id} className="fine tr-alert">{a.text}</p>)}
        </section>
      )
    })}</LinkView>
  )
}
