import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { asksPhone, cleanAction, describeStep, fingerprint, halfOf, isPrivileged, MAX_STEPS, mustConfirm, needsApproval } from '../src/core/actions'
import type { Action, Step } from '../src/core/types'
import type { Platform, Result } from '../src/platform/types'

/** Main supplies the actual binding that fired. Never take a source from the page. */
/**
 * Where a press really came from. The page only repeats the id, so main remembers the rest for a moment. A press that came
 * from elsewhere and turns up too late is refused, so it never counts as one made here.
 */
export function createOrigins(now = Date.now, lasts = 10_000) {
  const all = new Map<string, { source: DeckSource; until: number }>()
  return {
    from: (id: string, source: DeckSource) => void all.set(id, { source, until: now() + lasts }),
    take(id: string, via: unknown): DeckSource | null {
      const o = all.get(id)
      all.delete(id)
      if (o && o.until > now()) return o.source
      return via === undefined || via === null ? 'local' : null
    },
  }
}

export type DeckSource = 'local' | { kind: 'phone'; id: string } | { kind: 'hotkey'; id: string; keys: string }

interface Dependencies {
  dialog(kind: 'approve' | 'run', detail: string): Promise<boolean>
  execute(step: Step): Promise<Result<string>>
  now?: () => number
  /** Optional private, atomic storage in main. Never load approvals from the renderer's deck. */
  store?: { load(): readonly Action[]; save(actions: Action[]): void }
}

interface Run {
  action: Action
  steps: Step[]
  next: number
  busy: boolean
  expires: number
}

/** Counted from the start of a run. The macro's own waits and the time its steps take come on top. */
const lifetime = 5 * 60_000
const waits = (steps: Step[]) => steps.reduce((sum, s) => sum + (s.type === 'wait' ? s.ms : 0), 0)
const denied = (error: string): Result<string> => ({ ok: false, error })

function snapshot(input: Action): Action | null {
  if (!Array.isArray(input?.steps) || input.steps.length > MAX_STEPS || (Array.isArray(input.off) && input.off.length > MAX_STEPS)) return null
  // Rebuild the array so holes become invalid steps and input cannot shadow Array.map.
  const action = cleanAction({ ...input, steps: [...input.steps], ...(Array.isArray(input.off) && { off: [...input.off] }) })
  return action && needsApproval(action) ? action : null
}

function unique(actions: readonly Action[]) {
  const byId = new Map<string, Action | null>()
  for (const a of actions) {
    if (typeof a?.id === 'string') byId.set(a.id, byId.has(a.id) ? null : snapshot(a))
  }
  return byId
}

// Fingerprints are for the UI. Compare the actual steps and permissions here.
function matches(a: Action, b: Action | null | undefined) {
  return b && a.id === b.id && a.phone === b.phone && a.phoneFree === b.phoneFree && a.hotkey === b.hotkey &&
    a.confirm === b.confirm && isDeepStrictEqual([a.steps, a.off, a.shows, a.slide], [b.steps, b.off, b.shows, b.slide])
}

function allowed(a: Action, source: DeckSource) {
  if (source === 'local') return true
  if (source?.id !== a.id) return false
  if (source.kind === 'phone') return a.phone === true
  return source.kind === 'hotkey' && !!a.hotkey && source.keys === a.hotkey
}

/** The whole button when it is allowed, or only the half that is about to run. */
function details(a: Action, half?: 'on' | 'off', away = false) {
  const list = (steps: Step[]) => steps.map((s, i) => `${i + 1}. ${describeStep(s)}`)
  const both = a.off && !half
  return [
    JSON.stringify(a.label),
    ...(away ? ['Pressed on a paired device.'] : []),
    `Paired phones: ${a.phone ? `yes, ${asksPhone(a) ? 'and each press there asks here' : 'without asking here'}` : 'no'}`,
    `Hotkey: ${a.hotkey ? JSON.stringify(a.hotkey) : 'none'}`,
    `Ask on every run: ${mustConfirm(a) ? 'yes' : 'no'}`,
    '',
    ...(both ? ['When it is switched on:'] : []),
    ...list(half === 'off' ? a.off! : a.steps),
    ...(both ? ['', 'When it is switched off:', ...list(a.off!)] : []),
  ].join('\n').replace(/[\p{Bidi_Control}\r]/gu, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'))
}

export function createDeckRegistry({ dialog, execute, now = Date.now, store }: Dependencies) {
  const approved = new Map<string, Action>()
  const pending = new Map<string, Action>()
  const runs = new Map<string, Run>()
  for (const [id, action] of unique(store?.load() ?? [])) if (action) approved.set(id, action)
  // An edit, deletion or failed save might have happened just before shutdown.
  let ready = approved.size === 0

  function save() {
    store?.save(structuredClone([...approved.values()]))
  }

  function revoke(id: string) {
    pending.delete(id)
    for (const [token, run] of runs) if (run.action.id === id) runs.delete(token)
    return approved.delete(id)
  }

  /** Call on startup and each saved deck change. This can only remove authority. */
  function sync(actions: readonly Action[]) {
    const current = unique(actions)
    let changed = false
    for (const [id, a] of approved) {
      if (!matches(a, current.get(id)) && revoke(id)) changed = true
    }
    for (const [id, a] of pending) if (!matches(a, current.get(id))) pending.delete(id)
    if (changed) save()
    ready = true
  }

  async function ask(kind: 'approve' | 'run', a: Action, half?: 'on' | 'off', away?: boolean) {
    try { return (await dialog(kind, details(a, half, away))) === true } catch { return false }
  }

  async function approve(input: Action): Promise<boolean> {
    if (!ready) return false
    const a = snapshot(input)
    const id = input?.id
    // A later edit or deletion wins even if an earlier dialog answers last.
    pending.delete(id)
    const old = approved.get(id)
    if (old && !matches(old, a)) {
      revoke(id)
      try { save() } catch { return false }
    }
    if (!a) return false
    pending.set(id, a)
    const yes = await ask('approve', a)
    if (pending.get(id) !== a) return false
    pending.delete(id)
    if (!yes) return false
    revoke(id)
    approved.set(id, a)
    try { save() } catch {
      approved.delete(id)
      return false
    }
    return true
  }

  async function approvals() {
    return Object.fromEntries([...approved].map(([id, a]) => [id, fingerprint(a)]))
  }

  async function begin(id: string, source: DeckSource = 'local', half?: 'off'): Promise<Result<string>> {
    if (!ready) return denied('The saved deck is still loading.')
    const a = approved.get(id)
    if (!a || !allowed(a, source)) return denied('This button needs approval.')
    if (half && !a.off) return denied('This button has only one half.')
    const steps = halfOf(a, half)
    if (!steps.some(isPrivileged)) return denied('Nothing here is for the desktop side.')
    const away = source !== 'local' && source.kind === 'phone'
    if ((away ? asksPhone(a) : mustConfirm(a)) && !await ask('run', a, half ?? 'on', away)) return denied('')
    if (approved.get(id) !== a) return denied('This button changed.')

    const time = now()
    for (const [token, run] of runs) if (!run.busy && run.expires <= time) runs.delete(token)
    if (runs.size >= 256) return denied('Too many buttons are running.')
    const token = randomUUID()
    runs.set(token, { action: a, steps, next: steps.findIndex(isPrivileged), busy: false, expires: time + lifetime + waits(steps) })
    return { ok: true, data: token }
  }

  async function runStep(token: string, index: number): Promise<Result<string>> {
    const run = runs.get(token)
    if (!run) return denied('This run has ended.')
    if (run.busy) return denied('Unexpected step.')
    if (run.expires <= now()) {
      runs.delete(token)
      return denied('This run has ended.')
    }
    if (index !== run.next) return denied('Unexpected step.')

    // The renderer handles local steps and passes the original indexes of privileged ones.
    // Reserve the step before yielding, including while the executor is still starting.
    run.busy = true
    const started = now()
    const { steps } = run
    try {
      const result = await execute({ ...steps[index] })
      if (runs.get(token) !== run) return denied('This run has ended.')
      run.next = steps.findIndex((s, i) => i > index && isPrivileged(s))
      if (!result.ok || run.next === -1) runs.delete(token)
      else run.expires += now() - started
      return result
    } catch {
      runs.delete(token)
      return denied('The desktop step failed.')
    } finally {
      run.busy = false
    }
  }

  function erase() {
    pending.clear()
    approved.clear()
    runs.clear()
    save()
    ready = true
  }

  return { approve, approvals, begin, runStep, sync, erase } satisfies Omit<Platform['deck'], 'begin'> & { begin: typeof begin; sync: typeof sync; erase: typeof erase }
}
