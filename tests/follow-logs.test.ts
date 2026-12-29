// @vitest-environment happy-dom
import 'fake-indexeddb/auto'
import { beforeEach, expect, it, vi } from 'vitest'
import { importLogs } from '../src/core/tokens/importer'

const drawer = vi.hoisted(() => {
  Object.assign(globalThis, { showDirectoryPicker: async () => null })
  return { folders: [] as unknown[] }
})
vi.mock('../src/store/pictures', async (original) => ({ ...(await original<object>()), takeFromDrawer: async () => drawer.folders, keepInDrawer: async () => {} }))
vi.stubGlobal('Worker', class {
  onmessage?: (e: { data: unknown }) => void
  postMessage(files: never) { void importLogs(files).then((result) => this.onmessage?.({ data: { result } })) }
  terminate() {}
})
const { readFolders, useFolders } = await import('../src/engine/logs')
const { useBulk } = await import('../src/store/data')
const { useUi } = await import('../src/store/ui')

const reply = (id: string, tokens: number) => `${JSON.stringify({ type: 'assistant', sessionId: id, requestId: id, timestamp: '2026-12-01T10:00:00Z', message: { id, model: 'claude-opus-5-6', usage: { input_tokens: tokens, output_tokens: 0 } } })}\n`
const file = (name: string, body: BlobPart) => ({ kind: 'file' as const, name, getFile: async () => new File([body], name, { lastModified: 1 }) })
const TORN = new Uint8Array([40, 181, 47, 253, 1, 2, 3])
const holds = (...list: unknown[]) => { drawer.folders = [{ kind: 'directory', name: 'logs', values: async function* () { yield* list }, queryPermission: async () => 'granted', requestPermission: async () => 'granted' }] }
const total = () => useBulk.getState().imported?.buckets.reduce((n, b) => n + b.input, 0)
const trouble = () => useFolders.getState().trouble
beforeEach(() => { localStorage.clear(); useBulk.setState({ imported: null }); useFolders.setState({ trouble: null, busy: null }) })

it('keeps the earlier totals when a followed log cannot be read any more, and says which', async () => {
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl', reply('b', 20))); await readFolders(false)
  expect(total()).toBe(30); expect(trouble()).toBeNull()
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl.zst', TORN)); await readFolders(false)
  expect(total()).toBe(30); expect(trouble()).toContain('two.jsonl.zst could not be read')
  // Nothing was counted, so it looks again although the folder is the same.
  holds(file('one.jsonl', reply('a', 10)), { ...file('two.jsonl', ''), getFile: async () => { throw new DOMException('locked', 'NotReadableError') } }); await readFolders(false)
  expect(total()).toBe(30); expect(trouble()).toContain('two.jsonl could not be read')
  // Readable again and the same as before, and then with something new in it.
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl', reply('b', 20))); await readFolders(false)
  expect(total()).toBe(30); expect(trouble()).toBeNull()
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl', reply('b', 250))); await readFolders(false)
  expect(total()).toBe(260); expect(trouble()).toBeNull()
})
it('does not count less because rows are damaged, and goes on counting when there is more', async () => {
  holds(file('one.jsonl', reply('a', 10) + reply('b', 20))); await readFolders(false)
  holds(file('one.jsonl', `${reply('a', 10)}{"type":"assistant","message":{"usage":{"inp\n`)); await readFolders(false)
  expect(total()).toBe(30); expect(trouble()).toContain('one.jsonl')
  holds(file('one.jsonl', `${reply('a', 10)}{"type":"assistant","message":{"usage":{"inp\n${reply('b', 20)}${reply('c', 5)}`)); await readFolders(false)
  expect(total()).toBe(35); expect(trouble()).toBeNull()
})
it('uses the rest after a yes, and does not ask about that same file again', async () => {
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl', reply('b', 20))); await readFolders(false)
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl.zst', TORN))
  const done = readFolders(true)
  await vi.waitFor(() => expect(useUi.getState().ask?.code).toContain('two.jsonl.zst'))
  useUi.getState().ask!.done(true); await done
  expect(total()).toBe(10); expect(trouble()).toContain('not in these totals')
  holds(file('one.jsonl', reply('a', 10) + reply('c', 5)), file('two.jsonl.zst', TORN)); await readFolders(false)
  expect(total()).toBe(15)
})
it('a file that is no log is nothing to worry about', async () => {
  holds(file('one.jsonl', reply('a', 10)), file('notes.jsonl', '{"a":1}\n')); await readFolders(false)
  expect(total()).toBe(10); expect(trouble()).toBeNull()
})
it('misses a file that was counted before and is no log at all any more', async () => {
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl', reply('b', 20))); await readFolders(false)
  // Garbled from the first letter on, or emptied. The other one has grown by more than that.
  for (const junk of ['\u0000\u0000\u0000\n', '']) {
    holds(file('one.jsonl', reply('a', 10) + reply('c', 500)), file('two.jsonl', junk)); await readFolders(false)
    expect(total()).toBe(30); expect(trouble()).toContain('two.jsonl could not be read')
  }
  // Going on without it is a choice, and it stays said.
  const done = readFolders(true); await vi.waitFor(() => expect(useUi.getState().ask?.code).toContain('two.jsonl')); useUi.getState().ask!.done(true); await done
  expect(total()).toBe(510); expect(trouble()).toContain('two.jsonl could not be read'); await readFolders(false); expect(trouble()).toContain('two.jsonl could not be read')
})
it('misses rows of one file also when another one has grown by more', async () => {
  holds(file('one.jsonl', reply('a', 10)), file('two.jsonl', reply('b', 20) + reply('d', 5))); await readFolders(false); expect(total()).toBe(35)
  holds(file('one.jsonl', reply('a', 10) + reply('c', 500)), file('two.jsonl', `{"type":"assistant","message":{"usage":{"inp\n${reply('d', 5)}`)); await readFolders(false)
  expect(total()).toBe(35); expect(trouble()).toContain('two.jsonl'); expect(trouble()).not.toContain('one.jsonl')
})
