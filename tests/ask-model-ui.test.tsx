// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AskModel } from '../src/ask-model/AskModel'
import { ask, remove, testConnection, update, useModel } from '../src/ask-model/connection'
import { slotName } from '../src/ask-model/provider'
import { useData } from '../src/store/data'
import { readSaved } from '../src/store/persist'
import { buildExport } from '../src/ui/io'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const key = 'only-a-fixture'
const saved = () => useModel.getState().choice!
const signal = new AbortController().signal
const send = vi.fn<typeof fetch>()
const list = () => Response.json({ data: [{ id: 'sample' }] })
const reply = (data: unknown) => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(data) } }] })
const setup = async (remember = false) => {
  send.mockResolvedValueOnce(list())
  await testConnection('custom', 'https://model.test/v1', key, remember, signal)
  update({ model: 'sample' })
}
let root: Root
let box: HTMLElement
const render = (q: string) => act(() => root.render(<AskModel q={q} close={() => {}} />))
const press = () => act(async () => { box.querySelector('button')!.click() })

beforeEach(() => {
  send.mockReset()
  vi.stubGlobal('fetch', send)
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  box = document.body.appendChild(document.createElement('div'))
  root = createRoot(box)
})
afterEach(async () => {
  act(() => root.unmount())
  box.remove()
  await remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('never sends while off or before a press, never reads a disabled schedule and only renders text', async () => {
  render('Why the tides?')
  expect(box.textContent).toBe('')
  expect(send).not.toHaveBeenCalled()
  await setup()
  const read = vi.fn()
  await expect(ask(saved(), 'Why?', read, signal)).rejects.toThrow(/Cancelled/)
  expect(read).not.toHaveBeenCalled()
  expect(send).toHaveBeenCalledTimes(1)
  act(() => update({ on: true }))
  render('Why the tides today?')
  expect(box.textContent).toContain('Sends only your question')
  expect(send).toHaveBeenCalledTimes(1)
  send.mockResolvedValueOnce(reply({ kind: 'text', text: 'Open settings' }))
  await press()
  expect(send).toHaveBeenCalledTimes(2)
  const body = JSON.parse(String(send.mock.calls[1]![1]!.body))
  expect(JSON.parse(body.messages[1].content)).toEqual({ question: 'Why the tides today?' })
  expect(box.textContent).toBe('Open settings')
  expect(box.querySelector('button,a')).toBeNull()
})

it('reads context only on demand and does not save without a second press', async () => {
  await setup()
  const now = Date.now()
  const id = useData.getState().addTask('Visit library', now + 3600e3)
  useData.getState().addNote('Unrelated private note')
  update({ on: true, share: true })
  render('Draft an errand')
  expect(box.textContent).toContain('two weeks')
  send.mockResolvedValueOnce(reply({ kind: 'task', title: 'Bring books' }))
  await press()
  const body = JSON.parse(String(send.mock.calls[1]![1]!.body))
  const data = JSON.parse(body.messages[1].content)
  expect(data.schedule).toEqual([{ kind: 'task', title: 'Visit library', date: expect.any(String) }])
  expect(JSON.stringify(data)).not.toContain(id)
  expect(JSON.stringify(data)).not.toContain('private note')
  expect(box.textContent).toContain('Add task: Bring books')
  const tasks = () => useData.getState().tasks.filter((t) => t.title === 'Bring books')
  expect(tasks()).toHaveLength(0)
  await press()
  expect(tasks()).toHaveLength(1)
})

it('cancels stale questions and rejects a click after permissions changed', async () => {
  await setup()
  update({ on: true, share: true })
  const old = saved()
  render('First question')
  send.mockImplementationOnce((_, init) => new Promise((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error()))))
  await press()
  expect(box.textContent).toContain('Cancel')
  render('Second question')
  expect(send.mock.calls[1]![1]!.signal?.aborted).toBe(true)
  act(() => update({ share: false }))
  const read = vi.fn()
  await expect(ask(old, 'First question', read, signal)).rejects.toThrow(/Cancelled/)
  expect(read).not.toHaveBeenCalled()
  expect(send).toHaveBeenCalledTimes(2)
})

it.each([false, true])('keeps only the working key outside saved documents and exports, remember %s', async (remember) => {
  await setup(remember)
  const original = saved()
  const storage = remember ? localStorage : sessionStorage
  const path = 'pharos:secret:' + slotName(original.slot)
  expect(storage.getItem(path)).toContain(key)
  expect((remember ? sessionStorage : localStorage).getItem(path)).toBeNull()
  expect(JSON.stringify(await readSaved())).not.toContain(key)
  expect(JSON.stringify(buildExport(true))).not.toContain(key)
  expect(JSON.stringify(original)).not.toContain(key)
  send.mockResolvedValueOnce(Response.json({ error: 'fixture-replacement' }, { status: 401 }))
  await expect(testConnection('custom', original.base, 'fixture-replacement', remember, signal)).rejects.toThrow(/rejected the key/)
  expect(saved()).toEqual(original)
  expect(storage.getItem(path)).toContain(key)
  expect(Object.keys(storage).filter((n) => n.includes('secret:link.model-'))).toEqual([path])
  await remove()
  expect(storage.getItem(path)).toBeNull()
  expect(saved()).toBeNull()
})
