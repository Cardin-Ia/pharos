// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allActions } from '../src/core/actions'
import type { Action, Rule, Step } from '../src/core/types'

async function load() {
  vi.resetModules()
  const a = {
    run: await import('../src/engine/run'), acts: await import('../src/engine/rules'), deck: await import('../src/store/deck'), rules: (await import('../src/store/rules')).useRules, links: (await import('../src/store/links')).useLinks,
    ui: (await import('../src/store/ui')).useUi, io: await import('../src/ui/io'), persist: await import('../src/store/persist'), platform: await import('../src/platform'), recorder: await import('../src/engine/recorder'), settings: await import('../src/store/settings'),
    keys: await import('../src/engine/keys'), layout: (await import('../src/store/layout')).useLayout, contents: (await import('../src/store/contents')).useContents, data: (await import('../src/store/data')).useData,
  }
  await a.persist.ready()
  return a
}
let app: Awaited<ReturnType<typeof load>>
const button = (id: string, steps: Step[], x: Partial<Action> = {}): Action => ({ id, label: id, icon: 'zap', color: '#ffffff', steps, ...x })
const put = (a: Action) => { app.deck.useDeck.getState().putSlot('home', { kind: 'action', id: a.id, action: a }); app.deck.useDeck.getState().trust(a) }
const said = () => app.ui.getState().toasts.at(-1)?.text ?? ''

beforeEach(async () => { vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('BroadcastChannel', undefined); vi.stubGlobal('open', vi.fn()); app = await load() })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('a rule that is switched on from elsewhere', () => {
  const rule = (id: string, press: string, on = false): Rule => ({ id, name: id, on, when: { type: 'time', at: 540, days: [] }, then: [{ type: 'button', id: press }] })
  const flip = (r: string, value: 'on' | 'off' | 'toggle', x: Partial<Action> = {}) => button(`${value}-${r}`, [{ type: 'rule', rule: r, value }], { phone: true, ...x })
  const on = (id: string) => app.rules.getState().rules.find((r) => r.id === id)!.on
  beforeEach(() => {
    app.platform.caps.commands = true
    put(button('private', [{ type: 'theme', theme: 'fog' }]))
    put(button('shared', [{ type: 'theme', theme: 'fog' }], { phone: true }))
    put(button('deploy', [{ type: 'command', command: 'echo hi' }], { phone: true, confirm: false }))
    put(button('free', [{ type: 'command', command: 'echo hi' }], { phone: true, confirm: false, phoneFree: true }))
    app.rules.setState({ rules: [rule('r-private', 'private'), rule('r-shared', 'shared'), rule('r-deploy', 'deploy'), rule('r-free', 'free'), rule('r-gone', 'nothing')] })
  })
  it('only from a paired device when that device may run all it presses', async () => {
    for (const [r, ok] of [['r-private', false], ['r-shared', true], ['r-deploy', false], ['r-free', true], ['r-gone', false]] as const) {
      put(flip(r, 'toggle')); put(flip(r, 'off'))
      expect(await app.run.runAction(`toggle-${r}`, 'phone'), r).toBe(ok)
      expect(on(r), r).toBe(ok)
      if (!ok) expect(said()).toContain('may not run by itself')
      // At the computer it always works, and switching off does from anywhere.
      app.rules.getState().turn(r, false)
      expect(await app.run.runAction(`toggle-${r}`)).toBe(true); expect(on(r)).toBe(true)
      expect(await app.run.runAction(`off-${r}`, 'phone')).toBe(true); expect(on(r)).toBe(false)
    }
  })
  it('never by another rule when it presses something that runs', async () => {
    for (const [r, ok] of [['r-deploy', false], ['r-free', false], ['r-private', true]] as const) {
      put(flip(r, 'on'))
      await app.acts.tryOut({ ...rule('first', `on-${r}`, true) }, {})
      expect(on(r), r).toBe(ok)
    }
  })
})
