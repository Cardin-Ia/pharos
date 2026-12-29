import { Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { parseClaudeText } from '../core/tokens/claude'
import { parseCodexText, sniffProvider } from '../core/tokens/codex'
import { UsageCollector } from '../core/tokens/collector'
import { DEFAULT_PRICES, indexPrices, mergePrices, PRICE_SOURCES, PRICES_CHECKED, type Price } from '../core/tokens/pricing'
import { budgetStep, filterBuckets, groupBy, rangeStart, series, totals, unknownModels, type Range, type SeriesPoint } from '../core/tokens/report'
import type { UsageBucket } from '../core/tokens/types'
import { refresh, useFeed } from '../engine/feeds'
import { caps, platform } from '../platform'
import { isDemo } from '../platform/storage'
import { useData } from '../store/data'
import { useSettings } from '../store/settings'
import { openSettings, toast, ui, useUi } from '../store/ui'
import { Button, compact, cx, DesktopBadge, Dialog, Empty, money, pickFile, Segmented, Slider, Switch } from '../ui/kit'

export function useUsage() {
  const feed = useFeed('tokens')
  const imported = useData((s) => s.imported)
  const custom = useSettings((s) => s.prices)
  const prices = useMemo(() => indexPrices(mergePrices(custom)), [custom])
  const local = caps.logs || isDemo
  return { buckets: local ? (feed.data?.buckets ?? null) : (imported?.buckets ?? null), feed, imported, prices, local }
}

/** Reads log files picked by hand. They are parsed on this device and only the daily totals are kept. */
async function importLogs() {
  const files = await pickFile('.jsonl,.zst,.json', true)
  if (!files.length) return
  const all = new UsageCollector()
  let ok = 0
  for (const f of files) {
    try {
      let text: string
      if (f.name.endsWith('.zst')) {
        const { decompress } = await import('fzstd')
        text = new TextDecoder().decode(decompress(new Uint8Array(await f.arrayBuffer())))
      } else text = await f.text()
      const kind = sniffProvider(text)
      if (!kind) continue
      all.addAll(kind === 'claude' ? parseClaudeText(text, f.name) : parseCodexText(text, f.name))
      ok++
    } catch { /* counted below */ }
  }
  if (!all.size) { toast('No usage was found in those files.', 'bad'); return }
  useData.getState().put({ imported: { buckets: all.buckets(), files: ok, at: Date.now() } })
  toast(`Read ${all.size} replies from ${ok} file${ok === 1 ? '' : 's'}${ok < files.length ? `. ${files.length - ok} could not be read` : ''}.`, 'good')
}

const NoData = () => {
  const { feed, local } = useUsage()
  if (local && !feed.at) return <div className="loading" role="status" aria-label="Reading logs"><i /><i /><i /></div>
  return local
    ? <Empty title="No data" action={<Button small onClick={() => void refresh('tokens', true)}>Look again</Button>}>{feed.error || 'No Claude Code or Codex logs were found on this computer yet.'}</Empty>
    : <Empty title="No data yet" action={<Button small onClick={() => void importLogs()}><Upload size={14} /> Add log files</Button>}>Pick your Claude Code or Codex .jsonl files. They stay in this browser. The desktop app reads them by itself.</Empty>
}

/** One hue per provider, stacked, with a hover readout. */
function Bars({ points, byProvider, height = 100, axis }: { points: SeriesPoint[]; byProvider: (p: SeriesPoint) => { claude: number; codex: number }; height?: number; axis?: boolean }) {
  const [on, setOn] = useState<number | null>(null)
  const rows = useMemo(() => points.map(byProvider), [points, byProvider])
  const max = Math.max(0.01, ...rows.map((r) => r.claude + r.codex))
  const nice = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(max))).find((v) => v >= max)!
  const p = on === null ? null : points[on]!
  return (
    <div className="bars-wrap">
      <div className="bars" style={{ height }} role="img" aria-label={`Estimated API value for ${points.length} periods, highest ${money(max)}`} onPointerLeave={() => setOn(null)}>
        {axis && <><span className="grid" style={{ bottom: '100%' }}><small>{money(nice)}</small></span><span className="grid" style={{ bottom: '50%' }}><small>{money(nice / 2)}</small></span></>}
        {points.map((x, i) => (
          <span key={x.key} className={cx('bar', on === i && 'on', on !== null && on !== i && 'off')} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}>
            {rows[i]!.codex > 0 && <i className="s2" style={{ height: `${(rows[i]!.codex / nice) * 100}%` }} />}
            {rows[i]!.claude > 0 && <i className="s1" style={{ height: `${(rows[i]!.claude / nice) * 100}%` }} />}
          </span>
        ))}
        {p && on !== null && (
          <div className="tip" style={{ left: `${((on + 0.5) / points.length) * 100}%`, transform: `translateX(${on > points.length / 2 ? '-100%' : '0'})` }}>
            <b>{p.label}</b><span><i className="s1" />Claude <em>{money(rows[on]!.claude)}</em></span><span><i className="s2" />Codex <em>{money(rows[on]!.codex)}</em></span><small>{compact(p.totals.tokens)} tokens</small>
          </div>
        )}
      </div>
      {axis && <div className="bars-x"><small>{points[0]?.label}</small><small>{points[Math.floor(points.length / 2)]?.label}</small><small>{points.at(-1)?.label}</small></div>}
    </div>
  )
}
const useSplit = (buckets: UsageBucket[], unit: 'day' | 'week' | 'month', count: number, prices: Map<string, Price>) =>
  useMemo(() => {
    const all = series(buckets, unit, count, prices)
    const c = series(buckets.filter((b) => b.provider === 'claude'), unit, count, prices)
    const x = series(buckets.filter((b) => b.provider === 'codex'), unit, count, prices)
    const at = new Map(all.map((p, i) => [p.key, { claude: c[i]!.totals.cost, codex: x[i]!.totals.cost }]))
    return { points: all, by: (p: SeriesPoint) => at.get(p.key)! }
  }, [buckets, unit, count, prices])

const Legend = () => <div className="legend"><span><i className="s1" />Claude</span><span><i className="s2" />Codex</span></div>

export function Tokens() {
  const { buckets, prices } = useUsage()
  const { budget } = useSettings()
  const [range, setRange] = useState<Range>('day')
  if (!buckets) return <NoData />
  return <TokensSmall {...{ buckets, prices, budget, range, setRange }} />
}
function TokensSmall({ buckets, prices, budget, range, setRange }: { buckets: UsageBucket[]; prices: Map<string, Price>; budget: { on: boolean; amount: number; period: 'week' | 'month' }; range: Range; setRange: (r: Range) => void }) {
  const t = totals(filterBuckets(buckets, rangeStart(range)), prices)
  const { points, by } = useSplit(buckets, 'day', 30, prices)
  const spent = budget.on ? totals(filterBuckets(buckets, rangeStart(budget.period)), prices).cost : 0
  return (
    <div className="tok">
      <div className="tok-head">
        <div className="tok-num"><b>{money(t.cost)}{t.unpricedTokens > 0 && <sup title="Some models have no price yet">+</sup>}</b><small>Estimated API value</small></div>
        <Segmented label="Range" value={range} set={setRange} options={[{ id: 'day', name: 'Today' }, { id: 'week', name: '7 days' }, { id: 'month', name: 'Month' }]} />
      </div>
      <div className="tok-chart"><Bars points={points} byProvider={by} height={undefined as unknown as number} /></div>
      <div className="tok-foot">
        <Legend />
        <span className="tok-kinds"><em>{compact(t.input)}</em> in <em>{compact(t.output)}</em> out <em>{compact(t.cacheRead + t.cacheWrite)}</em> cached</span>
        <button type="button" className="link" onClick={() => ui({ sheet: 'tokens' })}>Details</button>
      </div>
      {budget.on && <div className="budget" data-step={budgetStep(spent, budget.amount)} title={`${money(spent)} of ${money(budget.amount)} this ${budget.period}`}><i style={{ width: `${Math.min(100, (spent / budget.amount) * 100)}%` }} /></div>}
    </div>
  )
}

export function TokenSheet() {
  const open = useUi((s) => s.sheet === 'tokens')
  if (!open) return null
  return <Dialog open onClose={() => ui({ sheet: 'none' })} title="Token log" className="wide"><TokenLog /></Dialog>
}

function TokenLog() {
  const { buckets, prices, feed, imported, local } = useUsage()
  const s = useSettings()
  const [range, setRange] = useState<Range>('month')
  const [who, setWho] = useState<'both' | 'claude' | 'codex'>('both')
  const [unit, setUnit] = useState<'day' | 'week' | 'month'>('day')
  const [tab, setTab] = useState<'use' | 'prices' | 'official'>('use')
  const view = useMemo(() => (buckets ?? []).filter((b) => who === 'both' || b.provider === who), [buckets, who])
  const inRange = useMemo(() => filterBuckets(view, rangeStart(range)), [view, range])
  const t = totals(inRange, prices)
  const { points, by } = useSplit(view, unit, unit === 'day' ? 30 : 12, prices)
  const missing = unknownModels(buckets ?? [], prices)
  return (
    <div className="toklog">
      <Segmented label="Section" value={tab} set={setTab} options={[{ id: 'use', name: 'Usage' }, { id: 'prices', name: 'Prices' }, { id: 'official', name: 'Official figures' }]} />
      {tab === 'use' && (!buckets ? <NoData /> : (
        <>
          <div className="filters">
            <Segmented label="Range" value={range} set={setRange} options={[{ id: 'day', name: 'Today' }, { id: 'week', name: '7 days' }, { id: 'month', name: 'This month' }, { id: 'all', name: 'All' }]} />
            <Segmented label="Provider" value={who} set={setWho} options={[{ id: 'both', name: 'Both' }, { id: 'claude', name: 'Claude' }, { id: 'codex', name: 'Codex' }]} />
          </div>
          <div className="tiles">
            <div className="tile lead"><b>{money(t.cost)}</b><small>Estimated API value</small></div>
            {([['Input', t.input], ['Output', t.output], ['Cache read', t.cacheRead], ['Cache write', t.cacheWrite], ['Replies', t.requests]] as const).map(([k, v]) => <div className="tile" key={k} title={v.toLocaleString()}><b>{compact(v)}</b><small>{k}</small></div>)}
          </div>
          {missing.length > 0 && <p className="warn"><b>No price for {missing.join(', ')}.</b> {compact(t.unpricedTokens)} tokens in this range are not counted in the dollar figure. <button type="button" className="link" onClick={() => setTab('prices')}>Add a price</button></p>}
          <div className="chart-head"><Legend /><Segmented label="Group by" value={unit} set={setUnit} options={[{ id: 'day', name: 'Days' }, { id: 'week', name: 'Weeks' }, { id: 'month', name: 'Months' }]} /></div>
          <Bars points={points} byProvider={by} height={180} axis />
          <div className="two">
            {(['model', 'project'] as const).map((dim) => (
              <table key={dim} className="data">
                <thead><tr><th>{dim === 'model' ? 'Model' : 'Project'}</th><th>In</th><th>Out</th><th>Cached</th><th>Value</th></tr></thead>
                <tbody>{groupBy(inRange, dim, prices).slice(0, 30).map((g) => <tr key={g.name}><td title={g.name}>{g.name}</td><td>{compact(g.input)}</td><td>{compact(g.output)}</td><td>{compact(g.cacheRead + g.cacheWrite)}</td><td>{g.priced ? money(g.cost) : g.cost > 0 ? `${money(g.cost)}+` : <em className="flag">No price</em>}</td></tr>)}
                  {!inRange.length && <tr><td colSpan={5} className="quiet">Nothing in this range.</td></tr>}</tbody>
              </table>
            ))}
          </div>
          <div className="budget-set">
            <Switch on={s.budget.on} set={(on) => s.set({ budget: { ...s.budget, on } })} label="Budget" /><b>Budget</b>
            <Slider label="Budget in dollars" min={5} max={1000} step={5} value={s.budget.amount} show={(v) => `$${v}`} set={(amount) => s.set({ budget: { ...s.budget, amount } })} />
            <Segmented label="Budget period" value={s.budget.period} set={(period) => s.set({ budget: { ...s.budget, period } })} options={[{ id: 'week', name: 'A week' }, { id: 'month', name: 'A month' }]} />
            <small className="quiet">Alerts at 50, 80 and 100%.</small>
          </div>
          <p className="fine">Tokens times list price. A subscription is not billed per token, so this is what the same use would cost through the API.{' '}
            {isDemo ? 'These numbers are demo data.' : local && feed.data ? `Read ${feed.data.files} log files and skipped ${feed.data.duplicates.toLocaleString()} repeated entries.` : imported && `From ${imported.files} files added ${new Date(imported.at).toLocaleDateString()}. Adding files again replaces these.`}
            {!local && <> <button type="button" className="link" onClick={() => void importLogs()}>Add log files</button> <button type="button" className="link" onClick={() => useData.getState().put({ imported: null })}>Remove</button></>}</p>
          {local && !isDemo && feed.data && <ul className="roots">{feed.data.roots.map((r) => <li key={r.path}><code>{r.path}</code> {r.found ? `${r.files} files` : 'not found'}</li>)}</ul>}
        </>
      ))}
      {tab === 'prices' && <Prices missing={missing} />}
      {tab === 'official' && <Official />}
    </div>
  )
}

function Prices({ missing }: { missing: string[] }) {
  const { prices: custom, set } = useSettings()
  const all = mergePrices(custom)
  const put = (p: Price) => set({ prices: [...custom.filter((x) => x.id !== p.id), p] })
  const cell = (p: Price, k: 'input' | 'output' | 'cacheRead' | 'cacheWriteShort' | 'cacheWriteLong') => (
    <td><input type="number" min={0} step="any" aria-label={`${p.id} ${k}`} defaultValue={p[k]} key={`${p.id}${k}${p[k]}`} onBlur={(e) => { const v = +e.target.value; if (e.target.value !== '' && v >= 0 && v !== p[k]) put({ ...p, [k]: v }) }} /></td>
  )
  return (
    <>
      <p className="fine">US dollars per million tokens. Checked {new Date(`${PRICES_CHECKED}T12:00`).toLocaleDateString(undefined, { dateStyle: 'long' })} against the <a href={PRICE_SOURCES.claude} target="_blank" rel="noreferrer">Claude</a> and <a href={PRICE_SOURCES.codex} target="_blank" rel="noreferrer">OpenAI</a> price pages. Models that charge more for long prompts are handled.</p>
      {missing.map((m) => <p className="warn" key={m}><b>{m}</b> has no price. <Button small onClick={() => put({ id: m, provider: m.startsWith('claude') ? 'claude' : 'codex', input: 0, output: 0, cacheRead: 0, cacheWriteShort: 0, cacheWriteLong: 0 })}>Add it</Button></p>)}
      <div className="scroll-x"><table className="data prices">
        <thead><tr><th>Model</th><th>Input</th><th>Output</th><th>Cache read</th><th>Write, 5 min</th><th>Write, 1 hour</th><th /></tr></thead>
        <tbody>{[...all].sort((a, b) => Number(!!b.custom) - Number(!!a.custom)).map((p) => <tr key={p.id} className={cx(p.custom && 'custom')}><td>{p.id}</td>{cell(p, 'input')}{cell(p, 'output')}{cell(p, 'cacheRead')}{cell(p, 'cacheWriteShort')}{cell(p, 'cacheWriteLong')}<td>{p.custom && <button type="button" className="link" onClick={() => set({ prices: custom.filter((x) => x.id !== p.id) })}>{DEFAULT_PRICES.some((d) => d.id === p.id) ? 'Reset' : 'Remove'}</button>}</td></tr>)}</tbody>
      </table></div>
    </>
  )
}

function Official() {
  const claude = useFeed('officialClaude')
  const codex = useFeed('officialCodex')
  if (!caps.usageApi) return <Empty title="Official figures" action={<DesktopBadge />}>With an organization admin key, the desktop app can show what Anthropic or OpenAI report for your account.</Empty>
  return (
    <div className="two">
      {([['Anthropic', claude, 'officialClaude'], ['OpenAI', codex, 'officialCodex']] as const).map(([name, f, k]) => (
        <section key={name} className="official"><h3>{name}</h3>
          {f.busy && !f.data ? <p className="quiet">Asking {name}</p> : f.data ? (
            f.data.cost.length || f.data.buckets.length ? <>
              <b className="big">{money(f.data.cost.reduce((a, c) => a + c.usd, 0))}</b><small> billed in the last 30 days</small>
              <p className="quiet">{compact(f.data.buckets.reduce((a, b) => a + b.input + b.output + b.cacheRead + b.cacheWriteShort + b.cacheWriteLong, 0))} tokens reported{f.data.refreshedAt && `, updated ${new Date(f.data.refreshedAt).toLocaleString()}`}</p>
            </> : <p><b>No data.</b> {name} reports no API use in the last 30 days.</p>
          ) : f.error ? <p><b>No data.</b> {f.error} <button type="button" className="link" onClick={() => void refresh(k, true)}>Try again</button></p>
            : <p>Needs an organization admin key. Personal accounts without an organization cannot create one. <button type="button" className="link" onClick={() => openSettings('connections')}>Add a key</button></p>}
          <button type="button" className="link" onClick={() => platform.openUrl(name === 'Anthropic' ? 'https://platform.claude.com/' : 'https://platform.openai.com/usage')}>Open their dashboard</button>
        </section>
      ))}
    </div>
  )
}
