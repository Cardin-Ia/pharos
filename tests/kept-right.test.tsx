// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gather } from '../src/buddies/facts'
import { briefing, wrapUp, type Facts } from '../src/buddies/mind'
import { both } from '../src/core/both'
import { onDay } from '../src/core/classes'
import { countAt } from '../src/core/counts'
import type { Goal } from '../src/core/goals'
import { dayKey, plusDays } from '../src/core/numbers'
import { EMPTY, type Job } from '../src/core/things'
import { alsoDated, checkEveryday } from '../src/engine/everyday'
import { activeProfile, useLayout } from '../src/store/layout'
import { useNotifs } from '../src/store/notifs'
import { settings, useSettings } from '../src/store/settings'
import { change, longer, moveJob, startTimer, unmoveJob, useThings } from '../src/store/things'
import { useUi } from '../src/store/ui'
import { applyImport, buildExport } from '../src/ui/io'
import { Writing } from '../src/widgets/more/views/bits'
import Goals from '../src/widgets/more/views/goals'
import Jobs from '../src/widgets/more/views/jobs'
import Shelf from '../src/widgets/more/views/shelf'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const job = (o: Partial<Job> = {}): Job => ({ id: 'j', company: 'Acme', role: '', stage: 'applied', dates: { applied: '2026-12-01' }, createdAt: 1, ...o })
const roots: Root[] = []
const show = (el: React.ReactNode) => { const box = document.body.appendChild(document.createElement('div')); const r = createRoot(box); roots.push(r); act(() => r.render(el)); return { box, again: (e: React.ReactNode) => act(() => r.render(e)) } }
/** Types the way a person does, so that React hears it. */
const type = (el: Element, v: string) => act(() => { const p = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value')!.set!.call(el, v); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })) })
beforeEach(() => { useThings.setState(EMPTY); useNotifs.setState({ list: [], sent: {}, seen: {} }) })
afterEach(() => { act(() => { for (const r of roots.splice(0)) r.unmount() }); document.body.innerHTML = ''; vi.useRealTimers() })

describe('what is written stays', () => {
  it('two changes to one text both go in', () => {
    expect(both('a b c', 'a X b c', 'a b c Y')).toBe('a X b c Y'); expect(both('one\ntwo', 'one\ntwo!', 'zero\none\ntwo')).toBe('zero\none\ntwo!')
    expect(both('', 'mine', 'theirs')).toBe('theirs\nmine'); expect(both('note', 'note abc', 'note xyz')).toBe('note xyz\nnote abc'); expect(both('a', 'a', 'b')).toBe('b'); expect(both('a', 'b', 'a')).toBe('b')
  })
  it('a note goes where it was typed, also when the widget turns into another one first', () => {
    vi.useFakeTimers(); const kept: Record<string, string> = { a: 'A', b: 'B' }; const box = (id: string) => <Writing key={id} text={kept[id]!} label="Note" hint="" save={(t) => { kept[id] = t }} />
    const v = show(box('a')); type(v.box.querySelector('textarea')!, 'A more'); v.again(box('b')); act(() => { vi.advanceTimersByTime(1000) }); expect(kept).toEqual({ a: 'A more', b: 'B' })
    // The same without a key: the save still belongs to the one it was typed in.
    const bare = (id: string) => <Writing text={kept[id]!} label="Note" hint="" save={(t) => { kept[id] = t }} />
    const w = show(bare('b')); type(w.box.querySelector('textarea')!, 'B more'); w.again(bare('a')); act(() => { vi.advanceTimersByTime(1000) }); expect(kept).toEqual({ a: 'A more', b: 'B more' })
  })
  it('text that comes in from another window while typing is not lost', () => {
    vi.useFakeTimers(); let kept = 'milk'; const box = () => <Writing text={kept} label="Note" hint="" save={(t) => { kept = t }} />
    const v = show(box()); type(v.box.querySelector('textarea')!, 'milk, eggs'); kept = 'bread, milk'; v.again(box()); act(() => { vi.advanceTimersByTime(1000) }); expect(kept).toBe('bread, milk, eggs')
  })
  it('a form that was open for a while only saves what was changed in it', () => {
    const first = job(); useThings.setState({ jobs: [first] }); moveJob('j', 'offer'); change('jobs', first, { ...first, notes: 'Nice people' }, true, 'Acme')
    expect(useThings.getState().jobs[0]).toMatchObject({ stage: 'offer', notes: 'Nice people', dates: { applied: '2026-12-01', offer: dayKey(Date.now()) } })
    change('jobs', first, { ...first, dates: { applied: '2026-12-05' }, role: 'Intern' }, true, 'Acme'); expect(useThings.getState().jobs[0]).toMatchObject({ role: 'Intern', dates: { applied: '2026-12-05', offer: dayKey(Date.now()) } })
    useThings.setState({ jobs: [] }); change('jobs', first, { ...first, notes: 'x' }, true, 'Acme'); expect(useThings.getState().jobs).toEqual([]); expect(useUi.getState().toasts.at(-1)!.text).toMatch(/deleted in the meantime/)
  })
  it('taking a move back leaves no trace, and never undoes a later one', () => {
    const j = job(); useThings.setState({ jobs: [j] }); moveJob('j', 'no'); unmoveJob(j, 'no'); expect(useThings.getState().jobs).toEqual([j]); moveJob('j', 'no'); moveJob('j', 'interview'); unmoveJob(j, 'no'); expect(useThings.getState().jobs[0]!.stage).toBe('interview')
  })
})

describe('files', () => {
  it('bringing in a shelf keeps the pictures that are here', async () => {
    useThings.setState({ clips: [{ id: 't', at: 1, kind: 'text', text: 'old' }, { id: 'p', at: 2, kind: 'picture', name: 'Map', pinned: true }] }); const { file } = buildExport(true)
    await applyImport(JSON.parse(JSON.stringify(file))); expect(useThings.getState().clips.map((c) => c.id)).toEqual(['p', 't'])
  })
  it('a file cannot make a buddy speak, or pick another voice for one that does', async () => {
    const bring = (voice: object) => applyImport({ app: 'pharos', version: 1, settings: { voice } }); useSettings.setState({ voice: { on: false, volume: 0.8, uri: null } }); await bring({ on: true, volume: 0.5, uri: 'far' }); expect(settings().voice.on).toBe(false)
    useSettings.setState({ voice: { on: true, volume: 0.8, uri: 'near' } }); await bring({ on: true, volume: 0.5, uri: 'near' }); expect(settings().voice).toEqual({ on: true, volume: 0.5, uri: 'near' }); await bring({ on: true, volume: 0.5, uri: 'far' }); expect(settings().voice.on).toBe(false)
  })
  it('a private address in a widget stays out, and a public one does not', () => {
    const was = useLayout.getState(); const p = activeProfile(was); const put = (url: string) => useLayout.setState({ profiles: [{ ...p, pages: [{ ...p.pages[0]!, items: [{ ...p.pages[0]!.items[0]!, widgets: [{ id: 'w', type: 'webpage', set: { url } } as never] }] }] }] })
    const out = (url: string) => { put(url); const { file, removed } = buildExport(false); return [removed, JSON.stringify(file).includes(url)] }
    expect(out('https://player.example.com/?access_token=abcdef123456')).toEqual([1, false]); expect(out('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual([0, true]); expect(out('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')).toEqual([0, true]); expect(out('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M?pt=0123456789abcdef')).toEqual([1, false])
    useLayout.setState(was)
  })
})

describe('widgets in use', () => {
  const press = (el: Element, key: string) => act(async () => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); await new Promise((r) => setTimeout(r, 60)) })
  it('an application that is moved with the arrow keys keeps the focus, also in the list', async () => {
    useThings.setState({ jobs: [job()] }); const { box } = show(<Jobs />); const grip = () => box.querySelector<HTMLElement>('[data-grip="j"]')
    expect(grip()).toBeTruthy(); grip()!.focus(); await press(grip()!, 'ArrowDown'); expect(useThings.getState().jobs[0]!.stage).toBe('interview'); expect(grip()).toBeTruthy(); expect(document.activeElement).toBe(grip())
  })
  it('a goal that is counted another way starts from what that way says', () => {
    const now = Date.now(); const g: Goal = { id: 'g', title: 'Pages', target: 100, from: 'hand', span: 'day', since: plusDays(now, -9), step: 1, days: { [dayKey(plusDays(now, -3))]: 10, [dayKey(now)]: 2 } }
    useThings.setState({ goals: [g] }); const { box } = show(<Goals />); act(() => box.querySelector<HTMLElement>('.goal-main')!.click()); const field = (n: RegExp) => [...document.querySelectorAll('label')].find((l) => n.test(l.textContent!))!.querySelector('input, select')! as HTMLInputElement
    expect(field(/^So far/).value).toBe('2'); type(field(/^How often/), 'ever'); expect(field(/^So far/).value).toBe('12'); type(field(/^So far/), '5')
    act(() => { [...document.querySelectorAll('button')].find((b) => /^(Save|Done)/.test(b.textContent!))!.click() }); expect(Object.values(useThings.getState().goals[0]!.days).reduce((a, b) => a + b, 0)).toBe(5)
  })
  it('one shelf takes a paste, the one with the focus', () => {
    const [a, b] = [show(<Shelf />), show(<Shelf />)]; b.box.querySelector<HTMLElement>('.clips')!.focus()
    const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: (t: string) => (t === 'text' ? 'hello' : '') } }); act(() => { b.box.querySelector('.clips')!.dispatchEvent(e) }); expect(useThings.getState().clips).toHaveLength(1); void a
  })
  it('a timer that has run out starts over from the whole time', () => {
    useThings.setState({ timers: [{ id: 't', label: '', total: 60e3, endsAt: Date.now() - 500 }] }); startTimer('t'); expect(useThings.getState().timers[0]!.endsAt! - Date.now()).toBeGreaterThan(59e3)
    useThings.setState({ timers: [{ id: 't', label: '', total: 60e3, endsAt: Date.now() - 120e3 }] }); longer('t', 60e3); expect(useThings.getState().timers[0]!.endsAt! - Date.now()).toBeGreaterThan(59e3)
  })
  it('water in one widget and breaks in another are both minded', () => {
    const was = useLayout.getState(); const p = activeProfile(was); const w = (id: string, what: string) => ({ id, type: 'nudges', set: { what, water: 30, breaks: 30 } }) as never
    useLayout.setState({ profiles: [{ ...p, pages: [{ ...p.pages[0]!, items: [{ ...p.pages[0]!.items[0]!, widgets: [w('a', 'water'), w('b', 'breaks')] }] }] }] }); useSettings.setState({ quiet: { enabled: false, from: 0, to: 0 } })
    const now = Date.now(); const key = Object.keys(localStorage).find((k) => k.endsWith('here')) ?? 'pharos:here'; localStorage.setItem(key, JSON.stringify({ from: now - 40 * 60e3, seen: now })); checkEveryday(now)
    expect(useNotifs.getState().list.map((n) => n.source).sort()).toEqual(['Breaks', 'Water']); useLayout.setState(was)
  })
})

describe('days and hours', () => {
  const inZone = (tz: string, job: () => void) => { const old = process.env.TZ; process.env.TZ = tz; try { job() } finally { if (old === undefined) delete process.env.TZ; else process.env.TZ = old } }
  it('a class in the hour that spring leaves out still has a length', () => inZone('America/New_York', () => {
    const [s] = onDay([{ id: 'c', title: 'Night lab', days: [0], from: 150, to: 195, tint: 0 }], new Date(2026, 2, 8, 12).getTime()); expect((s!.end - s!.start) / 60e3).toBe(45)
  }))
  it('a birthday is the same day in every time zone', () => {
    let c = { at: 0, day: '2027-03-23', allDay: true }; inZone('America/New_York', () => { c = { ...c, at: new Date('2027-03-23T00:00').getTime() } }); inZone('America/Los_Angeles', () => expect(dayKey(countAt(c, Date.now()))).toBe('2027-03-23'))
  })
})

describe('the buddy knows what the briefing widget knows', () => {
  const NOW = new Date(2026, 11, 29, 8).getTime(); const H = 3600e3
  const facts = (o: Partial<Facts> = {}): Facts => ({ now: NOW, tasks: [], deadlines: [], reminders: [], focusLog: [], timer: null, signals: [], quiet: false, h24: true, celsius: true, ...o })
  const ev = (title: string, start: number, end: number) => ({ uid: title, title, start, end, allDay: false, calendar: 'x' })
  const cal = (events: ReturnType<typeof ev>[]) => ({ data: { events, from: NOW - 40 * 86400e3, to: NOW + 40 * 86400e3 }, error: null, okAt: NOW })
  const said = (l: { text: string }[]) => l.map((x) => x.text).join(' ')
  it('classes and applications are part of the day', () => {
    const f = facts({ calendar: cal([]), also: { events: [ev('Compilers', NOW + 2 * H, NOW + 3 * H)], due: [{ title: 'Apply to Acme', at: NOW + 15 * H, day: true, widget: 'jobs' }] } }); expect(said(briefing(f))).toMatch(/Compilers at 10:00.*Due today: Apply to Acme/); expect(said(briefing(f))).not.toMatch(/Nothing/)
    useThings.setState({ jobs: [job({ stage: 'saved', due: dayKey(Date.now()) })] }); expect(gather().also!.due[0]).toMatchObject({ title: 'Apply to Acme', widget: 'jobs' })
  })
  it('something late is not due today as well', () => {
    const t = said(briefing(facts({ deadlines: [{ id: 'd', title: 'Essay', at: NOW - 5 * 60e3, createdAt: 0 }] }))); expect(t).toContain('Overdue: Essay'); expect(t).not.toContain('Due today')
  })
  it('a meeting over midnight goes on, and a reminder means tomorrow is not empty', () => {
    const at = new Date(2026, 11, 30, 0, 30).getTime(); expect(said(briefing(facts({ now: at, calendar: cal([ev('Night shift', at - 2 * H, at + H)]) })))).toContain('On now: Night shift')
    const eve = NOW + 13 * H; const t = said(wrapUp(facts({ now: eve, calendar: cal([]), reminders: [{ id: 'r', title: 'Pills', at: NOW + 25 * H, createdAt: 0 } as never] }))); expect(t).not.toContain('empty'); expect(t).toContain('A reminder tomorrow: Pills at 09:00')
  })
  it('two dates of one application have names of their own', () => {
    useThings.setState({ jobs: [job({ stage: 'saved', due: '2026-12-30', follow: '2026-12-30' })] }); const ids = alsoDated().map((d) => d.id); expect(new Set(ids).size).toBe(2)
  })
})
