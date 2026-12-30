import { describe, expect, it, vi } from 'vitest'
import { createDeckRegistry } from '../electron/deck'
import { cleanAction, cleanDeck, describeStep, fingerprint, needsApproval, needsDesktop, slideMinutes } from '../src/core/actions'
import { fromOutside, mayRun } from '../src/core/rules'
import { savedKeys, splitSecrets } from '../src/core/secrets'
import type { Action, Step } from '../src/core/types'
import { macName, readMac, readWindows } from '../electron/volume'

const OLD = { focus: '2g6kom0v65a', macro: '13jb6s3n4uu' }
const run: Step = { type: 'command', command: 'echo on' }
const back: Step = { type: 'command', command: 'echo off' }
const plain: Action = { id: 'a', label: 'A', icon: 'zap', color: '#ffffff', steps: [run], confirm: false, hotkey: 'F6', phone: true }
const both: Action = { ...plain, shows: { of: 'last' }, off: [back] }

describe('switches and sliders', () => {
  it('leaves what was allowed before as it was', () => {
    // Written down from the version before there were switches. A change here would take back every approval people gave.
    expect(fingerprint({ id: 'd-focus', label: 'x', icon: 'x', color: '#000000', steps: [{ type: 'timer', minutes: 25, label: 'Focus' }] })).toBe(OLD.focus)
    expect(fingerprint({ ...plain, steps: [{ type: 'command', command: 'echo "hi"', cwd: '/tmp', showOutput: true }, { type: 'request', method: 'POST', url: 'https://example.org/', headers: '', body: undefined }] })).toBe(OLD.macro)
    const again = cleanAction(plain)!
    expect(again).toEqual(plain)
    for (const k of ['shows', 'off', 'slide']) expect(k in again).toBe(false)
  })

  it('notices any change to either half', () => {
    const seen = new Set([plain, both, { ...both, off: [run] }, { ...both, off: [] }, { ...both, off: undefined }, { ...both, shows: { of: 'dnd' } }, { ...both, shows: { of: 'rule', id: 'r' } }, { ...plain, steps: [], slide: 'volume' }, { ...plain, steps: [], slide: 'timer' }].map((a) => fingerprint(a as Action)))
    expect(seen.size).toBe(9)
  })

  it('takes a button whole or not at all', () => {
    expect(cleanAction(both)).toEqual(both)
    expect(cleanAction({ ...both, off: [{ type: 'command' }] })).toBeNull()
    expect(cleanAction({ ...both, off: 'x' })).toBeNull()
    expect(cleanAction({ ...both, shows: { of: 'files' } })).toBeNull()
    expect(cleanAction({ ...both, shows: { of: 'rule' } })).toBeNull()
    expect(cleanAction({ ...plain, slide: 'volume' })).toBeNull()
    expect(cleanAction({ ...plain, steps: [], slide: 'constructor' })).toBeNull()
    expect(cleanAction({ ...plain, steps: [], slide: 'volume' })?.slide).toBe('volume')
  })

  it('counts the hidden half for approvals, keys, rules and what needs the desktop app', () => {
    const quiet: Action = { ...plain, steps: [{ type: 'dnd', value: 'on' }], shows: { of: 'dnd' }, off: [back] }
    expect([needsApproval(quiet), needsDesktop(quiet)]).toEqual([true, true])
    const song = { type: 'song' } as const
    expect(fromOutside(song) && mayRun(song, quiet)).toBe(false)
    // Otherwise a song could switch on a rule that runs a command.
    expect(mayRun(song, { steps: [{ type: 'rule', rule: 'r', value: 'on' }] })).toBe(false)
    expect(mayRun(song, { steps: [{ type: 'dnd', value: 'on' }] })).toBe(true)
    const ask: Step = { type: 'request', method: 'POST', url: 'https://example.org/', headers: 'Authorization: Bearer zyx-key' }
    const { action, secrets } = splitSecrets({ ...both, off: [ask] }, () => 'k1')
    expect(secrets).toEqual({ 'deck.k1': 'Bearer zyx-key' })
    expect(JSON.stringify(action)).not.toContain('zyx-key')
    expect(savedKeys(action)).toEqual(['deck.k1'])
    const got = cleanDeck({ pages: ['p'], boards: { p: { name: 'P', apps: ['Figma', 5, ''], slots: [{ kind: 'action', action: { ...both, off: [ask] } }] } } })!
    expect(JSON.stringify(got.deck)).not.toContain('zyx-key')
    expect(Object.values(got.deck.boards)[0]!.apps).toEqual(['Figma'])
  })

  it('asks for one yes for both halves, runs only the one that was asked for, and none after a change', async () => {
    const dialog = vi.fn(async (_k: string, _t: string) => true)
    const execute = vi.fn(async (_s: Step) => ({ ok: true as const, data: '' }))
    const deck = createDeckRegistry({ dialog, execute })
    expect(await deck.approve(both)).toBe(true)
    expect(dialog.mock.calls[0]![1]).toMatch(/When it is switched on:\n1\. Run command: echo on\n\nWhen it is switched off:\n1\. Run command: echo off/)
    for (const half of ['off', undefined] as const) {
      const r = await deck.begin('a', { kind: 'phone', id: 'a' }, half)
      expect(r.ok && await deck.runStep(r.data, 0)).toMatchObject({ ok: true })
    }
    expect(execute.mock.calls.map(([s]) => s)).toEqual([back, run])
    deck.sync([{ ...both, off: [run] }])
    expect((await deck.begin('a', 'local')).ok).toBe(false)
    expect(await deck.approve(plain)).toBe(true)
    expect((await deck.begin('a', 'local', 'off')).ok).toBe(false)
  })

  it('still asks before a half that destroys something, and says which', async () => {
    const dialog = vi.fn(async (k: string, _t: string) => k === 'approve')
    const deck = createDeckRegistry({ dialog, execute: vi.fn() })
    await deck.approve({ ...both, off: [{ type: 'command', command: 'rm -rf build' }] })
    // One half that must ask is enough for both, also with asking turned off.
    expect((await deck.begin('a')).ok).toBe(false)
    expect(dialog).toHaveBeenCalledTimes(2)
    expect(dialog.mock.lastCall![1]).toContain('Ask on every run: yes')
    expect(await deck.begin('a', 'local', 'off')).toEqual({ ok: false, error: '' })
    expect(dialog.mock.lastCall![0]).toBe('run')
    expect(dialog.mock.lastCall![1]).toContain('rm -rf build')
    expect(dialog.mock.lastCall![1]).not.toContain('echo on')
  })

  it('asks for the harmless half too when the other one needs it by itself', async () => {
    const dialog = vi.fn(async (k: string, _t: string) => k === 'approve')
    const deck = createDeckRegistry({ dialog, execute: vi.fn() })
    await deck.approve({ ...both, confirm: undefined, steps: [{ type: 'app', target: 'Notes' }] })
    expect((await deck.begin('a')).ok).toBe(false)
  })

  it('says every step in words and reads what the systems answer', () => {
    for (const s of [{ type: 'stop' }, { type: 'media', cmd: 'next' }, { type: 'volume', to: 30 }, { type: 'mute', value: 'on' }, { type: 'rule', rule: 'r', value: 'off' }, { type: 'copy', text: 'hello' }] as Step[]) expect(describeStep(s)).toMatch(/^[A-Z].{5,}/)
    expect([0, 0.21, 1].map(slideMinutes)).toEqual([0, 25, 120])
    expect(readWindows('40 1')).toEqual({ ok: true, data: { value: 0.4, muted: true } })
    expect(readWindows('error').ok).toBe(false)
    expect(readMac('output volume:55, input volume:75, alert volume:100, output muted:false')).toEqual({ ok: true, data: { value: 0.55, muted: false } })
    expect(readMac('output volume:missing value, output muted:missing value').ok).toBe(false)
    expect(macName('"LSDisplayName"="Google Chrome"\n')).toBe('Google Chrome')
  })
})
