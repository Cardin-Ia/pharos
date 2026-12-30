import { execFile, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, extname, win32 } from 'node:path'
import type { Step } from '../src/core/types'
import type { Result } from '../src/platform/types'

interface Dependencies {
  os: NodeJS.Platform
  openPath(path: string): Promise<string>
  request(step: Extract<Step, { type: 'request' }>): Promise<Result<string>>
  copy(text: string): void | Promise<void>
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
  if (os === 'win32') {
    // Start-Process opens it the way a double click does, so shortcuts, "notepad" and "ms-settings:" work too and the window
    // is in sight. The values travel as base64, not as script text.
    const b64 = (s: string) => `[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${Buffer.from(s).toString('base64')}'))`
    // Without the first part, Windows sends its own loading progress back as if it were the app's output.
    const script = `$ProgressPreference = 'SilentlyContinue'; $ErrorActionPreference='Stop'; Start-Process -FilePath (${b64(target)})${args?.trim() ? ` -ArgumentList (${b64(args)})` : ''}${win32.isAbsolute(target) ? ` -WorkingDirectory (${b64(win32.dirname(target))})` : ''}`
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
    default: return os === 'win32' ? appLaunch(os, path, args) : { file: path, args: list, cwd }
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

let asked: Promise<void> | undefined
/** Mac apps start with a bare search path, so "node" or "code" would not be found. This asks the person's own shell for theirs, once. */
export const ownPath = (shell = process.env.SHELL || '/bin/zsh') => (asked ??= new Promise((done) => {
  execFile(shell, ['-ilc', 'printf "<path>%s</path>" "$PATH"'], { timeout: 5000 }, (_, out) => {
    const path = /<path>(.+)<\/path>/s.exec(String(out))?.[1]
    if (path) process.env.PATH = path
    done()
  }).stdin?.end()
}))

/** Runs one approved step. Only the registry calls this, with its own stored copy. */
export function createExecutor({ os, openPath, request, copy }: Dependencies) {
  return async (s: Step): Promise<Result<string>> => {
    if (os === 'darwin' && (s.type === 'command' || s.type === 'script')) await ownPath()
    // PowerShell takes a while to start, and ends by itself as soon as the app is open.
    const grace = os === 'win32' ? 10_000 : undefined
    switch (s.type) {
      case 'app': return launch(appLaunch(os, s.target, s.args), false, grace)
      case 'file': { const error = await openPath(s.path); return error ? bad(error) : good() }
      case 'command':
        if (s.cwd && !existsSync(s.cwd)) return bad(`There is no folder ${s.cwd}.`)
        return launch({ file: s.command, args: [], shell: true, cwd: s.cwd }, !!s.showOutput)
      case 'script': return existsSync(s.path) ? launch(scriptLaunch(os, s.path, s.args), false) : bad(`There is no file ${s.path}.`)
      case 'request': return request(s)
      case 'copy': await copy(s.text); return good()
      default: return bad('That step does not run here.')
    }
  }
}
