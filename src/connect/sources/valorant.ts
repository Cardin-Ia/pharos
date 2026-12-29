import { safeUrl } from '../../core/notify'
import { onOff, text } from '../../core/options'
import { demoGames, gameEvents, gameNews, mine, type Game, type GamesData, type Side } from '../games'
import { odd, source } from '../types'

const read = (x: any): Game[] => {
  if (x?.teams?.length !== 2) return []
  const state = /live/i.test(x.status) ? 'live' : /complet/i.test(x.status) ? 'over' : 'next'
  const side = (t: any): Side => ({ name: String(t.name || 'To be decided'), short: String(t.name || '?'), score: state === 'next' || t.score == null || t.score === '' ? null : String(t.score), won: t.won === true, logo: safeUrl(t.logo) })
  const at = Date.parse(x.utc ?? x.utcDate)
  return [{ id: String(x.id), at: Number.isFinite(at) ? at : null, state, detail: state === 'over' && x.ago ? `${x.ago} ago` : state === 'live' ? 'Live' : '', of: String(x.tournament ?? 'Valorant'), sides: [side(x.teams[0]), side(x.teams[1])], url: `https://www.vlr.gg/${encodeURIComponent(x.id)}` }]
}
export default source<GamesData>({
  id: 'valorant', name: 'Valorant matches', about: 'Pro matches: live, coming and just played, for all or only your teams.', group: 'Games and sport', icon: 'crosshair', web: true, steps: [],
  note: 'Read from vlr.orlandomm.net, a free copy of vlr.gg that a fan runs. Riot has no open service for this. It allows 30 questions a minute.',
  fields: { teams: text('Your teams', 120, 'Sentinels, NRG', 'With commas between them. Leave it empty for all of them.'), news: onOff('Signal when your teams start and finish', true) },
  every: 3 * 60e3,
  async load(io) {
    const [a, b] = await Promise.all(['matches', 'results'].map((w) => io.json(`https://vlr.orlandomm.net/api/v1/${w}`)))
    if (!Array.isArray(a?.data) || !Array.isArray(b?.data)) throw odd('vlr.orlandomm.net')
    const all = [...a.data, ...b.data.slice(0, 30)].flatMap(read)
    return { games: [...new Map(all.map((g) => [g.id, g])).values()].filter(mine(io.set.teams)) }
  },
  found: (d) => (d.games.length ? `Found ${d.games.length} match${d.games.length === 1 ? '' : 'es'}` : 'It answers, with no matches for these teams'),
  news: (d, set) => (set.news ? gameNews(d, set.teams) : []),
  events: (d, set) => gameEvents(d, set.teams, 2 * 3600e3),
  demo: (now) => demoGames(now, 'Harbor Cup', [['Tidebreakers', 'Tidebreakers', 'Night Watch', 'Night Watch'], ['Saltlight', 'Saltlight', 'Keel Five', 'Keel Five'], ['Foghorns', 'Foghorns', 'North Buoy', 'North Buoy']]),
})
