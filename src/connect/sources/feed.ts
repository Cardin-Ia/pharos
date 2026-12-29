import { onOff, text } from '../../core/options'
import { safeUrl } from '../../core/notify'
import { looksPrivate } from '../../core/secrets'
import { source, Trouble } from '../types'
import { readFeed, type Entry } from '../xml'

export interface FeedData { title: string; entries: Entry[] }
const HOUR = 3600e3
export default source<FeedData>({
  id: 'feed', name: 'News and blogs', about: 'Any site with an RSS or Atom feed: news, blogs, podcasts, YouTube channels, releases on GitHub.', group: 'News', icon: 'rss', web: true, many: true,
  steps: [{ text: 'Find the address of the feed. Many sites have it at the bottom of the page, or at /feed or /rss.' }],
  fields: {
    url: text('Address of the feed', 500, 'https://rss.nytimes.com/services/xml/rss/nyt/HomePage.xml'),
    reader: onOff('Read it through rss2json.com', false, 'Many sites do not let a browser read their feed. This free service fetches it instead, and sees which feed you read but not who you are. Not needed in the desktop app.'),
    news: onOff('Signal for each new one', false),
  },
  needs: ['url'], own: ['url'],
  every: 15 * 60e3,
  async load(io) {
    const url = safeUrl(String(io.set.url).trim())
    if (!url) throw new Trouble('That is not a web address. It starts with https://')
    if (io.set.reader) {
      if (looksPrivate(url)) throw new Trouble('This address looks like a private one, so it is not given to rss2json.com. Switch that off, or use the desktop app.')
      const r = await io.json(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(url)}`)
      if (r?.status !== 'ok' || !Array.isArray(r.items)) throw new Trouble('rss2json.com could not read that feed.')
      const entries = r.items.map((x: any): Entry => ({ id: String(x.guid || x.link || x.title), title: String(x.title ?? ''), at: Date.parse(`${String(x.pubDate).replace(' ', 'T')}Z`) || 0, ...(safeUrl(x.link) && { url: safeUrl(x.link) }), ...(x.author && { by: String(x.author) }), ...(safeUrl(x.thumbnail) && { image: safeUrl(x.thumbnail) }) }))
      return { title: String(r.feed?.title ?? '').slice(0, 60), entries }
    }
    const f = readFeed(await io.text(url))
    if (!f) throw new Trouble('That address answers, but not with a feed. Look for a link that says RSS or Atom.')
    return f
  },
  found: (d) => `Found ${d.entries.length} ${d.entries.length === 1 ? 'entry' : 'entries'}${d.title ? ` from ${d.title}` : ''}`,
  news: (d, set) => (set.news ? d.entries.map((e) => ({ id: e.id, title: e.title, body: d.title, url: e.url, priority: 'low' as const })) : []),
  demo: (now) => ({
    title: 'The Harbor Post', entries: [['Ferry adds a late crossing on Fridays', 1], ['The old light on Gull Point is being restored', 5], ['Students map the seabed with a home-made sonar', 9], ['Storm season starts early, says the coast guard', 26], ['Recipe: chowder for a cold watch', 40]]
      .map(([title, h], i) => ({ id: `d${i}`, title: title as string, at: now - (h as number) * HOUR, by: 'Demo' })),
  }),
})
