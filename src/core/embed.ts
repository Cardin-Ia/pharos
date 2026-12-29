import { safeUrl } from './notify'

export interface Embed { /** What goes in the frame. */ src: string; /** What opens in the browser. */ open: string; kind: 'youtube' | 'spotify' | 'page'; host: string }

/** What somebody types as an address, or undefined. A word in front like "javascript:" is never made into one. */
export function toUrl(text: string): string | undefined {
  const t = text.trim()
  if (!t || /\s/.test(t)) return undefined
  if (/^https?:\/\//i.test(t)) return safeUrl(t)
  // "localhost:3000" and "example.com/a:b" have a colon as well, "mailto:x" has no host in front of it.
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t) || !/^(?:localhost|[^\s/?#:]+\.[^\s/?#:.]{2,})(?::\d+)?(?:[/?#]|$)/i.test(t)) return undefined
  return safeUrl(`https://${t}`)
}
export const hostOf = (url: string) => { try { return new URL(url).host.replace(/^www\./, '') } catch { return url } }

/** These send a header that keeps them out of other pages. Looked up one by one in December 2026. */
const REFUSE = ['google.com', 'mail.google.com', 'calendar.google.com', 'youtube.com', 'music.youtube.com', 'open.spotify.com', 'facebook.com', 'instagram.com', 'x.com', 'twitter.com', 'linkedin.com', 'reddit.com', 'netflix.com', 'discord.com', 'chatgpt.com', 'twitch.tv', 'tiktok.com', 'notion.so', 'gradescope.com', 'leetcode.com', 'stackoverflow.com', 'app.joinhandshake.com', 'pinterest.com', 'apple.com', 'nytimes.com', 'bbc.com']
export const refuses = (e: Embed) => e.kind === 'page' && REFUSE.includes(e.host)

const YT = /^[\w-]{11}$/
/** Seconds from "90", "90s" or "1m30s". */
const seconds = (t: string | null) => { const m = t?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/); return m ? +(m[1] ?? 0) * 3600 + +(m[2] ?? 0) * 60 + +(m[3] ?? 0) : 0 }

/** The address to put in the frame. YouTube and Spotify have pages made for this, everything else goes in as it is. */
export function toEmbed(text: string): Embed | null {
  const song = text.trim().match(/^spotify:(track|album|playlist|episode|show|artist):([A-Za-z0-9]{10,40})$/)
  const open = song ? `https://open.spotify.com/${song[1]}/${song[2]}` : toUrl(text)
  if (!open) return null
  const u = new URL(open)
  const host = hostOf(open)
  const path = u.pathname.split('/').filter(Boolean)
  if (host === 'youtu.be' || /^(?:m\.|music\.)?youtube(?:-nocookie)?\.com$/.test(host)) {
    const id = host === 'youtu.be' ? path[0] : ['embed', 'shorts', 'live', 'v'].includes(path[0] ?? '') ? path[1] : u.searchParams.get('v')
    const list = u.searchParams.get('list')
    const start = seconds(u.searchParams.get('t') ?? u.searchParams.get('start'))
    const q = new URLSearchParams()
    if (list && /^[\w-]{10,60}$/.test(list)) q.set('list', list)
    if (start) q.set('start', String(start))
    if (id && YT.test(id)) return { kind: 'youtube', host, open, src: `https://www.youtube-nocookie.com/embed/${id}${q.size ? `?${q}` : ''}` }
    if (q.has('list')) return { kind: 'youtube', host, open, src: `https://www.youtube-nocookie.com/embed/videoseries?${q}` }
  }
  if (host === 'open.spotify.com') {
    const p = path.filter((x) => !/^intl-/.test(x) && x !== 'embed')
    if (/^(?:track|album|playlist|episode|show|artist)$/.test(p[0] ?? '') && /^[A-Za-z0-9]{10,40}$/.test(p[1] ?? '')) return { kind: 'spotify', host, open, src: `https://open.spotify.com/embed/${p[0]}/${p[1]}` }
  }
  return { kind: 'page', host, open, src: open }
}

/** The players this file builds the address of itself. They need their own storage to play, and only they get it. */
const PLAYERS: Partial<Record<Embed['kind'], string>> = { youtube: 'https://www.youtube-nocookie.com', spotify: 'https://open.spotify.com' }
const PAGE = 'allow-scripts allow-forms allow-presentation'
/**
 * What a framed page may do. It runs its own scripts and forms and stays in its frame: without allow-top-navigation,
 * allow-popups or allow-downloads it cannot move Pharos, open windows or save files. allow-same-origin gives a page its
 * own origin and storage back. A page that somebody typed in never gets that: it could send itself on to our address and
 * would then be let in as one of ours. It has no storage of its own instead, so signing in there may not work.
 */
export const sandbox = (e: Embed) => (PLAYERS[e.kind] && new URL(e.src).origin === PLAYERS[e.kind] ? `${PAGE} allow-same-origin` : PAGE)
/** Why this address cannot go in the frame at all, or null. */
export function cannotFrame(e: Embed, ours: string): string | null {
  const u = new URL(e.src)
  if (u.protocol !== 'https:') return 'Only addresses that start with https can be shown here.'
  if (u.origin === ours) return 'Pharos cannot show itself.'
  return null
}
