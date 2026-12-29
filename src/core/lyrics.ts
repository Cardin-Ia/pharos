/** One line of a song, and when it is sung, in milliseconds. */
export interface Line { at: number; text: string }
export type Lyrics = { kind: 'timed'; lines: Line[] } | { kind: 'plain'; lines: string[] } | { kind: 'instrumental' } | { kind: 'none' }

/** Reads "[01:23.45] words". A line can be sung more than once, and the file can ask for all of it to come earlier or later. */
export function readTimed(text: string): Line[] {
  const early = Number(/\[offset:\s*([+-]?\d+)\s*\]/i.exec(text)?.[1] ?? 0)
  const out: Line[] = []
  for (const l of text.split(/\r?\n/)) {
    const times = [...l.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)]
    if (!times.length) continue
    // Times of single words are in between, like <01:23.45>.
    const words = l.replace(/\[[^\]]*\]/g, '').replace(/<\d+:[\d.]+>/g, '').replace(/\s+/g, ' ').trim()
    for (const [, m, s] of times) out.push({ at: Math.max(0, Math.round(+m! * 60e3 + parseFloat(s!.replace(':', '.')) * 1000 - early)), text: words })
  }
  return out.sort((a, b) => a.at - b.at)
}
/** Which line is being sung. -1 before the first. */
export function lineAt(lines: Line[], ms: number): number {
  let [lo, hi] = [0, lines.length]
  while (lo < hi) { const mid = (lo + hi) >> 1; if (lines[mid]!.at <= ms) lo = mid + 1; else hi = mid }
  return lo - 1
}
/** What the library sent for a song. */
export function lyricsFrom(j: { instrumental?: unknown; syncedLyrics?: unknown; plainLyrics?: unknown } | null): Lyrics {
  if (j?.instrumental === true) return { kind: 'instrumental' }
  const lines = typeof j?.syncedLyrics === 'string' ? readTimed(j.syncedLyrics) : []
  if (lines.some((l) => l.text)) return { kind: 'timed', lines }
  if (typeof j?.plainLyrics === 'string' && j.plainLyrics.trim()) return { kind: 'plain', lines: j.plainLyrics.trim().split(/\r?\n/) }
  return { kind: 'none' }
}
/** The title and artist as a library has them: "Heroes - 2017 Remaster" by "A, B" is "Heroes" by "A". Null when that changes nothing. */
export function plainSong(title: string, artist: string): { title: string; artist: string } | null {
  const t = title.replace(/\s+-\s+(?:.*\b(?:remaster(?:ed)?|version|edit|mix|mono|stereo|live|bonus track)\b.*)$/i, '').replace(/\s*[([](?:feat|ft|with|remaster|.*remaster(?:ed)?|.*version)\b[^)\]]*[)\]]/gi, '').trim()
  const a = artist.split(/\s*(?:,|;| feat\.? | ft\.? )\s*/i)[0]!.trim()
  return t && a && (t !== title || a !== artist) ? { title: t, artist: a } : null
}
