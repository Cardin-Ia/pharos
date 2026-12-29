import { inOrder, type Game, type GamesData, type Side } from '../../../connect/games'
import { useLinked } from '../../../engine/links'
import { platform } from '../../../platform'
import { useSettings } from '../../../store/settings'
import { ui } from '../../../store/ui'
import { Button, cx, Empty, timeOf, useNow } from '../../../ui/kit'
import { LinkView } from '../../link'
import { useMine } from '../../options'
import { options } from '../matches'

const Row = ({ s, logos, g }: { s: Side; logos: boolean; g: Game }) => (
  <span className={cx('gm-side', g.state === 'over' && !s.won && g.sides.some((x) => x.won) && 'lost')}>{logos && (s.logo ? <img src={s.logo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <i aria-hidden />)}<b>{s.name}</b>{s.score !== null && <em className="digits">{s.score}</em>}</span>
)

export default function Matches() {
  const o = useMine(options)
  const sports = useLinked<GamesData>('sports')
  const val = useLinked<GamesData>('valorant')
  const kind = o.of || (sports.length || !val.length ? 'sports' : 'valorant')
  if (!sports.length && !val.length) return <Empty title="Your games go here" action={<span className="btn-line"><Button small onClick={() => ui({ connect: { source: 'sports' } })}>Sports</Button><Button small onClick={() => ui({ connect: { source: 'valorant' } })}>Valorant</Button></span>}>Live scores and what comes next, for a league or only your teams.</Empty>
  const others = o.of ? [] : (kind === 'sports' ? val : []).flatMap((x) => x.feed.data?.games ?? [])
  return <LinkView<GamesData> source={kind} say="Your games go here">{(all) => <List games={inOrder([...all.flatMap((x) => x.data.games), ...others])} over={o.over} logos={o.logos} />}</LinkView>
}

function List({ games, over, logos }: { games: Game[]; over: boolean; logos: boolean }) {
  const h24 = useSettings((s) => s.clock24)
  const now = useNow(60e3)
  const list = games.filter((g) => over || g.state !== 'over').slice(0, 40)
  if (!list.length) return <p className="quiet">No games right now.</p>
  const when = (g: Game) => {
    if (g.state !== 'next') return g.detail || (g.state === 'live' ? 'Live' : 'Final')
    if (!g.at) return 'Time not set'
    const d = new Date(g.at)
    return d.toDateString() === new Date(now).toDateString() ? timeOf(g.at, h24) : d.toLocaleString(undefined, { ...(g.at - now < 6 * 86400e3 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit', hour12: !h24 })
  }
  return <ul className="lines games">{list.map((g) => (
    <li key={g.of + g.id}><button type="button" disabled={!g.url} onClick={() => g.url && platform.openUrl(g.url)}>
      <span className="gm-sides"><Row s={g.sides[0]} logos={logos} g={g} /><Row s={g.sides[1]} logos={logos} g={g} /></span>
      <small className={cx('gm-when', g.state === 'live' && 'live')}>{g.state === 'live' && <i aria-hidden />}{when(g)}<span>{g.of}</span></small></button></li>
  ))}</ul>
}
