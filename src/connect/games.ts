/** One match, whatever is played. */
export interface Side { name: string; short: string; score: string | null; won?: boolean; logo?: string }
export interface Game { id: string; at: number | null; state: 'next' | 'live' | 'over'; /** "3rd quarter, 4:12" or "Final", as the league says it. */ detail: string; of: string; sides: [Side, Side]; url?: string }
export interface GamesData { games: Game[] }

const words = (v: unknown) => String(v ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
/** The person's teams. Part of a name is enough. None at all means every match. */
export const mine = (teams: unknown) => { const w = words(teams); return (g: Game) => !w.length || g.sides.some((s) => w.some((x) => s.name.toLowerCase().includes(x) || s.short.toLowerCase() === x)) }
export const versus = (g: Game) => `${g.sides[0].name} and ${g.sides[1].name}`
export const result = (g: Game) => `${g.sides[0].short} ${g.sides[0].score ?? '?'}, ${g.sides[1].short} ${g.sides[1].score ?? '?'}`
/** Live first, then what comes next, then what is over, the newest on top. */
export const inOrder = (all: Game[]) => { const n = { live: 0, next: 1, over: 2 }; return [...all].sort((a, b) => n[a.state] - n[b.state] || (a.state === 'over' ? (b.at ?? 0) - (a.at ?? 0) : (a.at ?? Infinity) - (b.at ?? Infinity))) }
/** What is worth a signal: only the teams that were named, once when it starts and once when the final score is in. */
export const gameNews = (d: GamesData, teams: unknown) => (words(teams).length ? d.games.filter(mine(teams)).filter((g) => g.state === 'live' || (g.state === 'over' && g.sides.every((s) => s.score !== null))).map((g) => ({ id: `${g.id}:${g.state}`, title: g.state === 'live' ? `${versus(g)} are playing` : `Final: ${result(g)}`, body: g.of, url: g.url })) : [])
export const gameEvents = (d: GamesData, teams: unknown, ms: number) => (words(teams).length ? d.games.filter(mine(teams)).filter((g) => g.state === 'next' && g.at).map((g) => ({ uid: g.id, title: `${g.sides[0].short} and ${g.sides[1].short}`, start: g.at!, end: g.at! + ms, allDay: false, location: g.of, url: g.url })) : [])
export const demoGames = (now: number, of: string, pairs: [string, string, string, string][]): GamesData => ({
  games: pairs.map(([a, as, b, bs], i) => ({ id: `d${of}${i}`, of, at: now + [-3600e3, 5 * 3600e3, -26 * 3600e3][i % 3]!, state: (['live', 'next', 'over'] as const)[i % 3]!, detail: ['Second half', '', 'Final'][i % 3]!, sides: [{ name: a, short: as, score: i % 3 === 1 ? null : '2' }, { name: b, short: bs, score: i % 3 === 1 ? null : '1' }] })),
})
