/** Names people type for places on the web. Only opened by a click or Enter, like any link. */
const PLACES: Record<string, [name: string, url: string]> = {
  canvas: ['Canvas', 'https://canvas.instructure.com/'], github: ['GitHub', 'https://github.com/'], gmail: ['Gmail', 'https://mail.google.com/'], mail: ['Gmail', 'https://mail.google.com/'],
  calendar: ['Google Calendar', 'https://calendar.google.com/'], drive: ['Google Drive', 'https://drive.google.com/'], docs: ['Google Docs', 'https://docs.google.com/'], youtube: ['YouTube', 'https://www.youtube.com/'],
  spotify: ['Spotify', 'https://open.spotify.com/'], discord: ['Discord', 'https://discord.com/app'], notion: ['Notion', 'https://www.notion.so/'], linkedin: ['LinkedIn', 'https://www.linkedin.com/'], handshake: ['Handshake', 'https://app.joinhandshake.com/'],
  gradescope: ['Gradescope', 'https://www.gradescope.com/'], wikipedia: ['Wikipedia', 'https://www.wikipedia.org/'], maps: ['Google Maps', 'https://maps.google.com/'], reddit: ['Reddit', 'https://www.reddit.com/'], leetcode: ['LeetCode', 'https://leetcode.com/'],
}
/** "open canvas" or "open news.example.com". Addresses the person set up go before the well known ones. */
export function parseOpen(text: string, own: Record<string, [string, string]> = {}): { name: string; url: string } | null {
  const m = text.trim().match(/^(?:open|go to|visit)\s+(.+)$/i)
  if (!m) return null
  const t = m[1]!.trim().toLowerCase()
  const p = Object.hasOwn(own, t) ? own[t] : Object.hasOwn(PLACES, t) ? PLACES[t] : null
  if (p) return { name: p[0], url: p[1] }
  if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?(\/\S*)?$/i.test(m[1]!.trim())) return null
  try { const u = new URL(/^https?:/i.test(m[1]!) ? m[1]!.trim() : `https://${m[1]!.trim()}`); return { name: u.host, url: u.href } } catch { return null }
}

/** How well the words fit: every one has to be there. The start of a word counts for more than its middle. */
export function match(query: string, text: string): number {
  const q = query.toLowerCase().split(/\s+/).filter(Boolean)
  const t = text.toLowerCase()
  if (!q.length) return 0
  let n = 0
  for (const w of q) {
    const i = t.indexOf(w)
    if (i < 0) return 0
    n += i === 0 ? 3 : /[^\p{L}\p{N}]/u.test(t[i - 1]!) ? 2 : 1
  }
  return n / q.length
}
export const search = <T,>(query: string, list: T[], words: (x: T) => string, most = 5): T[] =>
  list.map((x) => [x, match(query, words(x))] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, most).map(([x]) => x)

/** A piece of a longer text around the first word that was found. */
export function snippet(text: string, query: string, len = 90): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  const i = flat.toLowerCase().indexOf(query.toLowerCase().split(/\s+/)[0] ?? '')
  const from = Math.max(0, i - 24)
  return `${from ? '…' : ''}${flat.slice(from, from + len)}${from + len < flat.length ? '…' : ''}`
}
