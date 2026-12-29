/**
 * Two people, or one person in two windows, changed the same text. When they changed different places, both changes go in.
 * When it was the same place, both versions of it stay, one after the other, so nothing that was written is lost.
 */
export function both(base: string, mine: string, theirs: string): string {
  if (mine === theirs || theirs === base) return mine
  if (mine === base) return theirs
  const edit = (to: string) => {
    let a = 0
    while (a < base.length && a < to.length && base[a] === to[a]) a++
    let z = 0
    while (z < base.length - a && z < to.length - a && base[base.length - 1 - z] === to[to.length - 1 - z]) z++
    return { from: a, to: base.length - z, text: to.slice(a, to.length - z) }
  }
  const [m, t] = [edit(mine), edit(theirs)]
  const put = (s: string, e: typeof m) => s.slice(0, e.from) + e.text + s.slice(e.to)
  // The later place first, so that the earlier one is still where it was.
  if (m.to < t.from) return put(put(base, t), m)
  if (t.to < m.from) return put(put(base, m), t)
  const from = m.from ? mine.lastIndexOf('\n', m.from - 1) + 1 : 0
  const end = mine.indexOf('\n', m.from + m.text.length)
  const lines = mine.slice(from, end < 0 ? undefined : end)
  return m.text.trim() ? `${theirs}${!theirs || theirs.endsWith('\n') ? '' : '\n'}${lines}` : theirs
}
