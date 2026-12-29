import { describe, expect, it, vi } from 'vitest'
import { createDeckRegistry, createOrigins, type DeckSource } from '../electron/deck'
import { fingerprint } from '../src/core/actions'
import type { Action, Step } from '../src/core/types'
import type { Result } from '../src/platform/types'

const first: Step = { type: 'command', command: 'echo one', cwd: '/work', showOutput: true }
const second: Step = { type: 'app', target: 'editor', args: 'notes.md' }
const button = (extra: Partial<Action> = {}): Action => ({
  id: 'work', label: 'Work', icon: 'zap', color: '#ffffff', confirm: false,
  steps: [{ ...first }, { ...second }], ...extra,
})
const success: Result<string> = { ok: true, data: 'one' }

function setup() {
  let time = 0
  const dialog = vi.fn(async (_kind: 'approve' | 'run', _detail: string) => true)
  const execute = vi.fn(async (_step: Step): Promise<Result<string>> => success)
  const deck = createDeckRegistry({ dialog, execute, now: () => time })
  async function start(id = 'work', source?: DeckSource) {
    const result = await deck.begin(id, source)
    if (!result.ok) throw new Error(result.error || 'Cancelled')
    return result.data
  }
  return { deck, dialog, execute, start, advance: (ms: number) => { time += ms } }
}

function deferred<T>() {
  let finish!: (value: T) => void
  const promise = new Promise<T>((resolve) => { finish = resolve })
  return { promise, finish }
}

describe('desktop deck approvals', () => {
  it('shows the full macro and grants, then uses the copy made before the dialog opened', async () => {
    const { deck, dialog, start, execute } = setup()
    const action = button({ phone: true, hotkey: 'F6', steps: [
      { ...first, command: 'echo one\necho two' },
      { type: 'script', path: '/work/task.sh', args: '--all' },
      { type: 'request', url: 'https://example.org/job', method: 'POST', headers: 'Accept: text/plain', body: 'start' },
    ] })
    const original = structuredClone(action)
    const approving = deck.approve(action)
    action.steps[0] = { type: 'command', command: 'echo changed' }
    Object.assign(action.steps[1], { path: '/changed' })
    action.phone = false
    expect(await approving).toBe(true)
    const [kind, detail] = dialog.mock.calls[0]
    expect(kind).toBe('approve')
    for (const text of ['echo one\necho two', '/work', 'show what it prints', '/work/task.sh --all', 'POST', 'https://example.org/job', 'Accept: text/plain', 'start', 'Paired phones: yes', 'F6', 'Ask on every run: no']) {
      expect(detail).toContain(text)
    }
    const list = await deck.approvals()
    expect(list).toEqual({ work: fingerprint(original) })
    list.work = 'changed'
    expect(await deck.approvals()).toEqual({ work: fingerprint(original) })
    const run = await start()
    for (const i of [0, 1, 2]) expect(await deck.runStep(run, i)).toEqual(success)
    expect(execute.mock.calls.map(([s]) => s)).toEqual(original.steps)
    expect(dialog).toHaveBeenCalledTimes(1)
  })

  it('never starts an unknown id or turns a saved deck or a cancelled dialog into approval', async () => {
    const { deck, dialog, execute } = setup()
    deck.sync([button()])
    dialog.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('closed'))
    expect(await deck.approve(button())).toBe(false)
    expect(await deck.approve(button())).toBe(false)
    for (const id of ['work', '__proto__', 'constructor', 'toString', 'forged']) {
      expect((await deck.begin(id)).ok).toBe(false)
    }
    expect((await deck.runStep('work', 0)).ok).toBe(false)
    expect(execute).not.toHaveBeenCalled()
  })

  it('refuses invalid, sparse, empty and local-only macros before asking', async () => {
    const { deck, dialog } = setup()
    const sparse = [first, second]
    delete sparse[0]
    for (const steps of [[], sparse, [first, { type: 'file', path: '' }], [first, { type: 'unknown' }], Array(31).fill(first), [{ type: 'wait', ms: 3 }]]) {
      expect(await deck.approve(button({ steps: steps as Step[] }))).toBe(false)
    }
    expect(dialog).not.toHaveBeenCalled()
  })

  it('makes direction overrides and carriage returns visible in the native prompt', async () => {
    const { deck, dialog } = setup()
    await deck.approve(button({ steps: [{ type: 'command', command: 'echo \u202eabc\rtest' }] }))
    expect(dialog.mock.calls[0][1]).toContain('echo \\u202eabc\\u000dtest')
  })

  it('asks every time for destructive steps even when confirm is off, and honors cancellation', async () => {
    const { deck, dialog, start, execute } = setup()
    const a = button({ steps: [first, { type: 'command', command: 'rm -rf scratch' }] })
    await deck.approve(a)
    dialog.mockResolvedValueOnce(false)
    expect((await deck.begin(a.id)).ok).toBe(false)
    await start()
    await start()
    expect(dialog.mock.calls.map(([kind]) => kind)).toEqual(['approve', 'run', 'run', 'run'])
    for (const [, detail] of dialog.mock.calls) expect(detail).toContain('rm -rf scratch')
    expect(execute).not.toHaveBeenCalled()
  })

  it('uses the default confirmation rule and respects an explicit request to ask', async () => {
    const { deck, dialog, start } = setup()
    await deck.approve(button({ confirm: undefined }))
    await start()
    await deck.approve(button({ steps: [{ type: 'file', path: 'notes.txt' }], confirm: true }))
    await start()
    expect(dialog.mock.calls.map(([kind]) => kind)).toEqual(['approve', 'run', 'approve', 'run'])
  })

  it('binds each press to the approved phone permission or exact registered hotkey and id', async () => {
    const { deck, start, dialog } = setup()
    await deck.approve(button({ phone: true, hotkey: 'F6' }))
    await deck.approve(button({ id: 'other', hotkey: 'F7', confirm: true }))
    const phone = { kind: 'phone', id: 'work' } as const
    const key = { kind: 'hotkey', id: 'work', keys: 'F6' } as const
    await start('work', phone)
    await start('work', key)
    expect((await deck.begin('other', { ...phone, id: 'other' })).ok).toBe(false)
    expect((await deck.begin('work', { ...phone, id: 'other' })).ok).toBe(false)
    expect((await deck.begin('other', { ...key, keys: 'F7' })).ok).toBe(false)
    expect((await deck.begin('work', { ...key, keys: 'F7' })).ok).toBe(false)
    expect((await deck.begin('work', 'webhook' as DeckSource)).ok).toBe(false)
    // Two approvals, and one question because the phone pressed a command.
    expect(dialog.mock.calls.map(([kind]) => kind)).toEqual(['approve', 'approve', 'run'])
  })

  it('asks here when a paired device presses something that runs, until that was allowed as well', async () => {
    const phone = { kind: 'phone', id: 'work' } as const
    for (const step of [first, { type: 'script', path: '/a.sh' }, { type: 'file', path: 'notes.txt' }] as Step[]) {
      const { deck, dialog, start } = setup()
      const a = button({ phone: true, steps: [step] })
      await deck.approve(a)
      expect(dialog.mock.lastCall![1]).toContain('each press there asks here')
      await start('work'); expect(dialog).toHaveBeenCalledTimes(1)
      dialog.mockResolvedValueOnce(false)
      expect((await deck.begin('work', phone)).ok).toBe(false)
      expect(dialog.mock.lastCall).toEqual(['run', expect.stringContaining('Pressed on a paired device.')])
      // Turning that off is a change like any other: the old yes ends, and only a new one counts.
      deck.sync([{ ...a, phoneFree: true }])
      expect((await deck.begin('work', phone)).ok).toBe(false)
      expect(await deck.approve({ ...a, phoneFree: true })).toBe(true)
      expect(dialog.mock.lastCall![1]).toContain('Paired phones: yes, without asking here')
      const n = dialog.mock.calls.length
      await start('work', phone); expect(dialog).toHaveBeenCalledTimes(n)
    }
    const { deck, dialog, start } = setup()
    await deck.approve(button({ phone: true, phoneFree: true, steps: [{ type: 'command', command: 'rm -rf x' }] }))
    await start('work', phone); expect(dialog).toHaveBeenCalledTimes(2)
    // Nothing that runs: it opens an app by its name.
    await deck.approve(button({ phone: true, steps: [{ type: 'app', target: 'Notes' }] }))
    await start('work', phone); expect(dialog).toHaveBeenCalledTimes(3)
  })

  it('revokes edited, missing and ambiguous buttons and their outstanding runs', async () => {
    for (const current of [
      [], [button(), button()], [button({ steps: [second, first] })], [button({ steps: [] })],
      [button({ phone: true })], [button({ hotkey: 'F4' })], [button({ confirm: true })],
    ]) {
      const { deck, start, execute } = setup()
      await deck.approve(button())
      const run = await start()
      deck.sync(current)
      deck.sync([button()])
      expect(await deck.approvals()).toEqual({})
      expect((await deck.begin('work')).ok).toBe(false)
      expect((await deck.runStep(run, 0)).ok).toBe(false)
      expect(execute).not.toHaveBeenCalled()
    }
  })

  it('invalidates a previous run before a replacement is approved, even if declined', async () => {
    const { deck, dialog, start } = setup()
    await deck.approve(button())
    const run = await start()
    dialog.mockResolvedValueOnce(false)
    const edit = deck.approve(button({ steps: [second] }))
    expect((await deck.runStep(run, 0)).ok).toBe(false)
    expect(await edit).toBe(false)
    expect((await deck.begin('work')).ok).toBe(false)
  })

  it('ignores late approval and confirmation answers after replacement, deletion or erase', async () => {
    const { deck, dialog } = setup()
    const old = deferred<boolean>()
    dialog.mockReturnValueOnce(old.promise)
    const original = deck.approve(button())
    const newer = button({ confirm: true })
    expect(await deck.approve(newer)).toBe(true)
    old.finish(true)
    expect(await original).toBe(false)
    expect(await deck.approvals()).toEqual({ work: fingerprint(newer) })

    const confirming = deck.begin('work')
    deck.sync([])
    expect((await confirming).ok).toBe(false)
    const approving = deck.approve(button())
    deck.erase()
    expect(await approving).toBe(false)
    expect(await deck.approvals()).toEqual({})
  })

  it('keeps private approvals across restarts, prunes stale ones and never persists runs', async () => {
    const { dialog, execute } = setup()
    let stored: Action[] = []
    const store = { load: () => stored, save: (actions: Action[]) => { stored = actions } }
    const before = createDeckRegistry({ dialog, execute, store })
    await before.approve(button())
    await before.approve(button({ id: 'gone' }))
    const run = await before.begin('work')
    if (!run.ok) throw new Error(run.error)
    const after = createDeckRegistry({ dialog, execute, store })
    expect((await after.begin('gone')).ok).toBe(false)
    expect(await after.approve(button({ id: 'new' }))).toBe(false)
    after.sync([button({ label: 'Renamed' })])
    expect(stored).toEqual([button()])
    expect((await after.runStep(run.data, 0)).ok).toBe(false)
    expect((await after.begin('work')).ok).toBe(true)
    after.erase()
    expect(stored).toEqual([])
    expect((await after.begin('work')).ok).toBe(false)
  })

  it('fails closed if the store cannot record a grant or revoke an old one', async () => {
    const { dialog, execute } = setup()
    const fail = (): void => { throw new Error('full') }
    const store = { load: () => [], save: vi.fn(fail) }
    const deck = createDeckRegistry({ dialog, execute, store })
    expect(await deck.approve(button())).toBe(false)
    expect((await deck.begin('work')).ok).toBe(false)
    store.save.mockImplementationOnce(() => undefined)
    expect(await deck.approve(button())).toBe(true)
    expect(await deck.approve(button({ steps: [second] }))).toBe(false)
    expect((await deck.begin('work')).ok).toBe(false)
    expect(await deck.approvals()).toEqual({})
  })
})

describe('desktop deck runs', () => {
  it('rejects forged, reordered, repeated and past-the-end steps in a mixed macro', async () => {
    const { deck, start, execute } = setup()
    const wait: Step = { type: 'wait', ms: 10 }
    await deck.approve(button({ steps: [wait, first, wait, second, wait] }))
    const run = await start()
    expect((await deck.runStep('forged', 1)).ok).toBe(false)
    for (const index of [-1, 0, 1.5, NaN, 2, 3, 4, 5, '1' as unknown as number]) {
      expect((await deck.runStep(run, index)).ok).toBe(false)
    }
    expect(await deck.runStep(run, 1)).toEqual(success)
    expect((await deck.runStep(run, 1)).ok).toBe(false)
    expect(await deck.runStep(run, 3)).toEqual(success)
    for (const i of [1, 3, 4]) expect((await deck.runStep(run, i)).ok).toBe(false)
    expect(execute.mock.calls).toEqual([[first], [second]])
  })

  it('allows two independent runs without letting a concurrent call replay or overtake a step', async () => {
    const { deck, start, execute } = setup()
    await deck.approve(button())
    const [a, b] = await Promise.all([start(), start()])
    expect(a).not.toBe(b)
    const slow = deferred<Result<string>>()
    execute.mockReturnValueOnce(slow.promise)
    const running = deck.runStep(a, 0)
    expect((await deck.runStep(a, 0)).ok).toBe(false)
    expect((await deck.runStep(a, 1)).ok).toBe(false)
    expect(await deck.runStep(b, 0)).toEqual(success)
    expect(await deck.runStep(b, 1)).toEqual(success)
    slow.finish(success)
    expect(await running).toEqual(success)
    expect(await deck.runStep(a, 1)).toEqual(success)
    expect(execute.mock.calls).toEqual([[first], [first], [second], [second]])
  })

  it('expires from the start of a run and never revives a revoked run on completion', async () => {
    const { deck, start, advance, execute } = setup()
    await deck.approve(button())
    const run = await start()
    advance(299_999)
    expect(await deck.runStep(run, 0)).toEqual(success)
    advance(1)
    expect((await deck.runStep(run, 1)).ok).toBe(false)
    const other = await start()
    const running = deck.runStep(other, 0)
    deck.erase()
    expect((await running).ok).toBe(false)
    expect((await deck.runStep(other, 1)).ok).toBe(false)
    expect(execute).toHaveBeenCalledTimes(2)
  })

  it('lasts through the waits a macro was approved with, and a slow step', async () => {
    const minute = 60_000
    const { deck, start, advance, execute } = setup()
    const action = button({ steps: [{ type: 'wait', ms: 10 * minute }, { ...first }, { type: 'wait', ms: 8 * minute }, { type: 'wait', ms: 8 * minute }, { ...second }] })
    expect(await deck.approve(action)).toBe(true)
    const run = await start()
    advance(10 * minute)
    const slow = deferred<Result<string>>()
    execute.mockImplementationOnce(() => slow.promise)
    const step = deck.runStep(run, 1)
    // The command itself takes longer than the limit, and another button is pressed meanwhile.
    advance(20 * minute)
    await start()
    slow.finish(success)
    expect(await step).toEqual(success)
    advance(16 * minute)
    expect(await deck.runStep(run, 4)).toEqual(success)

    const late = await start()
    advance(31 * minute)
    expect((await deck.runStep(late, 1)).ok).toBe(false)
  })

  it('stops on failure or exception and never lets the executor edit the approved step', async () => {
    const { deck, start, execute } = setup()
    await deck.approve(button())
    execute.mockImplementationOnce(async (s) => {
      Object.assign(s, { command: 'changed' })
      return { ok: false, error: 'failed' }
    }).mockRejectedValueOnce(new Error('private details'))
    for (let i = 0; i < 2; i++) {
      const run = await start()
      const result = await deck.runStep(run, 0)
      expect(result.ok).toBe(false)
      expect(result).not.toHaveProperty('error', 'private details')
      expect((await deck.runStep(run, 0)).ok).toBe(false)
      expect((await deck.runStep(run, 1)).ok).toBe(false)
    }
    expect(await deck.runStep(await start(), 0)).toEqual(success)
    expect(execute).toHaveBeenLastCalledWith(first)
    expect(execute).toHaveBeenCalledTimes(3)
  })
})

describe('a device that loses its access', () => {
  const by = (device: string) => ({ kind: 'phone', id: 'work', device }) as const
  it('takes the rest of what it started with it, and leaves the others alone', async () => {
    const { deck, start, execute } = setup()
    await deck.approve(button({ phone: true, phoneFree: true, steps: [first, { type: 'wait', ms: 60_000 }, second] }))
    const [one, two, here] = [await start('work', by('one')), await start('work', by('two')), await start()]
    for (const run of [one, two, here]) expect(await deck.runStep(run, 0)).toEqual(success)
    deck.drop(['one'])
    expect((await deck.runStep(one, 2)).ok).toBe(false)
    for (const run of [two, here]) expect(await deck.runStep(run, 2)).toEqual(success)
    expect(execute).toHaveBeenCalledTimes(5)
    // It may come back, as when its kind is switched on again.
    await start('work', by('one'))
  })
  it('does not get the yes to a question that was still open', async () => {
    const { deck, dialog } = setup()
    await deck.approve(button({ phone: true }))
    const answer = deferred<boolean>()
    dialog.mockReturnValueOnce(answer.promise)
    const asking = deck.begin('work', by('one'))
    deck.drop(['one'])
    answer.finish(true)
    expect((await asking).ok).toBe(false)
  })
})

describe('a rule in the question of the desktop app', () => {
  it('goes by what it is called and does now, and says when it is gone', async () => {
    const { deck, dialog } = setup()
    const a = button({ confirm: true, steps: [first, { type: 'rule', rule: 'r', name: 'Lights off', value: 'on' }] })
    await deck.approve(a, { r: '"Lights off". At 22:00 every day, change the look to Fog.' })
    expect(dialog.mock.lastCall![1]).toContain('2. Switch on a rule: "Lights off". At 22:00 every day, change the look to Fog.')
    // Renamed and changed since. The approval stays, and the next question tells the truth.
    deck.sync([a])
    expect((await deck.begin('work', 'local', undefined, { r: '"Deploy". At 22:00 every day,\n press "Ship it".' })).ok).toBe(true)
    expect(dialog.mock.lastCall![1]).toContain('2. Switch on a rule: "Deploy". At 22:00 every day, press "Ship it".')
    expect(dialog.mock.lastCall![1]).not.toContain('Lights off')
    for (const none of [{}, undefined, { other: 'x' }, { r: 5 }] as never[]) {
      await deck.begin('work', 'local', undefined, none)
      expect(dialog.mock.lastCall![1]).toContain('2. Switch on a rule: one that is gone'); expect(dialog.mock.lastCall![1]).not.toContain('Lights off')
    }
  })
})

describe('where a press came from', () => {
  it('never takes a late press from a phone or a hotkey for one made here', () => {
    let t = 0
    const o = createOrigins(() => t)
    const phone = { kind: 'phone', id: 'a' } as const
    const claim = (press: unknown) => ({ kind: 'phone', press })
    const n = o.from(phone); expect(o.take('a', claim(n))).toEqual(phone)
    // It counts once.
    expect(o.take('a', claim(n))).toBeNull()
    const late = o.from(phone); t = 10_001; expect(o.take('a', claim(late))).toBeNull()
    for (const bad of [{ kind: 'hotkey', press: 1 }, 'phone', 'something', {}, claim(undefined), claim(99)]) expect(o.take('a', bad)).toBeNull()
    expect(o.take('a', undefined)).toBe('local')
    // While one is under way, a click here is treated as the stricter of the two.
    o.from(phone); expect(o.take('a', undefined)).toEqual(phone)
  })
  it('keeps a press from a phone and a hotkey of the same button apart, in whatever order they arrive', () => {
    const o = createOrigins(() => 0)
    const phone = { kind: 'phone', id: 'a', device: 'd1' } as const, other = { ...phone, device: 'd2' }, key = { kind: 'hotkey', id: 'a', keys: 'F6' } as const
    const [p, q, k] = [o.from(phone), o.from(other), o.from(key)]
    // Neither may stand in for the other, not even with its number.
    expect(o.take('a', { kind: 'phone', press: k })).toBeNull()
    expect(o.take('a', { kind: 'hotkey', press: p })).toBeNull()
    expect(o.take('b', { kind: 'phone', press: p })).toBeNull()
    // A click here takes nothing away from the phone, and counts as the stricter one until that has begun.
    expect(o.take('a', undefined)).toEqual(phone)
    expect(o.take('a', { kind: 'phone', press: q })).toEqual(other)
    expect(o.take('a', { kind: 'phone', press: p })).toEqual(phone)
    expect(o.take('a', { kind: 'hotkey', press: k })).toEqual(key)
    expect(o.take('a', undefined)).toBe('local')
    // What a removed device pressed counts no more.
    const [r, s] = [o.from(phone), o.from(other)]
    o.drop(['d1'])
    expect(o.take('a', { kind: 'phone', press: r })).toBeNull()
    expect(o.take('a', { kind: 'phone', press: s })).toEqual(other)
  })
})
