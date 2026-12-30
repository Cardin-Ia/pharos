import { mkdir, mkdtemp, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, expect, it, vi } from 'vitest'
import { createDownloads } from '../electron/downloads'
import { createSuggestions, localPath } from '../electron/suggestions'

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})

async function setup() {
  const home = await mkdtemp(join(tmpdir(), 'pharos-test-'))
  roots.push(home)
  const folder = join(home, 'Downloads'), project = join(home, 'Project')
  await mkdir(folder)
  await mkdir(join(project, 'docs'), { recursive: true })
  await mkdir(join(project, '.git'))
  const file = join(project, 'docs', 'my notes.txt')
  await writeFile(file, '')
  const clips = [{ id: 'one', text: pathToFileURL(file).href, at: 1 }]
  const open = vi.fn(async (_path: string) => ''), reveal = vi.fn(), confirm = vi.fn(async () => true)
  const suggestions = createSuggestions({ home, folder, clips: () => clips, open, reveal, confirm,
    downloads: createDownloads({ folder, ask: async () => false }).list })
  const rows = async () => {
    const result = await suggestions.list()
    if (!result.ok) throw new Error(result.error)
    return result.data
  }
  return { suggestions, open, confirm, reveal, rows, project, file, clips, folder }
}

it('offers the project, a copied path and completed downloads without sending full paths to the page', async () => {
  const { suggestions, open, reveal, rows, project, file, clips, folder } = await setup()
  await writeFile(join(folder, 'setup.exe'), '')
  await writeFile(join(folder, 'waiting.part'), '')
  const items = await rows()
  expect(items.map(i => i.name)).toEqual(['my notes.txt', 'Project', 'setup.exe'])
  expect(JSON.stringify(items)).not.toContain(project)
  await suggestions.use(items[1].id)
  expect(open).toHaveBeenCalledWith(project)
  await suggestions.use(items[2].id)
  expect(reveal).toHaveBeenCalledWith(join(folder, 'setup.exe'))
  clips.length = 0
  expect((await suggestions.use(items[0].id)).ok).toBe(false)
  expect((await suggestions.use(file)).ok).toBe(false)
  expect(open).toHaveBeenCalledTimes(1)
})

it('counts successful opens, forgets them on reset and checks again after confirmation', async () => {
  const { suggestions, open, rows, file, clips, confirm } = await setup()
  const first = (await rows())[0]
  await suggestions.use(first.id)
  clips.length = 0
  suggestions.opened(file)
  const frequent = (await rows())[0]
  expect(frequent.reason).toContain('2 times')
  confirm.mockImplementationOnce(async () => {
    await rename(file, file + '.old')
    await writeFile(file, 'replacement')
    return true
  })
  expect((await suggestions.use(frequent.id)).ok).toBe(false)
  expect(open).toHaveBeenCalledTimes(1)
  suggestions.clear()
  expect(await rows()).toEqual([])
})

it('ignores remote links, hidden paths and links through a different directory', async () => {
  const { rows, file, clips, project } = await setup()
  for (const value of ['file://server/share/report', '//server/share', 'https://example.org', 'relative.txt']) expect(localPath(value)).toBeUndefined()
  await symlink(join(project, 'docs'), join(project, 'alias'), 'junction')
  clips[0].text = file.replace('docs', 'alias')
  expect(await rows()).toEqual([])
  clips[0].text = join(project, '.git')
  expect(await rows()).toEqual([])
})
