// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { appLink } from '../src/core/applinks'
import { needsApproval, needsDesktop } from '../src/core/actions'
import { importLogs } from '../src/core/tokens/importer'
import { isShow, playsIn, popOut, usePops, widgetOf, type Out } from '../src/popout/pops'
import { listLogs, type Folder } from '../src/engine/logs'
import { useContents } from '../src/store/contents'
import { activePage, stayBy, useLayout } from '../src/store/layout'
import { applyImport, buildExport } from '../src/ui/io'
import type { Step } from '../src/core/types'

describe('links to apps', () => {
  it('knows the ones it was told and nothing else', () => {
    expect(appLink('spotify:')?.app).toBe('Spotify')
    expect(appLink(' vscode://file/home/me/notes.md ')).toEqual({ url: 'vscode://file/home/me/notes.md', app: 'VS Code' })
    for (const bad of ['javascript:alert(1)', 'file:///etc/passwd', 'ms-settings:', 'search-ms:query=x', 'data:text/html,x', 'https://x.dev', 'Spotify', 'constructor:', '__proto__:', 'spotify: && calc', 'C:\\Windows\\notepad.exe', undefined, 5]) expect(appLink(bad), String(bad)).toBeNull()
  })
  it('lets a browser open those, and still asks before the first time', () => {
    const app = (target: string, args?: string): { steps: Step[] } => ({ steps: [{ type: 'app', target, args }] })
    expect(needsDesktop(app('discord:'))).toBe(false)
    expect(needsDesktop(app('notepad'))).toBe(true)
    expect(needsDesktop(app('spotify:', '--flag'))).toBe(true)
    expect(needsApproval(app('discord:'))).toBe(true)
  })
})

describe('a followed folder of logs', () => {
  const file = (name: string, text = '{}') => ({ kind: 'file' as const, name, getFile: async () => new File([text], name) })
  const dir = (name: string, ...list: unknown[]): Folder => ({ kind: 'directory', name, values: async function* () { yield* list as never[] }, queryPermission: async () => 'granted', requestPermission: async () => 'granted' })
  it('finds the logs however deep, with their place in the folder', async () => {
    const found = await listLogs(dir('.claude', file('settings.json'), file('a.png'), dir('projects', dir('-home-me-app', file('one.jsonl'), file('gone.jsonl'))), dir('node_modules', file('x.jsonl')), dir('sessions', file('rollout.jsonl.zst'), file('usage.json'))))
    expect(found.map((f) => f.path)).toEqual(['.claude/projects/-home-me-app/one.jsonl', '.claude/projects/-home-me-app/gone.jsonl', '.claude/sessions/rollout.jsonl.zst', '.claude/sessions/usage.json'])
  })
  it('leaves out a file that is gone by the time it is read', async () => {
    const gone = { ...file('gone.jsonl'), getFile: async () => { throw new Error('NotFoundError') } }
    expect(await listLogs(dir('logs', gone, file('here.jsonl')))).toHaveLength(1)
  })
  it('counts files the same with their path next to them', async () => {
    const row = JSON.stringify({ type: 'assistant', sessionId: 's', requestId: 'r', timestamp: '2026-12-01T10:00:00Z', message: { id: 'm', model: 'claude-opus-5-6', usage: { input_tokens: 5, output_tokens: 7 } } })
    const f = new File([`${row}\n`], 'one.jsonl')
    const [plain, placed] = await Promise.all([importLogs([f]), importLogs([{ file: f, path: '.claude/projects/-home-me-app/one.jsonl' }])])
    expect(placed.replies).toBe(1)
    expect(placed.replies).toBe(plain.replies)
  })
})

describe('a file of settings', () => {
  it('brings the modes along, with ids of its own and nothing it does not know', async () => {
    useContents.setState({ by: {} })
    useContents.getState().add('island', { id: 'w1', type: 'tasks', size: 'l' })
    const file = JSON.parse(JSON.stringify(buildExport(true).file))
    expect(Object.keys(file.modes)).toEqual(['island'])
    file.modes.island.push({ id: 'x', type: 'madeUp', size: 'm' })
    useContents.setState({ by: {} })
    await applyImport(file)
    const now = useContents.getState().by.island!
    expect(now.at(-1)).toMatchObject({ type: 'tasks', size: 'l' })
    expect(now.some((x) => x.type === 'madeUp')).toBe(false)
  })
})

describe('pop-outs', () => {
  it('only takes what Pharos can show', () => {
    for (const ok of ['w:abc', 'p:page-1', 'm:island', 'buddy', 'x:player']) expect(isShow(ok), ok).toBe(true)
    for (const no of ['', 'w:', 'm:nowhere', 'https://x.dev', `w:${'a'.repeat(200)}`, null, 3]) expect(isShow(no), String(no)).toBe(false)
  })
  it('plays in the newest window that has it, or in the page', () => {
    const out = (who: string, at: number, ...holds: string[]): Out => ({ who, show: `x:${who}`, holds, at })
    expect(playsIn([], 'a', '')).toBe(true)
    const list = [out('new', 2, 'a'), out('old', 1, 'a', 'b')]
    expect([playsIn(list, 'a', ''), playsIn(list, 'a', 'old'), playsIn(list, 'a', 'new')]).toEqual([false, false, true])
    expect([playsIn(list, 'b', 'old'), playsIn(list, 'c', '')]).toEqual([true, true])
  })
})

describe('a widget that pops out of a copy of a layout', () => {
  it('is the one from the page it came from, also for what is set in there', async () => {
    const l = () => useLayout.getState()
    const first = activePage(l()).id
    l().addWidget('webpage', { w: 4, h: 4 })
    const { id } = activePage(l()).items.at(-1)!.widgets[0]!
    l().setWidget(id, { url: 'https://first.example/' })
    const home = l().active
    // A copy as it was made before widgets in one had ids of their own.
    const old = l().profiles.find((p) => p.id === home)!
    const pages = structuredClone(old.pages).map((p, i) => ({ ...p, id: `copy-${i}` }))
    useLayout.setState((s) => ({ profiles: [...s.profiles, { ...old, id: 'copy', pages, page: pages.find((_, i) => old.pages[i]!.id === old.page)!.id }], active: 'copy' }))
    const copy = activePage(l()).id
    l().setWidget(id, { url: 'https://copy.example/' })
    // On a phone it opens on the page itself, which says what it was asked for.
    const mm = window.matchMedia
    window.matchMedia = ((q: string) => ({ ...mm.call(window, q), matches: true })) as typeof mm
    await popOut(`w:${id}`)
    window.matchMedia = mm
    const { here } = usePops.getState()
    expect(here).toBe(`w:${id}@${copy}`); expect(isShow(here)).toBe(true)
    expect(widgetOf(here!.slice(2))).toMatchObject({ page: copy, w: { id, set: { url: 'https://copy.example/' } } })
    // The other layout is open by now, and still the one that was popped out is the one that changes.
    l().setProfile(home); stayBy(copy)
    l().setWidget(id, { url: 'https://new.example/' }); stayBy(undefined)
    expect(widgetOf(`${id}@${copy}`)!.w.set).toEqual({ url: 'https://new.example/' })
    expect(widgetOf(`${id}@${first}`)!.w.set).toEqual({ url: 'https://first.example/' })
    // By the name from before there is still something to show.
    expect(widgetOf(id)!.w.id).toBe(id)
    // Taken out of the copy, it is gone. The one on the other page has the same id and is not it.
    l().setProfile('copy'); l().removeWidget(activePage(l()).items.find((x) => x.widgets.some((w) => w.id === id))!.id, id)
    expect(widgetOf(`${id}@${copy}`)).toBeUndefined(); expect(widgetOf(`${id}@gone`)).toBeUndefined(); expect(widgetOf(`${id}@${first}`)).toBeDefined()
    // And nothing done in the window it was in goes to that one.
    stayBy(copy); l().setWidget(id, { url: 'https://late.example/' }); stayBy(undefined)
    expect(widgetOf(`${id}@${first}`)!.w.set).toEqual({ url: 'https://first.example/' })
  })
})
