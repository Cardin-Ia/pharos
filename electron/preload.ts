import { contextBridge, ipcRenderer } from 'electron'
import type { Platform, Role } from '../src/platform/types'

const role = (process.argv.find((a) => a.startsWith('--role='))?.slice(7) ?? 'main') as Role
/** One door. The desktop side checks the name, the window it came from and every value. */
const call = (name: string, ...args: unknown[]): Promise<any> => ipcRenderer.invoke('pharos', name, ...args)
const tell = (name: string, ...args: unknown[]) => void call(name, ...args).catch(() => {})
const EVENTS = ['tick', 'incoming', 'hotkey', 'mode', 'verb', 'gone', 'joined', 'phones', 'front', 'current', 'ended', 'screens', 'permissions', 'seated']
let seated = false
ipcRenderer.on('pharos:seated', (_, on) => { seated = on === true })
const mac = process.platform === 'darwin'

// Native copy, cut and paste events can bypass the browser clipboard API.
let clipboardAllowed = false
let heardAccess = false
ipcRenderer.on('pharos:clipboardAccess', (_, on) => { heardAccess = true; clipboardAllowed = on === true })
window.addEventListener('DOMContentLoaded', () => {
  void call('canUseClipboard').then(on => { if (!heardAccess) clipboardAllowed = on === true }, () => {})
}, { once: true })
for (const event of ['cut', 'copy', 'paste']) window.addEventListener(event, e => {
  if (!clipboardAllowed) { e.preventDefault(); e.stopImmediatePropagation() }
}, true)

const bridge: Platform = {
  os: process.platform as Platform['os'],
  role,
  caps: {
    desktop: true, secureSecrets: true, tray: true, hotkeys: true, commands: true, stats: true,
    nowPlaying: mac || process.platform === 'win32', logs: true, webhook: true, phone: true, system: mac || process.platform === 'win32', gmail: true, usageApi: true,
  },
  openUrl: (url) => tell('openUrl', url),
  erase: () => call('erase'),
  setMode: (mode) => call('setMode', mode),
  floating: (s) => tell('floating', s),
  screens: () => call('screens'),
  secrets: { set: (n, v) => call('secrets.set', n, v), clear: (n) => call('secrets.clear', n), present: () => call('secrets.present') },
  deck: {
    approve: (a, rules) => call('deck.approve', a, rules), approvals: () => call('deck.approvals'), sync: (list) => tell('deck.sync', list),
    begin: (id, half, via, rules) => call('deck.begin', id, half, via, rules), runStep: (run, i) => call('deck.runStep', run, i),
  },
  signIn: (link, source, client, secret) => call('signIn', link, source, client, secret),
  finishSignIn: (link, remember) => call('finishSignIn', link, remember),
  signOut: (link) => call('signOut', link),
  school: (what) => call('school', what),
  control: (link, source, command, value) => call('control', link, source, command, value),
  ask: (link, ask) => call('ask', link, ask),
  keep: (name, value, hosts) => call('keep', name, value, hosts),
  // Buttons with a web request go through runStep, where the approved copy is used.
  request: async () => ({ ok: false, error: 'That request has to be a saved button.' }),
  calendar: (from, to) => call('calendar', from, to),
  github: (user) => call('github', user),
  githubSignIn: { start: () => call('github.start'), finish: (link) => call('github.finish', link), cancel: () => tell('github.cancel') },
  mail: { connect: (id, secret) => call('mail.connect', id, secret), fetch: (q) => call('mail.fetch', q) },
  tokens: () => call('tokens'),
  officialUsage: (p, days, team) => call('officialUsage', p, days, team),
  stats: () => call('stats'), running: () => call('running'),
  local: {
    canUseClipboard: () => call('canUseClipboard'),
    drives: () => call('drives'), gpu: () => call('gpu'), servers: () => call('servers'), blue: () => call('blue'),
    clips: () => call('clips'), clip: (what, id) => call('clip', what, id), clipboard: (text) => call('clipboard', text), shot: () => call('shot'),
    appTime: () => call('appTime'), clearAppTime: () => call('appTime.clear'),
    suggestions: () => call('suggestions'), useSuggestion: (id) => call('suggestions.use', id),
    downloads: () => call('downloads'), tidyDownloads: (names) => call('downloads.tidy', names), undoDownloads: () => call('downloads.undo'),
  },
  media: { read: () => call('media.read'), send: (c, value) => call('media.send', c, value) },
  workspace: { other: action => call('workspace.other', action), snapshot: () => call('workspace.snapshot'), restore: (boxes) => call('workspace.restore', boxes) },
  appSounds: (change) => call('appSounds', change),
  volume: (cmd) => call('volume', cmd),
  watchFront: (on, ending) => tell('watchFront', on, ending),
  settings: { get: () => call('settings.get'), set: (p) => call('settings.set', p) },
  hotkeys: (list) => call('hotkeys', list),
  webhookToken: (rotate) => call('webhookToken', rotate),
  mirror: { info: (fresh) => call('mirror.info', fresh), revoke: (id) => call('mirror.revoke', id), publish: (s) => tell('mirror.publish', s) },
  phone: { info: (fresh) => call('phone.info', fresh), revoke: (id) => call('phone.revoke', id), publish: (s) => tell('phone.publish', s) },
  notify: (n) => tell('notify', n),
  win: (cmd) => tell('win', cmd),
  pop: { open: (show, size) => call('pop.open', show, size), close: (show) => call('pop.close', show) },
  buddyInput: (open) => tell('buddyInput', open),
  solid: (on) => tell('solid', on),
  on: (event: string, cb: (x: any) => unknown) => {
    if (event === 'seated') cb(seated)
    if (!EVENTS.includes(event)) return () => {}
    // Somebody with a phone in their hand waits to hear what came of it.
    const verb = (x: any) => void Promise.resolve(cb(x)).catch(() => 'That did not work.').then((error) => tell('phone.done', x.n, error))
    const heard = (_: unknown, data: unknown) => (event === 'verb' ? verb(data) : cb(data))
    ipcRenderer.on(`pharos:${event}`, heard)
    return () => { ipcRenderer.removeListener(`pharos:${event}`, heard) }
  },
}
contextBridge.exposeInMainWorld('pharos', bridge)
