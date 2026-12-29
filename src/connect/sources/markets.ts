import { amount, text } from '../../core/options'
import { odd, source, Trouble, type Io } from '../types'

export interface Quote { symbol: string; name: string; price: number; /** The last close, or the price a day ago for coins, which never close. Null when it was not said. */ before: number | null; /** When this price was made, if that is known. */ at: number | null; line: number[]; coin?: true; currency: string }
export interface MarketData { quotes: Quote[]; missing: string[] }
const COINS = /^(BTC|ETH|SOL|XRP|ADA|DOGE|LTC|BCH|AVAX|DOT|LINK|MATIC|UNI|ATOM|XLM|SHIB|PEPE|NEAR|APT|ARB|OP|SUI|HBAR)$/
export const change = (q: Quote) => (q.before ? ((q.price - q.before) / q.before) * 100 : null)
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0 }

async function coin(io: Io, pair: string): Promise<Quote | null> {
  const at = `https://api.exchange.coinbase.com/products/${encodeURIComponent(pair)}`
  const [s, c] = await Promise.all([io.ask(`${at}/stats`), io.ask(`${at}/candles?granularity=900`)])
  if (s.status === 404) return null
  if (s.status > 299) throw new Trouble(`Coinbase answered ${s.status}.`, s.status === 429 ? 60e3 : 0)
  const j = JSON.parse(s.text)
  if (j?.last === undefined) throw odd('Coinbase')
  const candles = c.status < 300 ? JSON.parse(c.text) : null
  const line = Array.isArray(candles) ? (candles as number[][]).slice(0, 96).map((x) => num(x[4])).filter(Boolean).reverse() : []
  return num(j.last) ? { symbol: pair.split('-')[0]!, name: pair, price: num(j.last), before: num(j.open) || null, at: io.now, line, coin: true, currency: pair.split('-')[1]! } : null
}
/** With the person's own key. This service has no line for the day without paying for it, so there is none. */
async function finnhub(io: Io, symbol: string): Promise<Quote | null> {
  const j = await io.json(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token={{finnhub}}`)
  if (typeof j?.c !== 'number') throw odd('Finnhub')
  return num(j.c) ? { symbol, name: symbol, price: num(j.c), before: num(j.pc) || null, at: num(j.t) * 1000 || null, line: [], currency: 'USD' } : null
}
async function yahoo(io: Io, symbol: string): Promise<Quote | null> {
  const a = await io.ask(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=15m`)
  if (a.status === 404) return null
  if (a.status > 299) throw new Trouble(a.status === 429 ? 'Yahoo asks for a pause. Pharos tries again later.' : `Yahoo answered ${a.status}.`, a.status === 429 ? 10 * 60e3 : 0)
  const r = JSON.parse(a.text)?.chart?.result?.[0]
  return num(r?.meta?.regularMarketPrice) ? { symbol, name: String(r.meta.shortName ?? symbol), price: num(r.meta.regularMarketPrice), before: num(r.meta.chartPreviousClose ?? r.meta.previousClose) || null, at: num(r.meta.regularMarketTime) * 1000 || null, line: (r.indicators?.quote?.[0]?.close ?? []).map(num).filter(Boolean), currency: String(r.meta.currency ?? 'USD') } : null
}

export default source<MarketData>({
  id: 'markets', name: 'Stocks and crypto', about: 'Prices of the stocks and coins you follow, with the day as a line where there is one.', group: 'Money', icon: 'chart-column', web: true, many: true,
  steps: [{ text: 'Coins need nothing. For stocks in a browser, make a free account at Finnhub and copy the API key.', url: 'https://finnhub.io/register' }],
  note: 'Coins come from Coinbase. Stocks come from Finnhub with your key. Without a key, the desktop app reads Yahoo\'s public charts, which is not an official service and may stop. Prices can be late, so don\'t trade by them.',
  fields: { symbols: { ...text('What to follow', 200, 'NVDA, AAPL, BTC'), first: 'NVDA' }, move: amount('Signal when one moves by', 5, 0, 25, 1, (v) => (v ? `${v}% in a day` : 'Never')) },
  needs: ['symbols'],
  keys: { finnhub: { name: 'Finnhub key', optional: true } },
  hosts: () => ['finnhub.io'],
  every: 60e3,
  async load(io) {
    const names = [...new Set(String(io.set.symbols).toUpperCase().split(/[\s,]+/).filter((s) => /^[A-Z0-9.^=-]{1,15}$/.test(s)))].slice(0, 25)
    if (!names.length) throw new Trouble('Type what to follow, like NVDA or BTC.')
    const isCoin = (s: string) => COINS.test(s) || /-(USD|EUR|GBP)$/.test(s)
    if (!io.has('finnhub') && !io.desktop && names.every((s) => !isCoin(s))) throw new Trouble('A browser needs a free Finnhub key to read stocks. Coins like BTC work without one.')
    const missing: string[] = []
    const all = await Promise.all(names.map(async (s) => {
      if (!isCoin(s) && !io.has('finnhub') && !io.desktop) { missing.push(s); return null }
      const q = await (isCoin(s) ? coin(io, s.includes('-') ? s : `${s}-USD`) : io.has('finnhub') ? finnhub(io, s) : yahoo(io, s))
      if (!q) missing.push(s)
      return q
    }))
    const quotes = all.filter((q): q is Quote => !!q)
    if (!quotes.length) throw new Trouble(`Nothing is known as ${missing.join(', ')}.`)
    return { quotes, missing }
  },
  found: (d) => `Found ${d.quotes.map((q) => q.symbol).join(', ')}${d.missing.length ? `, but not ${d.missing.join(', ')}` : ''}`,
  news: (d, set) => (+set.move! ? d.quotes.flatMap((q) => {
    const c = change(q); if (c === null || !q.at) return []
    const step = Math.floor(Math.abs(c) / +set.move!) * +set.move!
    return step ? [{ id: `${q.symbol}:${new Date(q.at).toDateString()}:${Math.sign(c) * step}`, title: `${q.symbol} is ${c > 0 ? 'up' : 'down'} ${Math.abs(c).toFixed(1)}%`, body: `Now ${q.price.toLocaleString(undefined, { style: 'currency', currency: q.currency })}`, kind: 'money' as const }] : []
  }) : []),
  demo: (now) => {
    const wave = (from: number, to: number) => Array.from({ length: 40 }, (_, i) => from + ((to - from) * i) / 39 + Math.sin(i * 0.9) * Math.abs(to - from) * 0.35)
    return { missing: [], quotes: [{ symbol: 'NVDA', name: 'NVIDIA', price: 141.9, before: 138.2, at: now, line: wave(138, 141.9), currency: 'USD' }, { symbol: 'AAPL', name: 'Apple', price: 226.4, before: 228.1, at: now, line: wave(228, 226.4), currency: 'USD' }, { symbol: 'BTC', name: 'BTC-USD', price: 48310, before: 48270, at: now, line: wave(48100, 48310), coin: true, currency: 'USD' }] }
  },
})
