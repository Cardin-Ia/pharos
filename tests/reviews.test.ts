// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { cleanVerb } from '../src/link/words'
import { extract } from '../src/core/extract'
import { review } from '../src/crew/review'
import { useCrew } from '../src/crew/state'
import { useSettings } from '../src/store/settings'
import { useData } from '../src/store/data'

describe('local assistance', () => {
  it('takes key sentences from the source in order', () => {
    expect(extract('Launch meeting. Lovely weather. Deadline is Friday.')).toBe('Launch meeting.\n\nDeadline is Friday.')
    expect(extract('    ')).toBe('')
  })
  it('only accepts the three read-only job requests from a phone', () => {
    for (const job of ['tasks', 'signals', 'deadlines']) expect(cleanVerb({ do: 'review', job, accept: true })).toEqual({ do: 'review', job })
    for (const job of ['run', 'undo', 'constructor', '__proto__', 'money']) expect(cleanVerb({ do: 'review', job })).toBeNull()
  })
  it('requires opt-in and leaves the original task and pending offer intact', () => {
    const title = 'Paint and clean'
    useData.getState().addTask(title)
    useCrew.setState({ log: [] })
    expect(review('tasks')).toBeTruthy()
    expect(useCrew.getState().log).toHaveLength(0)
    useSettings.setState({ phoneJobs: true })
    expect(review('tasks')).toBeNull()
    const first = useCrew.getState().log[0]!
    expect(first.state).toBe('offer')
    expect(review('tasks')).toBeTruthy()
    expect(useCrew.getState().log).toEqual([first])
    expect(useData.getState().tasks[0]!.title).toBe(title)
  })
})
