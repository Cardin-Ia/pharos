import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, extname, isAbsolute } from 'node:path'
import type { Step } from '../src/core/types'
import type { Result } from '../src/platform/types'

interface Dependencies {
  os: NodeJS.Platform
  openPath(path: string): Promise<string>
  request(step: Extract<Step, { type: 'request' }>): Promise<Result<string>>
}
interface Launch { file: string; args: string[]; shell?: boolean; cwd?: string }

const bad = (error: string): Result<string> => ({ ok: false, error })
const good = (data = ''): Result<string> => ({ ok: true, data })
const LIMIT = 64_000
const PATIENCE = 5 * 60_000

/** Splits on spaces, keeping "quoted parts" whole. */
export const splitArgs = (text = '') => [...text.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]!)

/** How each system opens an app. The name and its arguments never pass through a shell. */
export function appLaunch(os: NodeJS.Platform, target: string, args?: string): Launch {
  const list = splitArgs(args)
  if (os === 'darwin') return { file: '/usr/bin/open', args: ['-a', target, ...(list.length ? ['--args', ...list] : [])] }
  if (os === 'win32' && !isAbsolute(target)) {
    // Start-Process also finds Start menu names like "notepad" and "ms-settings:". The values travel as base64, not as script text.
    const b64 = (s: string) => `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(s).toString('base64')}'))`
    const script = `$ErrorActionPreference='Stop'; Start-Process -FilePath (${b64(target)})${args?.trim() ? ` -ArgumentList (${b64(args)})` : ''}`
    return { file: 'powershell.exe', args: ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')] }
  }
  return { file: target, args: list }
}

export function scriptLaunch(os: NodeJS.Platform, path: string, args?: string): Launch {
  const list = splitArgs(args)
  const cwd = dirname(path)
  switch (extname(path).toLowerCase()) {
    case '.ps1': return { file: os === 'win32' ? 'powershell.exe' : 'pwsh', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path, ...list], cwd }
    case '.bat': case '.cmd': return { file: `"${path}" ${args ?? ''}`, args: [], shell: true, cwd }
    case '.sh': return { file: os === 'win32' ? 'bash' : '/bin/sh', args: [path, ...list], cwd }
    case '.zsh': return { file: 'zsh', args: [path, ...list], cwd }
    case '.py': return { file: os === 'win32' ? 'py' : 'python3', args: [path, ...list], cwd }
    case '.js': case '.mjs': case '.cjs': return { file: 'node', args: [path, ...list], cwd }
    case '.scpt': case '.applescript': return { file: '/usr/bin/osascript', args: [path, ...list], cwd }
    default: return { file: path, args: list, cwd }
  }
}

/**
 * Starts a program. When its output matters this waits for the end, up to five minutes.
 * Otherwise it only waits long enough to catch a quick failure and leaves the program running.
 */
export function launch({ file, args, shell, cwd }: Launch, output: boolean, grace = 1500, patience = PATIENCE): Promise<Result<string>> {
  return new Promise((done) => {
    let text = ''
    let child
    try {
      child = spawn(file, args, { shell, cwd: cwd || undefined, windowsHide: true, detached: !output && process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e) { return done(bad((e as Error).message)) }
    const add = (b: Buffer) => { if (text.length < LIMIT) text += b.toString('utf8') }
    child.stdout.on('data', add)
    child.stderr.on('data', add)
    const timer = setTimeout(() => {
      if (output) { child.kill(); done(bad(`Stopped after ${Math.round(patience / 60_000)} minutes.`)) }
      else { child.unref(); done(good()) }
    }, output ? patience : grace)
    child.on('error', (e: NodeJS.ErrnoException) => { clearTimeout(timer); done(bad(e.code === 'ENOENT' ? `Could not find ${shell ? 'that' : file}.` : e.message)) })
    child.on('close', (code) => {
      clearTimeout(timer)
      const said = text.length >= LIMIT ? `${text.slice(0, LIMIT)}\n(cut short)` : text
      done(code === 0 ? good(said.trim() || 'Done. It printed nothing.') : bad(`It ended with code ${code}.${said.trim() ? ` ${said.trim().slice(-300)}` : ''}`))
    })
  })
}

/** Runs one approved step. Only the registry calls this, with its own stored copy. */
export function createExecutor({ os, openPath, request }: Dependencies) {
  return async (s: Step): Promise<Result<string>> => {
    switch (s.type) {
      case 'app': return launch(appLaunch(os, s.target, s.args), false)
      case 'file': { const error = await openPath(s.path); return error ? bad(error) : good() }
      case 'command':
        if (s.cwd && !existsSync(s.cwd)) return bad(`There is no folder ${s.cwd}.`)
        return launch({ file: s.command, args: [], shell: true, cwd: s.cwd }, !!s.showOutput)
      case 'script': return existsSync(s.path) ? launch(scriptLaunch(os, s.path, s.args), false) : bad(`There is no file ${s.path}.`)
      case 'request': return request(s)
      default: return bad('That step does not run here.')
    }
  }
}
