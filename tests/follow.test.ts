// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { appLink } from '../src/core/applinks'
import { needsApproval, needsDesktop } from '../src/core/actions'
import { importLogs } from '../src/core/tokens/importer'
import { isShow, playsIn, type Out } from '../src/popout/pops'
import { listLogs, type Folder } from '../src/engine/logs'
import { useContents } from '../src/store/contents'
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
    expect(needsApproval({ ...app('discord:'), id: 'a', label: 'a', icon: 'zap', color: '#ffffff' })).toBe(true)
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
