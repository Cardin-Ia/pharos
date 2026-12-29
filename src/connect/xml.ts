import { safeUrl } from '../core/notify'

/** What a page says, as plain text. Nothing from a feed is ever put on the page as HTML. */
export function plain(html: string, max = 300): string {
  const d = new DOMParser().parseFromString(html, 'text/html')
  for (const x of d.querySelectorAll('script, style')) x.remove()
  const t = (d.body?.textContent ?? '').replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}
export interface Entry { id: string; title: string; url?: string; at: number; about?: string; by?: string; image?: string }
/** Reads RSS and Atom. Null when it is neither. */
export function readFeed(text: string): { title: string; entries: Entry[] } | null {
  const d = new DOMParser().parseFromString(text.trim(), 'text/xml')
  const items = [...d.getElementsByTagName('item'), ...d.getElementsByTagName('entry')]
  if (d.querySelector('parsererror') || (!items.length && !/^(rss|feed|rdf:RDF)$/.test(d.documentElement?.nodeName ?? ''))) return null
  const own = (e: Element, ...names: string[]) => { for (const n of names) for (const c of e.children) if (c.nodeName.toLowerCase() === n.toLowerCase() && c.textContent?.trim()) return c.textContent.trim(); return '' }
  const link = (e: Element) => { const l = [...e.children].filter((c) => c.nodeName === 'link'); return safeUrl((l.find((x) => (x.getAttribute('rel') ?? 'alternate') === 'alternate') ?? l[0])?.getAttribute('href') ?? own(e, 'link')) }
  const top = d.getElementsByTagName('channel')[0] ?? d.documentElement
  return {
    title: plain(own(top, 'title'), 60),
    entries: items.slice(0, 100).flatMap((e): Entry[] => {
      const title = plain(own(e, 'title'), 200)
      const url = link(e)
      const at = Date.parse(own(e, 'pubDate', 'published', 'updated', 'dc:date'))
      const pic = [...e.children].find((c) => /^(media:thumbnail|media:content|enclosure)$/.test(c.nodeName) && (/image/.test(c.getAttribute('type') ?? c.getAttribute('medium') ?? '') || c.nodeName === 'media:thumbnail'))
      const image = safeUrl(pic?.getAttribute('url') ?? undefined)
      if (!title && !url) return []
      return [{ id: own(e, 'guid', 'id') || url || title, title: title || url!, at: Number.isFinite(at) ? at : 0, ...(url && { url }), ...(own(e, 'description', 'summary') && { about: plain(own(e, 'description', 'summary')) }), ...(own(e, 'dc:creator', 'author') && { by: plain(own(e, 'dc:creator', 'author'), 60) }), ...(image && { image }) }]
    }).sort((a, b) => b.at - a.at),
  }
}
