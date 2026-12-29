import { safeUrl } from '../../core/notify'
import { onOff, pick, text } from '../../core/options'
import { demoGames, gameEvents, gameNews, mine, type Game, type GamesData, type Side } from '../games'
import { odd, source, type Io } from '../types'

const LEAGUES = [
  ['football/nfl', 'NFL'], ['basketball/nba', 'NBA'], ['baseball/mlb', 'MLB'], ['hockey/nhl', 'NHL'], ['basketball/wnba', 'WNBA'], ['football/college-football', 'College football'], ['basketball/mens-college-basketball', 'College basketball, men'],
  ['basketball/womens-college-basketball', 'College basketball, women'], ['soccer/usa.1', 'MLS'], ['soccer/eng.1', 'Premier League'], ['soccer/esp.1', 'La Liga'], ['soccer/ger.1', 'Bundesliga'], ['soccer/ita.1', 'Serie A'], ['soccer/fra.1', 'Ligue 1'], ['soccer/uefa.champions', 'Champions League'],
] as const
const nameOf = (id: unknown) => LEAGUES.find((l) => l[0] === id)?.[1] ?? 'Sports'
/** By the calendar, because a day in March or November does not have 24 hours. */
const day = (t: number, n: number) => { const d = new Date(t); d.setDate(d.getDate() + n); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}` }

/** Days ahead hardly change, so they are asked for once an hour and not with every score. */
const ahead = new Map<string, { at: number; games: Game[] }>()
async function read(io: Io, league: string, on?: string): Promise<Game[]> {
  const kept = on ? ahead.get(league + on) : undefined
  if (kept && io.now - kept.at < 3600e3) return kept.games
  // College games are only all there when the whole division is asked for.
  const j = await io.json(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard?limit=200${on ? `&dates=${on}` : ''}${league.startsWith('football/college') ? '&groups=80' : league.includes('college-basketball') ? '&groups=50' : ''}`)
  if (!Array.isArray(j?.events)) throw odd('ESPN')
  const games = j.events.flatMap((e: any): Game[] => {
    const c = e?.competitions?.[0]
    const t = e?.status?.type
    if (c?.competitors?.length !== 2 || !t) return []
    const state = ({ pre: 'next', in: 'live', post: 'over' } as const)[t.state as 'pre'] ?? 'next'
    const side = (x: any): Side => ({ name: String(x.team?.displayName ?? '?'), short: String(x.team?.abbreviation ?? x.team?.shortDisplayName ?? '?'), score: state === 'next' || x.score == null || x.score === '' ? null : String(x.score), won: x.winner === true, logo: safeUrl(x.team?.logo) })
    // The visitors go first, as the leagues write it.
    const [a, b] = [...c.competitors].sort((x: any, y: any) => +(x.homeAway === 'home') - +(y.homeAway === 'home'))
    const at = Date.parse(e.date)
    return [{ id: String(e.id), at: Number.isFinite(at) ? at : null, state, detail: state === 'next' ? '' : String(t.shortDetail ?? t.detail ?? ''), of: nameOf(league), sides: [side(a), side(b)], url: safeUrl(e.links?.[0]?.href) }]
  })
  if (on) ahead.set(league + on, { at: io.now, games })
  return games
}

export default source<GamesData>({
  id: 'sports', name: 'Sports', about: 'Scores and coming games of a league, or only of your teams.', group: 'Games and sport', icon: 'trophy', web: true, many: true, steps: [],
  note: 'Scores come from ESPN\'s public scoreboard. It is not an official service for apps, so it may change.',
  fields: { league: pick('League', 'basketball/nba', LEAGUES.map(([id, name]) => ({ id, name }))), teams: text('Your teams', 120, 'Warriors, Kings', 'With commas between them. Leave it empty for all of them.'), news: onOff('Signal when your teams start and finish', true) },
  every: 60e3,
  async load(io) {
    const league = String(io.set.league)
    const now = await read(io, league)
    // Somebody who follows a team wants to know about the game on Friday too.
    const more = String(io.set.teams).trim() ? (await io.part('Coming days', () => Promise.all([1, 2, 3, 4, 5, 6].map((n) => read(io, league, day(io.now, n)))), [((io.had as GamesData | null)?.games ?? []).filter((g) => g.state === 'next' && (g.at ?? 0) > io.now)])).flat() : []
    const all = [...new Map([...more, ...now].map((g) => [g.id, g])).values()]
    return { games: all.filter(mine(io.set.teams)) }
  },
  found: (d) => (d.games.length ? `Found ${d.games.length} game${d.games.length === 1 ? '' : 's'}` : 'It answers, with no games these days'),
  news: (d, set) => (set.news ? gameNews(d, set.teams) : []),
  events: (d, set) => gameEvents(d, set.teams, 2.5 * 3600e3),
  demo: (now) => demoGames(now, 'NBA', [['Golden State Warriors', 'GSW', 'Sacramento Kings', 'SAC'], ['Boston Celtics', 'BOS', 'Miami Heat', 'MIA'], ['Denver Nuggets', 'DEN', 'Phoenix Suns', 'PHX']]),
})
