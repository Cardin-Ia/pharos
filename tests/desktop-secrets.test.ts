import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createSecrets } from '../electron/secrets'
import { appLaunch, launch, ownPath, scriptLaunch, splitArgs } from '../electron/steps'

const flip = (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x5a))
function setup(available = true) {
  const dir = mkdtempSync(join(tmpdir(), 'pharos-'))
  const path = join(dir, 'keys.json')
  const vault = { available: () => available, encrypt: (t: string) => flip(Buffer.from(t)), decrypt: (b: Buffer) => flip(b).toString() }
  return { dir, path, vault, open: () => createSecrets({ path, vault }) }
}

describe('stored keys', () => {
  it('are encrypted on disk, survive a restart and are only listed by name', async () => {
    const { open, path, dir } = setup()
    expect(await open().set('github', 'ghp_topsecret')).toEqual({ ok: true, data: true })
    expect(readFileSync(path, 'utf8')).not.toContain('topsecret')
    if (process.platform !== 'win32') expect(statSync(path).mode & 0o077).toBe(0)
    expect(readdirSync(dir)).toEqual(['keys.json'])
    expect(open().get('github')).toBe('ghp_topsecret')
    expect(open().present()).toEqual({ github: true, ical: false, anthropicAdmin: false, openaiAdmin: false, xaiManagement: false, gmail: false })
  })
  it('are refused without system encryption, and never written in the clear', async () => {
    const { open, dir } = setup(false)
    expect((await open().set('github', 'x')).ok).toBe(false)
    expect(readdirSync(dir)).toEqual([])
  })
  it('cannot be set under other names, including the ones main uses for itself', async () => {
    const s = setup().open()
    for (const n of ['main.webhook', '__proto__', 'constructor', 'deck.', 'deck.a/b', '']) expect((await s.set(n as 'github', 'x')).ok).toBe(false)
    expect(s.get('constructor')).toBe(null)
    expect((await s.set('deck.abc_1', 'v')).ok).toBe(true)
  })
  it('keep the old value when saving fails, and all go on erase', async () => {
    const { open, path, dir } = setup()
    const s = open()
    await s.set('ical', 'one'); s.own.set('webhook', 'token')
    s.erase()
    expect(readdirSync(dir)).toEqual([]); expect(s.get('ical')).toBe(null); expect(s.own.get('webhook')).toBe(null)
    await s.set('ical', 'two')
    rmSync(dir, { recursive: true })
    expect((await s.set('ical', 'three')).ok).toBe(false)
    expect(s.get('ical')).toBe('two')
    expect(path).toContain('keys.json')
  })
  it('read as missing when the file or a value is damaged', () => {
    const { open, path, vault } = setup()
    writeFileSync(path, '{"github":"AAAA'); expect(open().get('github')).toBe(null)
    writeFileSync(path, '{"github":"AAAA"}'); vault.decrypt = () => { throw new Error('no') }; expect(open().get('github')).toBe(null)
  })
})

describe('starting programs', () => {
  it('never puts an app name or its arguments into script text', () => {
    const l = appLaunch('win32', "x'; calc; '", '"; calc')
    const script = Buffer.from(l.args.at(-1)!, 'base64').toString('utf16le')
    expect(script).not.toContain('calc')
    expect(appLaunch('darwin', 'Safari; rm', '--a "b c"').args).toEqual(['-a', 'Safari; rm', '--args', '--a', 'b c'])
    expect(splitArgs(`a "b c" 'd e' f`)).toEqual(['a', 'b c', 'd e', 'f'])
    expect(scriptLaunch('linux', '/x/go.py', 'a b')).toMatchObject({ args: ['/x/go.py', 'a', 'b'], cwd: '/x' })
  })
  it('opens a Windows app like a double click, from its own folder', () => {
    const words = (l: { args: string[] }) => [...Buffer.from(l.args.at(-1)!, 'base64').toString('utf16le').matchAll(/FromBase64String\('([^']*)'\)/g)].map((m) => Buffer.from(m[1], 'base64').toString())
    expect(words(appLaunch('win32', 'C:\\Games\\Fun Time\\play.lnk', '-w "a b"'))).toEqual(['C:\\Games\\Fun Time\\play.lnk', '-w "a b"', 'C:\\Games\\Fun Time'])
    expect(words(appLaunch('win32', 'notepad'))).toEqual(['notepad'])
    expect(words(scriptLaunch('win32', 'C:\\x\\tool.exe'))[0]).toBe('C:\\x\\tool.exe')
  })
  it.skipIf(process.platform === 'win32')('takes the search path from the shell of the person', async () => {
    const before = process.env.PATH
    const dir = mkdtempSync(join(tmpdir(), 'pharos-shell-')), shell = join(dir, 'shell')
    writeFileSync(shell, '#!/bin/sh\necho "Welcome back"\nPATH="/my/tools:$PATH"\neval "$2"\n', { mode: 0o755 })
    try { await ownPath(shell); expect(process.env.PATH).toBe(`/my/tools:${before}`) } finally { process.env.PATH = before; rmSync(dir, { recursive: true }) }
  })
  it('shows output, reports failures, and stops what never ends', async () => {
    const node = (code: string) => ({ file: process.execPath, args: ['-e', code] })
    expect(await launch(node('console.log("hi")'), true)).toEqual({ ok: true, data: 'hi' })
    expect(await launch(node('console.error("oh no"); process.exit(3)'), true)).toMatchObject({ ok: false, error: expect.stringContaining('code 3. oh no') })
    expect((await launch({ file: 'no-such-program-here', args: [] }, false)).ok).toBe(false)
    expect(await launch(node('setInterval(()=>{},1e3)'), true, 10, 300)).toMatchObject({ ok: false })
  })
})
