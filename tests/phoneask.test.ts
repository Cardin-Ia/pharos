// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useModel } from '../src/ask-model/connection'
import { answer } from '../src/crew/talk'
import { useData } from '../src/store/data'
import { planImport } from '../src/ui/io'

const readSettings = (settings: object) => planImport({ app: 'pharos', version: 1, settings }).settings
const ask = (q: string) => answer('wick', q, new AbortController().signal)
beforeEach(() => useData.setState({ tasks: [{ id: 'a', title: 'Call the harbor office', done: false, createdAt: 1 }, { id: 'b', title: 'Buy rope', done: true, createdAt: 1, doneAt: 2 }], deadlines: [{ id: 'd', title: 'Rope report', at: Date.now() + 86400e3 }], notes: [], reminders: [] } as never))
afterEach(() => { vi.unstubAllGlobals(); useModel.setState({ choice: null } as never) })

describe('asking on the phone', () => {
  it('finds what was written down', async () => {
    const a = await ask('where is my rope?')
    expect(a.text).toContain('Task: Buy rope, done'); expect(a.text).toContain('Deadline: Rope report')
    expect((await ask('find unicorns')).text).toContain('Nothing with')
  })
  it('adds up and converts', async () => {
    expect((await ask('what is 12 * 7?')).text).toContain('84')
    expect((await ask('convert 5 km to miles')).text).toContain('3.1')
  })
  it('ticks off only after a yes', async () => {
    const a = await ask('mark harbor office as done')
    expect(a.text).toBe('Tick off “Call the harbor office”?')
    expect(useData.getState().tasks[0]!.done).toBe(false)
    a.save!(); a.save!()
    expect(useData.getState().tasks[0]!.done).toBe(true)
    expect((await ask('I finished the moon')).text).toContain('cannot find')
  })
  it('sends nothing to a model without a connection', async () => {
    const net = vi.fn(); vi.stubGlobal('fetch', net); vi.stubGlobal('navigator', { ...navigator, onLine: false })
    useModel.setState({ choice: { on: true, model: 'some-model', share: true } } as never)
    expect((await ask('write a poem about fog')).text).toContain('no connection')
    expect(net).not.toHaveBeenCalled()
  })
  it('keeps the phone settings in a copy, and only ones that exist', () => {
    expect(readSettings({ phoneHome: true, hand: 'left' })).toMatchObject({ phoneHome: true, hand: 'left' })
    expect(readSettings({ hand: 'foot', phoneHome: false })).not.toHaveProperty('hand')
  })
})
