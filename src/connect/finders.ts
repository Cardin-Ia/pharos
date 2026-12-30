import type { Ask } from './types'

/** Something to choose in place of an address or a name that has to be typed exactly. */
export interface Find { value: string; name: string; about?: string; /** The desktop app can read it, a browser cannot. */ desktop?: boolean }
export interface Finder {
  /** The setting it fills in. */
  field: string
  label: string
  placeholder: string
  /** More than one goes in, with commas between them. */
  several?: boolean
  /** What can be chosen without typing. */
  start?: Find[]
  /** Asked for while typing. Only what was typed goes along. */
  ask?: (q: string) => string | Ask
  read?: (json: unknown) => Find[]
  /** What was typed, where that is good as it is. */
  typed?: (q: string) => string | null
}

const all = (list: string): Find[] => list.split('|').map((x) => { const [value, name] = x.split(':'); return { value: value!, name: name!, about: value! } })
const HOST = /^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/.*)?$/i

export const FINDERS: Record<string, Finder> = {
  canvas: {
    field: 'host', label: 'Your school', placeholder: 'Type its name',
    // The list the app of Canvas itself asks. It is public and needs no account.
    ask: (q) => `https://canvas.instructure.com/api/v1/accounts/search?per_page=20&name=${encodeURIComponent(q)}`,
    read: (j) => (Array.isArray(j) ? j : []).flatMap((x) => (typeof x?.name === 'string' && typeof x.domain === 'string' && HOST.test(x.domain) ? [{ value: x.domain, name: x.name, about: x.domain }] : [])),
    typed: (q) => (HOST.test(q) ? q : null),
  },
  builds: {
    field: 'repos', label: 'Repositories', placeholder: 'Search GitHub', several: true,
    ask: (q) => ({ url: `https://api.github.com/search/repositories?per_page=8&q=${encodeURIComponent(q)}`, headers: { Accept: 'application/vnd.github+json' } }),
    read: (j) => { const l = (j as { items?: unknown })?.items; return (Array.isArray(l) ? l : []).flatMap((x) => (/^[\w.-]+\/[\w.-]+$/.test(x?.full_name) ? [{ value: x.full_name, name: x.full_name, about: String(x.description ?? '').slice(0, 90) }] : [])) },
    typed: (q) => (/^[\w.-]+\/[\w.-]+$/.test(q) ? q : null),
  },
  markets: {
    field: 'symbols', label: 'What to follow', placeholder: 'Search, or type a symbol', several: true,
    start: all('BTC:Bitcoin|ETH:Ethereum|SOL:Solana|NVDA:Nvidia|AAPL:Apple|MSFT:Microsoft|GOOGL:Alphabet|AMZN:Amazon|TSLA:Tesla|META:Meta|AMD:AMD|NFLX:Netflix|SPY:S&P 500 fund|QQQ:Nasdaq 100 fund'),
    typed: (q) => (/^[A-Z0-9.^=-]{1,15}$/i.test(q) ? q.toUpperCase() : null),
  },
  feed: {
    field: 'url', label: 'What to read', placeholder: 'Search this list',
    start: ([
      ['https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml', 'New York Times', 'Top stories'], ['https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml', 'New York Times', 'Technology'], ['https://rss.nytimes.com/services/xml/rss/nyt/Science.xml', 'New York Times', 'Science'],
      ['https://www.nasa.gov/feed/', 'NASA', 'Space'], ['https://www.espn.com/espn/rss/news', 'ESPN', 'Sports'],
      ['https://feeds.bbci.co.uk/news/rss.xml', 'BBC News', 'Top stories', true], ['https://feeds.bbci.co.uk/sport/rss.xml', 'BBC Sport', 'Sports', true], ['https://feeds.npr.org/1001/rss.xml', 'NPR', 'News', true], ['https://www.theguardian.com/world/rss', 'The Guardian', 'World', true],
      ['https://www.theverge.com/rss/index.xml', 'The Verge', 'Technology', true], ['https://feeds.arstechnica.com/arstechnica/index', 'Ars Technica', 'Technology', true], ['https://hnrss.org/frontpage', 'Hacker News', 'Technology', true], ['https://github.blog/feed/', 'GitHub Blog', 'Code', true],
    ] as [string, string, string, boolean?][]).map(([value, name, about, desktop]) => ({ value, name, about, ...(desktop && { desktop }) })),
  },
}

/** What a list has for these words. */
export const among = (list: Find[], q: string) => { const w = q.trim().toLowerCase(); return w ? list.filter((x) => `${x.name} ${x.about ?? ''} ${x.value}`.toLowerCase().includes(w)) : list }
