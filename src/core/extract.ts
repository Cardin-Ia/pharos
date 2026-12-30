// Pick two original sentences, giving priority to key terms and action items.
export function extract(text: string) {
  const sentences = text.slice(0, 50000).split(/(?<=[.!?])\s+|[\r\n]+/u).map((s) => s.trim()).filter(Boolean)
  const count = new Map<string, number>()
  const words = sentences.map((s) => [...new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])])
  for (const row of words) for (const w of row) count.set(w, (count.get(w) ?? 0) + 1)
  const rows = sentences.map((s, i) => {
    const terms = words[i]!
    const common = terms.reduce((n, w) => n + Math.log(count.get(w)!), 0) / Math.max(1, terms.length)
    const score = common + (i === 0 ? 1 : 0) + (/\b(?:must|deadline|due|please|action|decided|need)\b/i.test(s) ? 2 : 0)
    return { s, i, score }
  })
  return rows.sort((a, b) => b.score - a.score).slice(0, 2).sort((a, b) => a.i - b.i)
    .map(({ s }) => s.length > 500 ? s.slice(0, 499) + '…' : s).join('\n\n')
}
