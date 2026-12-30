// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { builtIn, CLIENTS } from '../src/connect/clients'
import { ui } from '../src/store/ui'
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
it('says so where Pharos is not registered, and folds the long way away', async () => {
  expect(builtIn('gmailweb', false)).toBeUndefined(); expect(builtIn('feed', false)).toBeUndefined(); expect(builtIn('constructor', false)).toBeUndefined()
  await show('gmailweb')
  expect(document.body.textContent).toContain('Not ready yet'); expect(document.querySelector<HTMLDetailsElement>('.advanced')!.open).toBe(false)
  expect(document.querySelector('[aria-label="Client ID"]')).not.toBeNull(); expect(document.querySelector('.guide')).not.toBeNull()
})
it('knows what each one takes, and how it is doing', () => {
  CLIENTS.google = 'app.example'
  expect(['gmailweb', 'spotify', 'ghnotices', 'sports', 'discord'].map((id) => takes(SOURCES[id]!, false))).toEqual(['signin', 'soon', 'key', 'press', 'some'])
  const now = 1e10
  expect([healthOf(false, { okAt: 0 }, 6e4, now), healthOf(true, { okAt: 0 }, 6e4, now), healthOf(true, { okAt: now - 6e4 }, 6e4, now), healthOf(true, { okAt: now - 7200e3 }, 6e4, now), healthOf(true, { okAt: 0, error: 'x' }, 6e4, now)]).toEqual(['off', 'wait', 'good', 'late', 'bad'])
})
