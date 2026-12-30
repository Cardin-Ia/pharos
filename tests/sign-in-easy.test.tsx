// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { builtIn, CLIENTS } from '../src/connect/clients'
import { ui } from '../src/store/ui'
import { FINDERS } from '../src/connect/finders'
import { guideFor } from '../src/connect/guides'
import { redirectFor } from '../src/platform/popup'
import { SOURCES } from '../src/connect'
import { ConnectSheet, healthOf, takes } from '../src/ui/Connect'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root
let box: HTMLElement
beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  box = document.body.appendChild(document.createElement('div')); root = createRoot(box)
})
afterEach(() => { act(() => root.unmount()); box.remove(); ui({ connect: null }); CLIENTS.google = '' })
const show = async (source: string) => { ui({ connect: { source } }); await act(async () => root.render(<ConnectSheet />)) }

it('asks for nothing but the sign-in where Pharos is registered', async () => {
  CLIENTS.google = 'app.example'
  await show('gmailweb')
  expect(document.body.textContent).toContain('Sign in with Google')
  expect(document.querySelector('[aria-label="Client ID"]')).toBeNull(); expect(document.querySelector('.guide')).toBeNull()
  await act(async () => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use an app registration of my own')!.click() })
  expect(document.querySelector<HTMLInputElement>('[aria-label="Client ID"]')!.value).toBe('')
})
it('shows the whole way everywhere else, open and with what to copy', async () => {
  expect(builtIn('gmailweb', false)).toBeUndefined(); expect(builtIn('feed', false)).toBeUndefined(); expect(builtIn('constructor', false)).toBeUndefined()
  for (const id of ['spotify', 'outlook']) {
    await show(id)
    for (const q of ['[aria-label="Client ID"]', '.guide', '[aria-label="Copy Redirect URI"]']) expect(document.querySelector(q)!.closest('details'), id + q).toBeNull()
    expect(document.body.textContent).toContain('If it does not work')
    act(() => root.unmount()); root = createRoot(box)
  }
  expect(guideFor('spotify', true, redirectFor('spotify', true))!.steps.flatMap((s) => s.copy ?? []).map((c) => c.value)).toContain('http://127.0.0.1:4273/signin')
})
it('knows what each one takes, and how it is doing', () => {
  CLIENTS.google = 'app.example'
  expect(['gmailweb', 'spotify', 'ghnotices', 'sports', 'discord'].map((id) => takes(SOURCES[id]!, false))).toEqual(['signin', 'soon', 'key', 'press', 'some'])
  const now = 1e10
  expect([healthOf(false, { okAt: 0 }, 6e4, now), healthOf(true, { okAt: 0 }, 6e4, now), healthOf(true, { okAt: now - 6e4 }, 6e4, now), healthOf(true, { okAt: now - 7200e3 }, 6e4, now), healthOf(true, { okAt: 0, error: 'x' }, 6e4, now)]).toEqual(['off', 'wait', 'good', 'late', 'bad'])
})
it('asks for nothing to paste where there is a plain way in', async () => {
  CLIENTS.google = 'app.example'
  for (const id of ['gmailweb', 'gcal', 'builds', 'feed', 'markets', 'sports', 'bart', 'valorant']) {
    await show(id)
    const open = [...document.querySelectorAll('dialog input')].filter((i) => !i.closest('details') && (i.getAttribute('type') === 'password' || /token|client|key|url|address/i.test(i.getAttribute('aria-label') ?? '')))
    expect(open.map((i) => i.getAttribute('aria-label')), id).toEqual([])
    act(() => root.unmount()); root = createRoot(box)
  }
})
it('has a guide for everything that takes something to paste', () => {
  for (const s of Object.values(SOURCES)) if (s.keys || ['spotify', 'outlook', 'discord'].includes(s.id)) for (const d of [true, false]) expect(guideFor(s.id, d)?.steps.length, s.id).toBeGreaterThan(1)
})
it('finds a school by its name, and leaves out what it does not know', () => {
  const f = FINDERS.canvas!
  expect(f.ask!('north & east')).toBe('https://canvas.instructure.com/api/v1/accounts/search?per_page=20&name=north%20%26%20east')
  expect(f.read!([{ name: 'North College', domain: 'north.instructure.com' }, { name: 'Odd', domain: 'javascript:x' }, null])).toEqual([{ value: 'north.instructure.com', name: 'North College', about: 'north.instructure.com' }])
  expect(f.read!({ errors: [] })).toEqual([]); expect(f.typed!('north college')).toBeNull(); expect(f.typed!('http://127.0.0.1:81')).toBe('http://127.0.0.1:81')
  expect(FINDERS.builds!.read!({ items: [{ full_name: 'a/b', description: null }, { full_name: 'x' }] })).toEqual([{ value: 'a/b', name: 'a/b', about: '' }])
  for (const [id, x] of Object.entries(FINDERS)) expect(SOURCES[id]!.fields[x.field], id).toBeDefined()
})
