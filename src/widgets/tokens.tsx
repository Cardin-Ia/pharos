import { recordActivity } from '../store/activity'
import { FolderSync, Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { localDay } from '../core/tokens/collector'
import { cleanPrice, DEFAULT_PRICES, indexPrices, mergePrices, priceKey, PRICE_SOURCES, PRICES_CHECKED, withoutPrice, type ModelId, type Price, type Rates } from '../core/tokens/pricing'
import { budgetStart, budgetStep, filterBuckets, futureTokens, groupBy, rangeStart, series, totals, unknownModels, worth, type Range, type SeriesPoint, type Totals } from '../core/tokens/report'
import { withCloud } from '../core/tokens/cloud'
import type { Provider, UsageBucket } from '../core/tokens/types'
import { refresh, reports, useFeed } from '../engine/feeds'
import { addFolder, canFollow, forgetFolders, readFolders, readLogs, useFolders } from '../engine/logs'
import { caps, platform } from '../platform'
import { isDemo } from '../platform/storage'
import { useBulk } from '../store/data'
import { useSettings } from '../store/settings'
import { confirmBox, openSettings, toast, ui, useUi } from '../store/ui'
import { Button, chartKeys, compact, cx, DesktopBadge, Dialog, Empty, money, pickFile, Row, Segmented, Slider, Switch, useNow } from '../ui/kit'

/** The order never changes, so a color always means the same tool. */
export const PROVIDERS: { id: Provider; name: string; company: string; swatch: string }[] = [
  { id: 'claude', name: 'Claude', company: 'Claude', swatch: 's1' }, { id: 'codex', name: 'Codex', company: 'OpenAI', swatch: 's2' },
  { id: 'gemini', name: 'Gemini', company: 'Gemini', swatch: 's3' }, { id: 'grok', name: 'Grok', company: 'Grok', swatch: 's4' },
]
import { CloudSessions, takeCloud } from './cloud'
import { useOptions } from './options'

const modelLabel = (m: ModelId) => `${PROVIDERS.find((p) => p.id === m.provider)!.name} · ${m.id}`
const swatchOf = (p: Provider) => PROVIDERS.find((x) => x.id === p)!.swatch
type Split = Record<Provider, Totals>
const seen = (buckets: UsageBucket[]) => PROVIDERS.filter((p) => buckets.some((b) => b.provider === p.id))

export function useUsage() {
  const feed = useFeed('tokens')
  const imported = useBulk((s) => s.imported)
  const cloud = useBulk((s) => s.cloud)
  const custom = useSettings((s) => s.prices)
  const codexFast = useSettings((s) => s.codexFast)
  const prices = useMemo(() => indexPrices(mergePrices(custom), codexFast), [custom, codexFast])
  const local = caps.logs || isDemo || import.meta.env.MODE === 'mirror'
  // Every total depends on which day it is, so a new one starts at midnight on its own.
  const today = localDay(useNow(30e3))
  const own = local ? feed.data?.buckets : imported?.buckets
  const buckets = useMemo(() => withCloud(own, isDemo ? undefined : cloud), [own, cloud])
  return { buckets, feed, imported, prices, local, today }
}

/** Dollars, or the words that are true when a dollar figure would not be. */
function Cost({ t, none = 'No data' }: { t: Totals; none?: string }) {
  const w = worth(t)
  if (w === 'none') return <em className="nil">{none}</em>
  if (w === 'unknown') return <em className="flag">No price</em>
  return <>{money(t.cost)}{w === 'partial' && <sup title="Some models have no price, so the real figure is higher">+</sup>}</>
}
const costWords = (t: Totals) => ({ none: 'no use', unknown: 'no price', partial: `${money(t.cost)} or more`, full: money(t.cost) })[worth(t)]

/** Reads log files picked by hand. They are parsed on this device and only the daily totals are kept. */
async function addLogs(say: (text: string | null) => void, stop: AbortSignal) {
  const picked = await pickFile('.jsonl,.zst,.json', true)
  // The file of a cloud session comes on top. It never takes the place of the logs that are there.
  const files = await takeCloud(picked)
  if (!files.length) return
  try {
    const r = await readLogs(files, (done, name) => say(`Reading ${name}, ${done + 1} of ${files.length}`), stop)
    if (!r) { toast('Stopped. Nothing was changed.'); return }
    const why = r.rejected.map((x) => `${x.name}: ${x.why}`).join('\n')
    if (!r.replies) {
      await confirmBox({ title: 'No usage in those files', body: useBulk.getState().imported ? 'What you added before is still here.' : 'Nothing was added.', code: why || undefined, yes: 'OK' })
      return
    }
    if (r.rejected.length && !(await confirmBox({ title: `${r.rejected.length} of ${files.length} files could not be read`, body: `The other ${r.files} hold ${r.replies.toLocaleString()} replies. ${useBulk.getState().imported ? 'Using them replaces what you added before.' : 'You can use those on their own.'}`, code: why, yes: 'Use those' }))) return
    recordActivity('Log import', `${r.files} files read`)
    useBulk.setState({ imported: { buckets: r.buckets, files: r.files, at: Date.now(), looseGrok: r.unverifiedGrokSessions } })
    toast(`Read ${r.replies.toLocaleString()} ${r.replies === 1 ? 'reply' : 'replies'} from ${r.files} file${r.files === 1 ? '' : 's'}.${r.broken ? ` ${r.broken} row${r.broken === 1 ? ' was' : 's were'} damaged and left out.` : ''}`, 'good')
  } catch (e) { toast((e as Error).message, 'bad') } finally { say(null) }
}
function AddLogs({ link }: { link?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null)
  const job = useRef<AbortController | null>(null)
  if (busy) return <span className="quiet" role="status">{busy} <button type="button" className="link" onClick={() => job.current?.abort()}>Stop</button></span>
  const go = () => void addLogs(setBusy, (job.current = new AbortController()).signal)
  return link ? <button type="button" className="link" onClick={go}>Add log files</button> : <Button small onClick={go}><Upload size={14} /> Add log files</Button>
}

/** A folder the browser may look in again, so new use shows up by itself. */
function Folders() {
  const { names, asks, busy, trouble } = useFolders()
  if (!canFollow) return null
  if (busy) return <span className="quiet" role="status">{busy}</span>
  if (!names.length) return <Button small onClick={() => void addFolder()}><FolderSync size={14} /> Follow a log folder</Button>
  return (
    <span className="follow">{trouble && <b role="status">{trouble} </b>}Following {names.map((n, i) => <span key={i}>{i > 0 && ', '}<code>{n}</code></span>)}.{' '}
      {asks ? <><b>Your browser wants a yes again.</b> <button type="button" className="link" onClick={() => void readFolders(true)}>Allow and read</button></> : <button type="button" className="link" onClick={() => void readFolders(true)}>Read again</button>}{' '}
      <button type="button" className="link" onClick={() => void addFolder()}>Add a folder</button> <button type="button" className="link" onClick={() => void forgetFolders()}>Stop following</button></span>
  )
}

const NoData = () => {
  const { feed, local } = useUsage()
  if (local && !feed.at) return <div className="loading" role="status" aria-label="Reading logs"><i /><i /><i /></div>
  return local
    ? <Empty title="No data" action={<Button small onClick={() => void refresh('tokens', true)}>Look again</Button>}>{feed.error || 'No logs from Claude Code, Codex, Gemini CLI or Grok Build were found on this computer yet.'}</Empty>
    : <Empty title="No data yet" action={<span className="btn-line"><Folders /><AddLogs /></span>}>{canFollow ? 'Pick the folder where Claude Code, Codex, Gemini CLI or Grok Build keeps its logs, like .claude or .codex in your home folder. Pharos reads it again while it is open. Those folders are hidden, so you may have to show hidden files first.' : 'Pick log files from Claude Code, Codex, Gemini CLI or Grok Build. This browser cannot look in a folder again by itself.'} Everything stays in this browser.</Empty>
}

/** One hue per provider, stacked. Pointer, touch and arrow keys all read a single period. */
function Bars({ points, byProvider, height, axis }: { points: SeriesPoint[]; byProvider: (p: SeriesPoint) => Split; height?: number; axis?: boolean }) {
  const [on, setOn] = useState<number | null>(null)
  const rows = useMemo(() => points.map(byProvider), [points, byProvider])
  const top = Math.max(0, ...points.map((x) => x.totals.cost))
  const max = Math.max(0.01, top)
  const used = points.some((x) => x.totals.tokens > 0)
  const priced = points.some((x) => x.totals.tokens > x.totals.unpricedTokens)
  const nice = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(max))).find((v) => v >= max)!
  const p = on === null ? null : (points[on] ?? null)
  return (
    <div className="bars-wrap">
      <div className="bars" style={{ height }} role="group" aria-roledescription="chart" aria-label={`Estimated API value over ${points.length} periods. ${top ? `Highest ${money(top)}.` : used && priced ? 'All of it is free at your prices.' : used ? 'None of the use has a price.' : 'No use in any of them.'} Arrow keys read each one.`} onPointerLeave={() => setOn(null)} {...chartKeys(points.length, on, setOn)}>
        {axis && <><span className="grid" style={{ bottom: '100%' }}><small>{money(nice)}</small></span><span className="grid" style={{ bottom: '50%' }}><small>{money(nice / 2)}</small></span></>}
        {points.map((x, i) => (
          <span key={x.key} className={cx('bar', on === i && 'on', on !== null && on !== i && 'off')} onPointerEnter={() => setOn(i)} onPointerDown={() => setOn(i)}>
            {[...PROVIDERS].reverse().map((q) => rows[i]![q.id].cost > 0 && <i key={q.id} className={q.swatch} style={{ height: `${(rows[i]![q.id].cost / nice) * 100}%` }} />)}
            {/* Use that has no price still shows up, as a hollow mark instead of a height nobody can know. */}
            {x.totals.unpricedTokens > 0 && <i className="unpriced" />}
          </span>
        ))}
        {p && on !== null && (
          <div className="tip" aria-live="polite" style={{ left: `${((on + 0.5) / points.length) * 100}%`, transform: `translateX(${on > points.length / 2 ? '-100%' : '0'})` }}>
            <b>{p.label}</b>{PROVIDERS.filter((q) => rows[on]![q.id].tokens > 0).map((q) => <span key={q.id}><i className={q.swatch} />{q.name} <em>{costWords(rows[on]![q.id])}</em></span>)}
            {p.totals.tokens > 0 ? <span className="sum">Together <em>{costWords(p.totals)}</em></span> : <span>Nothing used</span>}<small>{compact(p.totals.tokens)} tokens</small>
          </div>
        )}
      </div>
      {axis && <div className="bars-x"><small>{points[0]?.label}</small><small>{points[Math.floor(points.length / 2)]?.label}</small><small>{points.at(-1)?.label}</small></div>}
    </div>
  )
}
const useSplit = (buckets: UsageBucket[], unit: 'day' | 'week' | 'month', count: number, prices: Map<string, Price>, today: string) =>
  useMemo(() => {
    const now = new Date(`${today}T12:00`)
    const all = series(buckets, unit, count, prices, now)
    const each = PROVIDERS.map((q) => series(buckets.filter((b) => b.provider === q.id), unit, count, prices, now))
    const at = new Map(all.map((p, i) => [p.key, Object.fromEntries(PROVIDERS.map((q, n) => [q.id, each[n]![i]!.totals])) as Split]))
    return { points: all, by: (p: SeriesPoint) => at.get(p.key)! }
  }, [buckets, unit, count, prices, today])

const Legend = ({ buckets }: { buckets: UsageBucket[] }) => <div className="legend">{seen(buckets).map((p) => <span key={p.id}><i className={p.swatch} />{p.name}</span>)}</div>

export function Tokens() {
  const { buckets, prices, today } = useUsage()
  const { budget } = useSettings()
  const first = useOptions('tokens').range as Range
  // Another choice here only lasts until the page is opened again. The first one comes from the settings of the widget.
  const [picked, setRange] = useState<{ range: Range; first: Range } | null>(null)
  const range = picked?.first === first ? picked.range : first
  if (!buckets) return <NoData />
  return <TokensSmall {...{ buckets, prices, budget, range, setRange: (r: Range) => setRange({ range: r, first }), today }} />
}
type BudgetSet = { on: boolean; amount: number; period: 'week' | 'month' }
function BudgetBar({ buckets, prices, budget, today }: { buckets: UsageBucket[]; prices: Map<string, Price>; budget: BudgetSet; today: string }) {
  const t = totals(filterBuckets(buckets, budgetStart(budget.period, new Date(`${today}T12:00`)), today), prices)
  const text = `${costWords(t)} of ${money(budget.amount)} this ${budget.period}`
  return <div className="budget" data-step={budgetStep(t.cost, budget.amount)} role="meter" aria-label="Token budget" aria-valuemin={0} aria-valuemax={budget.amount} aria-valuenow={Math.min(t.cost, budget.amount)} aria-valuetext={text} title={text}><i style={{ width: `${Math.min(100, (t.cost / budget.amount) * 100)}%` }} /></div>
}
function TokensSmall({ buckets, prices, budget, range, setRange, today }: { buckets: UsageBucket[]; prices: Map<string, Price>; budget: BudgetSet; range: Range; setRange: (r: Range) => void; today: string }) {
  const t = totals(filterBuckets(buckets, rangeStart(range, new Date(`${today}T12:00`)), today), prices)
  const { points, by } = useSplit(buckets, 'day', 30, prices, today)
  return (
    <div className="tok">
      <div className="tok-head">
        <div className="tok-num"><b><Cost t={t} none="Nothing yet" /></b><small>Estimated API value</small></div>
        <Segmented label="Range" value={range} set={setRange} options={[{ id: 'day', name: 'Today' }, { id: 'week', name: '7 days' }, { id: 'month', name: 'Month' }]} />
      </div>
      <div className="tok-chart"><Bars points={points} byProvider={by} /></div>
      <div className="tok-foot">
        <Legend buckets={buckets} />
        <span className="tok-kinds"><em>{compact(t.input)}</em> in <em>{compact(t.output)}</em> out <em>{compact(t.cacheRead + t.cacheWrite)}</em> cached</span>
        <button type="button" className="link" onClick={() => ui({ sheet: 'tokens' })}>Details</button>
      </div>
      {budget.on && <BudgetBar {...{ buckets, prices, budget, today }} />}
    </div>
  )
}

export function TokenSheet() {
  const open = useUi((s) => s.sheet === 'tokens')
  if (!open) return null
  return <Dialog open onClose={() => ui({ sheet: 'none' })} title="Token log" className="wide"><TokenLog /></Dialog>
}

function TokenLog() {
  const { buckets, prices, feed, imported, local, today } = useUsage()
  const s = useSettings()
  const following = useFolders((s) => s.names.length > 0)
  const [range, setRange] = useState<Range>('month')
  const [who, setWho] = useState<'all' | Provider>('all')
  const [every, setEvery] = useState(false)
  const [unit, setUnit] = useState<'day' | 'week' | 'month'>('day')
  const [tab, setTab] = useState<'use' | 'cloud' | 'prices' | 'official'>('use')
  const view = useMemo(() => (buckets ?? []).filter((b) => who === 'all' || b.provider === who), [buckets, who])
  const inRange = useMemo(() => filterBuckets(view, rangeStart(range, new Date(`${today}T12:00`)), today), [view, range, today])
  const t = totals(inRange, prices)
  const { points, by } = useSplit(view, unit, unit === 'day' ? 30 : 12, prices, today)
  const everyone = useMemo(() => filterBuckets(buckets ?? [], rangeStart(range, new Date(`${today}T12:00`)), today), [buckets, range, today])
  const most = Math.max(0, ...PROVIDERS.map((p) => totals(everyone.filter((b) => b.provider === p.id), prices).cost))
  const missing = unknownModels(buckets ?? [], prices)
  const later = futureTokens(buckets ?? [], today)
  const tools = seen(buckets ?? [])
  const codex = tools.some((p) => p.id === 'codex')
  return (
    <div className="toklog" data-tab={tab}>
      <Segmented label="Section" value={tab} set={setTab} options={[{ id: 'use', name: 'Usage' }, { id: 'cloud', name: 'Cloud' }, { id: 'prices', name: 'Prices' }, { id: 'official', name: 'Official figures' }]} />
      {tab === 'use' && (!buckets ? <NoData /> : (
        <>
          <div className="ledger-top">
            <Segmented label="Range" value={range} set={setRange} options={[{ id: 'day', name: 'Today' }, { id: 'week', name: '7 days' }, { id: 'month', name: 'This month' }, { id: 'all', name: 'All time' }]} />
            <b className="ledger-sum"><Cost t={t} none="Nothing used" /></b>
            <p>{t.tokens ? <><em title={t.tokens.toLocaleString()}>{compact(t.tokens)} tokens</em> over {t.requests.toLocaleString()} {t.requests === 1 ? 'reply' : 'replies'}{who !== 'all' && ` from ${PROVIDERS.find((p) => p.id === who)!.name}`}. {t.billed > 0 && t.billed >= t.cost ? 'xAI reported this charge.' : 'What it would cost through the API.'}</> : 'No tokens in this range.'}</p>
            {t.tokens > 0 && <dl className="kinds">{([['Input', t.input], ['Output', t.output], ['Read from cache', t.cacheRead], ['Written to cache', t.cacheWrite]] as const).map(([k, v]) => <div key={k} title={v.toLocaleString()}><dt>{k}</dt><dd>{compact(v)}</dd></div>)}</dl>}
          </div>
          {/* The list of tools is the legend, the filter and the breakdown in one. */}
          <ul className="tools" aria-label="By tool">
            {PROVIDERS.map((p) => {
              const x = totals(everyone.filter((b) => b.provider === p.id), prices)
              const any = tools.some((q) => q.id === p.id)
              return (
                <li key={p.id}><button type="button" aria-pressed={who === p.id} disabled={!any} data-off={who !== 'all' && who !== p.id ? '' : undefined} onClick={() => setWho(who === p.id ? 'all' : p.id)}>
                  <span>{p.name}</span>
                  <i className="track"><i className={p.swatch} style={{ width: `${(x.cost / Math.max(0.01, most)) * 100}%` }} /></i>
                  <small>{x.tokens ? `${compact(x.tokens)} tokens` : any ? 'Not in this range' : 'No data'}</small>
                  <b>{x.tokens ? <Cost t={x} /> : ''}</b>
                </button></li>
              )
            })}
          </ul>
          {missing.length > 0 && (who === 'all' || t.unpricedTokens > 0) && <p className="warn"><b>No price for {missing.filter((m) => who === 'all' || m.provider === who).map(modelLabel).join(', ')}.</b> {t.unpricedTokens ? `${compact(t.unpricedTokens)} tokens in this range are not counted in the dollar figure.` : 'None of that use falls in this range.'} <button type="button" className="link" onClick={() => setTab('prices')}>Add a price</button></p>}
          {later > 0 && <p className="warn">{compact(later)} tokens are dated after today and left out. A clock was probably wrong when they were logged.</p>}
          <div className="chart-head"><h3>Over time</h3><Segmented label="Group by" value={unit} set={setUnit} options={[{ id: 'day', name: 'Days' }, { id: 'week', name: 'Weeks' }, { id: 'month', name: 'Months' }]} /></div>
          <Bars points={points} byProvider={by} height={180} axis />
          <details className="as-table"><summary>See the chart as a table</summary><div className="scroll-x"><table className="data">
            <thead><tr><th>{unit === 'day' ? 'Day' : unit === 'week' ? 'Week of' : 'Month'}</th>{tools.map((p) => <th key={p.id}>{p.name}</th>)}<th>Together</th><th>Tokens</th></tr></thead>
            <tbody>{[...points].reverse().map((p) => <tr key={p.key}><td>{p.label}</td>{tools.map((q) => <td key={q.id}><Cost t={by(p)[q.id]} none="None" /></td>)}<td><Cost t={p.totals} none="None" /></td><td>{p.totals.tokens.toLocaleString()}</td></tr>)}</tbody>
          </table></div></details>
          <div className="two">
            {(['model', 'project'] as const).map((dim) => {
              const rows = groupBy(inRange, dim, prices)
              return (
                <table key={dim} className="data by">
                  <thead><tr><th>{dim === 'model' ? 'Model' : 'Project'}</th><th>In</th><th>Out</th><th>Cached</th><th>Total</th><th>Value</th></tr></thead>
                  <tbody>{rows.slice(0, every ? undefined : 30).map((g) => <tr key={g.key}><td title={g.name}>{dim === 'model' && <i className={cx('dot', swatchOf(g.provider))} title={PROVIDERS.find((p) => p.id === g.provider)!.name} />}{g.name}<small className="both">{compact(g.input)} in, {compact(g.output)} out</small></td><td>{compact(g.input)}</td><td>{compact(g.output)}</td><td>{compact(g.cacheRead + g.cacheWrite)}</td><td>{compact(g.tokens)}</td><td><Cost t={g} /></td></tr>)}
                    {rows.length > 30 && <tr><td colSpan={6} className="quiet"><button type="button" className="link" onClick={() => setEvery(!every)}>{every ? 'Show fewer' : `Show ${rows.length - 30} more`}</button></td></tr>}
                    {!inRange.length && <tr><td colSpan={6} className="quiet">Nothing in this range.</td></tr>}</tbody>
                </table>
              )
            })}
          </div>
          <div className="budget-set">
            <Switch on={s.budget.on} set={(on) => s.set({ budget: { ...s.budget, on } })} label="Budget" /><b>Budget</b>
            <Slider label="Budget in dollars" min={5} max={1000} step={5} value={s.budget.amount} show={(v) => `$${v}`} set={(amount) => s.set({ budget: { ...s.budget, amount } })} />
            <Segmented label="Budget period" value={s.budget.period} set={(period) => s.set({ budget: { ...s.budget, period } })} options={[{ id: 'week', name: 'A week' }, { id: 'month', name: 'A month' }]} />
            <small className="quiet">Alerts at 50, 80 and 100%. Weeks start on Monday.</small>
          </div>
          {codex && <Row title="My Codex runs in the fast tier" hint="Codex logs do not say how fast a request ran or how long it was cached. Pharos assumes the standard tier and 30 minute cache writes. Turn this on to use fast prices for all of it."><Switch label="My Codex runs in the fast tier" on={s.codexFast} set={(codexFast) => s.set({ codexFast })} /></Row>}
          {t.billed > 0 && <p className="fine">{money(t.billed)} of this is what xAI wrote in the Grok logs as the charge. The rest is worked out from tokens and list prices.</p>}
          {t.grokEstimated && <p className="fine">Some Grok entries carry no charge and group several requests together. Long prompts cost double and cannot be told apart there, so the real figure may be higher.</p>}
          {!local && !!imported?.looseGrok && <p className="warn">{imported.looseGrok} Grok file{imported.looseGrok === 1 ? '' : 's'} came without the session's summary.json, so work done by helper agents may be counted twice. Add the whole session folder's files to be sure.</p>}
          <p className="fine">Tokens times list price. A subscription is not billed per token, so this is what the same use would cost through the API.{' '}
            {isDemo ? 'These numbers are demo data.' : local && feed.data ? `Read ${feed.data.files} log files and skipped ${feed.data.duplicates.toLocaleString()} repeated entries.` : imported && `From ${imported.files} file${imported.files === 1 ? '' : 's'} added ${new Date(imported.at).toLocaleDateString()}. ${following ? '' : 'Adding files again replaces these.'}`}
            {!local && <> {!following && <AddLogs link />} <button type="button" className="link" onClick={async () => { if (await confirmBox({ title: 'Remove this usage?', body: 'The totals go. Your log files are not touched.', yes: 'Remove', danger: true })) { await forgetFolders(); useBulk.setState({ imported: null }) } }}>Remove</button></>}</p>
          {!local && <p className="fine"><Folders /></p>}
          {local && !isDemo && feed.data && <ul className="roots">{feed.data.roots.map((r) => <li key={r.path}><code>{r.path}</code> {r.found ? `${r.files} files` : 'not found'}</li>)}{feed.data.errors.map((e) => <li key={e} className="warn">{e}</li>)}</ul>}
        </>
      ))}
      {tab === 'prices' && <Prices missing={missing} />}
      {tab === 'cloud' && (isDemo ? <p className="quiet">The demo shows made-up data. Leave it to add your own sessions.</p> : <CloudSessions />)}
      {tab === 'official' && <Official />}
    </div>
  )
}

const RATES: [keyof Rates, string, string][] = [['input', 'Input', 'Input'], ['output', 'Output', 'Output'], ['cacheRead', 'Cache read', 'Cache read'], ['cacheWriteShort', 'Write, 5 min', 'Write, 30 min'], ['cacheWriteLong', 'Write, 1 hour', 'Write, 12 hours']]

const ratesOf = (who: Provider) => (who === 'gemini' || who === 'grok' ? RATES.slice(0, 3) : RATES)

/** Every rate has to be there before a price is saved. Until then the model stays marked as having none. */
function NewPrice({ id, provider, done }: ModelId & { done: () => void }) {
  const { prices, set } = useSettings()
  const [name, setName] = useState(id)
  const [who, setWho] = useState<Provider>(provider)
  const [v, setV] = useState<Partial<Record<keyof Rates, string>>>({})
  const needs = ratesOf(who)
  const num = (k: keyof Rates) => (v[k]?.trim() ? Number(v[k]) : NaN)
  // Gemini and Grok do not charge for writing to the cache by the token, so those follow the input price.
  const p = cleanPrice({ id: name, provider: who, ...Object.fromEntries(RATES.map(([k]) => [k, num(needs.some(([x]) => x === k) ? k : 'input')])) })
  return (
    <form className="new-price" onSubmit={(e) => { e.preventDefault(); if (!p) return; set({ prices: [...withoutPrice(prices, p), p] }); toast(`${p.id} now has a price.`, 'good'); done() }}>
      <label className="f"><span>Model, as it is named in the log</span><input autoFocus={!id} value={name} maxLength={80} spellCheck={false} onChange={(e) => setName(e.target.value)} /></label>
      <Segmented label="Provider" value={who} set={setWho} options={PROVIDERS.map((q) => ({ id: q.id, name: q.company }))} />
      <div className="rate-line">{needs.map(([k, a, b], i) => <label key={k} className="f"><span>{who === 'claude' ? a : b}</span><input type="number" min={0} step="any" inputMode="decimal" autoFocus={!!id && i === 0} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>)}</div>
      <div className="btn-line"><Button small tone="main" type="submit" disabled={!p}>Save price</Button><Button small onClick={done}>Cancel</Button>{!p && <small className="quiet">Fill in all {needs.length === 5 ? 'five' : 'three'}, in dollars per million tokens. Use 0 only if it really is free.</small>}</div>
    </form>
  )
}

function Prices({ missing }: { missing: ModelId[] }) {
  const { prices: custom, set } = useSettings()
  const [adding, setAdding] = useState<string | null>(null)
  const today = localDay(useNow(30e3))
  const [show, setShow] = useState<Provider>('claude')
  const all = mergePrices(custom)
  const put = (p: Price) => { const c = cleanPrice(p); if (c) set({ prices: [...withoutPrice(custom, c), c] }); return !!c }
  const cell = (p: Price, k: keyof Rates, name: string, long?: boolean) => {
    const now = long ? p.long![k] : p[k]
    return (
      <td key={k}><input type="number" min={0} step="any" aria-label={`${p.id}${long ? ', long prompts' : ''}, ${name}`} defaultValue={now} key={now} onBlur={(e) => {
        const v = e.target.value.trim() ? Number(e.target.value) : NaN
        if (v === now) return
        if (!(v >= 0) || !put(long ? { ...p, long: { ...p.long!, [k]: v } } : { ...p, [k]: v })) { e.target.value = String(now); toast('A price has to be a number, zero or more.', 'bad') }
      }} /></td>
    )
  }
  return (
    <>
      <p className="fine">US dollars per million tokens. Checked {new Date(`${PRICES_CHECKED}T12:00`).toLocaleDateString(undefined, { dateStyle: 'long' })} against the price pages of {PROVIDERS.map((q, i) => <span key={q.id}>{i === 3 ? ' and ' : i ? ', ' : ''}<a href={PRICE_SOURCES[q.id]} target="_blank" rel="noreferrer">{q.company}</a></span>)}. Some models charge more once a prompt is long, and those have a second line.</p>
      {missing.map((m) => {
        const key = priceKey(m)
        return adding === key ? <NewPrice key={key} {...m} done={() => setAdding(null)} /> : <p className="warn" key={key}><b>{modelLabel(m)}</b> has no price. <Button small onClick={() => setAdding(key)}>Add its price</Button></p>
      })}
      {adding === '' ? <NewPrice id="" provider={show} done={() => setAdding(null)} /> : <div className="filters"><Segmented label="Whose prices" value={show} set={setShow} options={PROVIDERS.map((q) => ({ id: q.id, name: q.company }))} /><Button small onClick={() => setAdding('')}>Add a model</Button></div>}
      {PROVIDERS.filter((q) => q.id === show).map(({ id: who, company }) => (
        <div className="scroll-x" key={who}><table className="data prices">
          <caption className="sr">{company}</caption>
          <thead><tr><th>Model</th>{ratesOf(who).map(([k, a, b]) => <th key={k}>{who === 'claude' ? a : b}</th>)}<th /></tr></thead>
          <tbody>{all.filter((p) => p.provider === who).sort((a, b) => Number(!!b.custom) - Number(!!a.custom)).flatMap((p) => [
            <tr key={priceKey(p)} className={cx(p.custom && 'custom')}><td>{p.id}{p.change && !p.custom && <small className="quiet"> {today < p.change.day ? `changes to ${p.change.rates.input} in, ${p.change.rates.output} out` : `now ${p.change.rates.input} in, ${p.change.rates.output} out`} {today < p.change.day ? 'on' : 'since'} {new Date(`${p.change.day}T12:00`).toLocaleDateString()}</small>}</td>{ratesOf(who).map(([k, a, b]) => cell(p, k, who === 'claude' ? a : b))}<td>{p.custom && <button type="button" className="link" onClick={() => set({ prices: withoutPrice(custom, p) })}>{DEFAULT_PRICES.some((d) => priceKey(d) === priceKey(p)) ? 'Reset' : 'Remove'}</button>}</td></tr>,
            ...(p.long ? [<tr key={`long:${priceKey(p)}`} className={cx('long', p.custom && 'custom')}><td>{who === 'grok' ? '' : 'over '}{p.longOver! / 1000}K{who === 'grok' ? ' and up' : ''}</td>{ratesOf(who).map(([k, a, b]) => cell(p, k, who === 'claude' ? a : b, true))}<td /></tr>] : []),
          ])}</tbody>
        </table></div>
      ))}
    </>
  )
}

function Official() {
  const claude = useFeed('officialClaude')
  const codex = useFeed('officialCodex')
  const grok = useFeed('officialGrok')
  return (
    <div className="two">
      {([['Anthropic', claude, 'officialClaude'], ['OpenAI', codex, 'officialCodex'], ['xAI', grok, 'officialGrok']] as const).map(([name, f, k]) => (
        <section key={name} className="official"><h3>{name} {!reports(k) && <DesktopBadge why={`${name} does not let a browser ask for this. The desktop app can.`} />}</h3>
          {!reports(k) ? <p>{name} does not let a browser ask for these figures. The desktop app can, with an organization key.</p> : f.busy && !f.data ? <p className="quiet">Asking {name}</p> : f.data ? (
            f.data.cost.length || f.data.buckets.length ? <>
              {f.data.cost.length ? <><b className="big">{money(f.data.cost.reduce((a, c) => a + c.usd, 0))}</b><small> {f.data.limitReached ? 'or more, billed in the last 30 days' : 'billed in the last 30 days'}</small></> : <b>No cost figures from {name}.</b>}
              {f.data.limitReached && <p className="warn">{name} cut this report short, so the figure is not complete.</p>}
              <p className="quiet">{name === 'xAI' ? 'xAI reports dollars only, no tokens' : <>{compact(f.data.buckets.reduce((a, b) => a + b.input + b.output + b.cacheRead + b.cacheWriteShort + b.cacheWriteLong, 0))} tokens reported</>}{f.data.refreshedAt && `, updated ${new Date(f.data.refreshedAt).toLocaleString()}`}</p>
            </> : <p><b>No data.</b> {name} reports no API use in the last 30 days.</p>
          ) : f.error ? <p><b>No data.</b> {f.error} <button type="button" className="link" onClick={() => void refresh(k, true)}>Try again</button></p>
            : <p>{name === 'xAI' ? 'Needs a management key and your team ID.' : 'Needs an organization admin key. Personal accounts without an organization cannot create one.'} <button type="button" className="link" onClick={() => openSettings('connections')}>Add a key</button></p>}
          <button type="button" className="link" onClick={() => platform.openUrl({ Anthropic: 'https://platform.claude.com/', OpenAI: 'https://platform.openai.com/usage', xAI: 'https://console.x.ai/' }[name])}>Open their dashboard</button>
        </section>
      ))}
      <section className="official"><h3>Google</h3><p><b>No data.</b> Google has no way to ask a Gemini key for past use, so Pharos can only count what Gemini CLI logs on this computer.</p><button type="button" className="link" onClick={() => platform.openUrl('https://aistudio.google.com/usage')}>Open their dashboard</button></section>
    </div>
  )
}
