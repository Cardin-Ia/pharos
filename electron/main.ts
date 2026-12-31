import { readFile } from 'node:fs/promises'
import { join, normalize, sep } from 'node:path'
import { app, clipboard, desktopCapturer, dialog, globalShortcut, ipcMain, Menu, nativeImage, net, Notification, powerMonitor, protocol, safeStorage, screen, session, shell, systemPreferences, Tray } from 'electron'
import { appWindows } from './app-windows'
import { appSounds } from './mixer'
import { fetchGitHub } from '../src/core/github'
import { parseICal } from '../src/core/ical'
import { safeUrl } from '../src/core/notify'
import { fillHeaders } from '../src/core/secrets'
import type { Action, Mode } from '../src/core/types'
import { MAY } from '../src/link/words'
import type { DesktopSettings, Platform, Result, Role } from '../src/platform/types'
import { createDeckRegistry, createOrigins, type RuleWords } from './deck'
import { jsonFile } from './files'
import { copiedFile, createClips } from './clips'
import { clipboardText, defaults as permissionDefaults, filesOff, permissions } from './permissions'
import { createSuggestions } from './suggestions'
import { createDownloads } from './downloads'
import { keyName, trial } from '../src/connect/gate'
import { createGitHubSignIn } from './github'
import { createAsk } from './ask'
import { createSchool, TRIAL } from './school'
import { createGmail } from './gmail'
import { createParts } from './parts'
import { createErrands } from './phone'
import { createExecutor } from './steps'
import { createWindows } from './windows'

const mac = process.platform === 'darwin'
const pages = join(__dirname, '../dist-desktop')
const iconFile = (name: string) => join(__dirname, '../build', name)
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', json: 'application/json', webmanifest: 'application/manifest+json', wasm: 'application/wasm', glb: 'model/gltf-binary', webp: 'image/webp', jpg: 'image/jpeg' }
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob: https://www.githubstatus.com https://status.openai.com https://status.claude.com https://www.vercel-status.com https://www.cloudflarestatus.com https://status.npmjs.org https://www.netlifystatus.com https://status.supabase.com https://www.dockerstatus.com https://discordstatus.com https://www.notion-status.com https://linearstatus.com https://api.open-meteo.com https://geocoding-api.open-meteo.com; worker-src 'self' blob:; frame-src https:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"

// The worker that makes the natural voices is the only file that may run WebAssembly and reach the hosts they are downloaded from.
const VOICE_CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://cdn.jsdelivr.net"

// A separate folder can be given for tests, so they never touch real data.
const testing = !app.isPackaged && !!process.env.PHAROS_DATA
if (testing) app.setPath('userData', process.env.PHAROS_DATA!)
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])
app.setAppUserModelId('io.github.cardin-ia.pharos')

if (!app.requestSingleInstanceLock()) app.quit()
else void app.whenReady().then(start)

function start() {
  const data = (name: string) => join(app.getPath('userData'), name)
  if (testing && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true)
  const windows = createWindows(iconFile('icon.png'), jsonFile(data('pops.json'), {}))
  const settingsFile = jsonFile<Partial<DesktopSettings> & { version?: number }>(data('desktop.json'), {})
  const defaults: DesktopSettings = { launchAtLogin: false, startHidden: false, webhook: { enabled: false, port: 4271 }, phone: { enabled: false, port: 4272 }, site: { enabled: false, port: 4273 }, ...permissionDefaults }
  // desktop.json v1 had no mirror. Preserve all existing ports and permissions.
  const saved = { mirror: { enabled: false, port: 4274 }, ...defaults, ...settingsFile.load() }
  let settings: DesktopSettings = { ...saved, ...permissions(saved, {}) }
  let clipboardVersion = 0

  serve()
  guard(() => settings.clipboardAccess)

  const openUrl = (raw: unknown) => { const u = typeof raw === 'string' && safeUrl(raw); if (u) void shell.openExternal(u) }
  const get = ((url: string, init?: RequestInit) => net.fetch(url, init)) as typeof fetch

  const origins = createOrigins()
  const { from } = origins
  const errands = createErrands((x) => windows.send('main', 'verb', x))

  /** Whether a page wants to know which app is in front. Counting the time of apps needs it too, and tells nobody. */
  let asked = { front: false, ending: false }
  const parts = createParts({
    data, fetch: get, phoneHost: testing ? process.env.PHAROS_PHONE_HOST : undefined,
    self: () => app.getAppMetrics().reduce((a, m) => ({ cpu: a.cpu + m.cpu.percentCPUUsage / 100, mem: a.mem + m.memory.workingSetSize * 1024 }), { cpu: 0, mem: 0 }),
    vault: {
      // Linux without a keyring only scrambles, which does not count as safe.
      available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text' || testing),
      encrypt: (text) => safeStorage.encryptString(text), decrypt: (bytes) => safeStorage.decryptString(bytes),
    },
    incoming: (body) => windows.send('main', 'incoming', body),
    current: name => { if (settings.windowInfo && asked.front) windows.send('main', 'current', name) },
    icon: join(__dirname, '../dist-desktop/icon-180.png'), front: (name) => { if (settings.windowInfo && asked.front) windows.tell('front', name) }, closed: (name) => { if (settings.windowInfo && asked.ending) windows.tell('ended', name) },
    idle: () => powerMonitor.getSystemIdleTime(), ourselves: () => windows.focused(), full: (on) => windows.cover(on),
    link: {
      // Only the website itself. A test may bring its own address.
      sites: ['https://cardin-ia.github.io', ...(testing && process.env.PHAROS_SITE ? [process.env.PHAROS_SITE] : [])],
      act: (v, d, once) => errands.ask(v, once === undefined ? undefined : `${d.id} ${once}`, { by: d.id, ...(v.do === 'press' && { press: from({ kind: 'phone', id: v.id, device: d.id }) }) }),
      // Whatever it had under way ends here and in the page.
      gone: (ids) => { origins.drop(ids); deck.drop(ids); windows.send('main', 'gone', ids) },
      joined: (name) => windows.send('main', 'joined', name),
      watching: (n) => windows.send('main', 'phones', n),
      allow: async (name, site) => (await dialog.showMessageBox({ type: 'question', title: 'Pharos', noLink: true, defaultId: 1, cancelId: 1, message: `Let "${name}" use Pharos on this computer?`, detail: `It is a website or a program: ${site}\n\n${MAY.sees}\n\n${MAY.does}\n\nYou can remove it in Settings, under Phone.`, buttons: ['Let it in', 'Cancel'] })).response === 0,
    },
  })

  const request: Platform['request'] = async (s) => {
    try {
      const r = await get(s.url, { method: s.method, headers: fillHeaders(s.headers, parts.secrets.get), body: s.method === 'GET' ? undefined : s.body, signal: AbortSignal.timeout(20_000) })
      return r.ok ? { ok: true, data: `Answered ${r.status}` } : { ok: false, error: `The server answered ${r.status}.` }
    } catch { return { ok: false, error: 'That address could not be reached.' } }
  }

  const otherWindows = appWindows(
    () => settings.windowInfo,
    () => JSON.stringify(screen.getAllDisplays().map(d => [d.id, d.workArea, d.scaleFactor])),
    async count => (await dialog.showMessageBox({
      type: 'question', title: 'Pharos', message: 'Restore positions for up to ' + count + ' windows in other apps?',
      detail: 'This moves and resizes windows in apps that are still open. Nothing will open or close.',
      buttons: ['Restore positions', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true,
    })).response === 0,
  )
  const follow = () => parts.system.watch(settings.windowInfo && (asked.front || settings.appTime), settings.windowInfo && asked.ending)
  const clips = createClips({
    readText: () => clipboard.readText(), writeText: t => clipboard.writeText(t), has: f => clipboard.has(f),
    readFilePath: active => settings.fileWatching ? copiedFile(clipboard, () => active() && settings.fileWatching) : Promise.resolve(''),
  })
  const folder = testing && process.env.PHAROS_DOWNLOADS ? process.env.PHAROS_DOWNLOADS : app.getPath('downloads')
  const downloads = createDownloads({
    folder,
    ask: async (detail, n) => {
      const box: Electron.MessageBoxOptions = { type: 'question', title: 'Pharos', noLink: true, defaultId: 1, cancelId: 1, message: `Move ${n} file${n === 1 ? '' : 's'} into folders in Downloads?`, detail: `${detail}\n\nNothing is deleted or written over, and you can undo it.`, buttons: ['Move them', 'Cancel'] }
      const over = windows.visible() ? windows.main() : null
      return (await (over ? dialog.showMessageBox(over, box) : dialog.showMessageBox(box))).response === 0
    },
  })
  const suggestions = createSuggestions({
    home: app.getPath('home'), folder, clips: () => clips.read().list, downloads: downloads.list,
    confirm: async (detail) => (await dialog.showMessageBox({
      type: 'question', title: 'Pharos', message: 'Open this file in its usual app?', detail,
      buttons: ['Open file', 'Cancel'], defaultId: 1, cancelId: 1, noLink: true,
    })).response === 0,
    open: path => shell.openPath(path), reveal: path => shell.showItemInFolder(path),
  })
  const github = createGitHubSignIn({ fetch: get, open: openUrl, save: async (token, link) => {
    if (link) for (const at of [trial(link), link]) { const r = await links.keep(keyName(at, 'token'), token, ['api.github.com']); if (!r.ok) return r }
    return parts.secrets.set('github', token)
  } })
  async function shot(): Promise<Result<Uint8Array>> {
    if (mac && ['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus('screen'))) return { ok: false, error: 'macOS does not let Pharos see the screen. Allow it in System Settings, Privacy and Security, Screen Recording, and start Pharos again.' }
    try {
      return await windows.aside(async (): Promise<Result<Uint8Array>> => {
        const at = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
        const all = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: Math.round(at.size.width * at.scaleFactor), height: Math.round(at.size.height * at.scaleFactor) } })
        const picture = (all.find((s) => s.display_id === String(at.id)) ?? (all.length === 1 && screen.getAllDisplays().length === 1 ? all[0] : undefined))?.thumbnail
        return picture && !picture.isEmpty() ? { ok: true, data: new Uint8Array(picture.toPNG()) } : { ok: false, error: 'The screen could not be captured here.' }
      })
    } catch { return { ok: false, error: 'The screen could not be captured here.' } }
  }

  /** Whether something fills the screen is only looked at while buddies walk around on it. */
  const looksFull = () => parts.system.watchFull(settings.windowInfo && windows.roams() && windows.makesWay())

  const deck = createDeckRegistry({
    store: jsonFile<Action[]>(data('approvals.json'), []),
    execute: createExecutor({
      os: process.platform, request,
      openPath: async (p) => {
        const remember = settings.fileWatching
        const error = await shell.openPath(p)
        if (!error && remember && settings.fileWatching) suggestions.opened(p)
        return error
      },
      copy: async (t) => {
        if (!settings.clipboardAccess) throw new Error('Clipboard access is off in Settings under Desktop.')
        await clipboard.writeText(t)
      },
    }),
    async dialog(kind, detail) {
      const box: Electron.MessageBoxOptions = {
        type: 'warning', title: 'Pharos', noLink: true, defaultId: 1, cancelId: 1,
        message: kind === 'approve' ? 'Let this button do the following on your computer?' : 'Run this now?',
        detail, buttons: [kind === 'approve' ? 'Allow this button' : 'Run it', 'Cancel'],
      }
      const over = windows.visible() ? windows.main() : null
      const { response } = await (over ? dialog.showMessageBox(over, box) : dialog.showMessageBox(box))
      return response === 0
    },
  })

  const school = createSchool({ vault: parts.secrets.own })
  const links = createAsk({ open: (url) => shell.openExternal(url), vault: parts.secrets.own, fetch: school.through(get), get: parts.secrets.get, set: (n, v) => parts.secrets.set(n as `link.${string}`, v) })
  const gmail = createGmail({ fetch: get, open: openUrl, load: () => parts.secrets.get('gmail') ?? null, save: (v) => parts.secrets.set('gmail', v) })

  let list: Action[] = []
  function hotkeys(next: { id: string; keys: string }[]) {
    globalShortcut.unregisterAll()
    const taken: string[] = []
    for (const k of next) {
      const known = ['@palette', '@show', '@crew', '@shot'].includes(k.id) || list.some((a) => a.id === k.id && a.hotkey === k.keys)
      if (!known || !k.keys) continue
      const run = () => {
        if (k.id === '@show') windows.toggle()
        // In front it opens right there. From another app it comes to where the person is.
        else if (k.id === '@palette') { if (windows.focused()) windows.send('main', 'hotkey', { id: k.id }); else windows.bar() }
        else windows.send('main', 'hotkey', { id: k.id, press: from({ kind: 'hotkey', id: k.id, keys: k.keys }) })
      }
      let ok = false
      try { ok = globalShortcut.register(k.keys, run) } catch { /* Not a key combination this system knows. */ }
      if (!ok) taken.push(k.keys)
    }
    return taken
  }

  const notifications = new Set<Notification>()
  function apply(next: DesktopSettings, previous?: DesktopSettings) {
    if (!next.nativeNotifications) {
      for (const note of notifications) note.close()
      notifications.clear()
    }
    if (!next.clipboardAccess) clipboardVersion++
    if (next.clipboardAccess !== previous?.clipboardAccess) windows.clipboardAccess(next.clipboardAccess)
    if (previous?.clips && !next.clips) suggestions.invalidate()
    if (!next.fileWatching) {
      parts.stopLogs()
      downloads.stop()
      suggestions.clear()
    }
    if (!next.windowInfo && previous?.windowInfo) {
      otherWindows.clear()
      windows.perch(null, 0)
      parts.system.stop()
      windows.tell('front', '')
      windows.send('main', 'current', '')
      windows.cover(false)
    }
    // Only a packaged app has a stable path to start at login.
    if (app.isPackaged && next.launchAtLogin !== previous?.launchAtLogin) app.setLoginItemSettings({ openAtLogin: next.launchAtLogin, args: ['--at-login'] })
    clips.set(next.clips)
    parts.appTime.set(next.appTime)
    follow()
    looksFull()
  }
  // Merge each patch only after the previous save, even when two windows act together.
  let saving = Promise.resolve()
  function change(patch: Partial<DesktopSettings>) {
    const result = saving.then(() => save(patch))
    saving = result.then(() => {}, () => {})
    return result
  }
  async function save(patch: Partial<DesktopSettings>): Promise<Result<DesktopSettings>> {
    const port = (p: { enabled: boolean; port: number } | undefined, old: { enabled: boolean; port: number }) => {
      if (!p) return old
      if (!Number.isInteger(p.port) || p.port < 1024 || p.port > 65535) throw new Error('Pick a port from 1024 to 65535.')
      return { enabled: p.enabled === true, port: p.port }
    }
    try {
      const next: DesktopSettings = {
        launchAtLogin: patch.launchAtLogin ?? settings.launchAtLogin, startHidden: patch.startHidden ?? settings.startHidden,
        ...permissions(settings, patch),
        mirror: port(patch.mirror, settings.mirror!), webhook: port(patch.webhook, settings.webhook), phone: port(patch.phone, settings.phone), site: port(patch.site, settings.site),
      }
      if (patch.mirror || patch.phone || patch.webhook || patch.site) await parts.serve(next)
      settingsFile.save({ ...next, version: 2 })
      const previous = settings
      settings = next
      apply(next, previous)
      windows.send('main', 'permissions', next)
      return { ok: true, data: settings }
    } catch (e) {
      if (patch.mirror || patch.phone || patch.webhook || patch.site) await parts.serve(settings).catch(() => {})
      return { ok: false, error: (e as Error).message }
    }
  }

  let launched = false
  const hidden = settings.startHidden && (process.argv.includes('--at-login') || (mac && app.getLoginItemSettings().wasOpenedAtLogin))
  const MODES = ['dashboard', 'minimal', 'island', 'dock', 'deck', 'tray']

  type Handler = (role: Role, ...args: any[]) => unknown
  const anyone: Record<string, Handler> = {
    canUseClipboard: () => settings.clipboardAccess,
    openUrl: (_, url) => openUrl(url),
    setMode: (_, mode: Mode) => { if (!MODES.includes(mode)) return; windows.setMode(mode, !launched); launched = true; looksFull() },
    win: (role, cmd) => {
      const w = windows.get(role)
      if (cmd === 'show') windows.show()
      else if (cmd === 'minimize') w?.minimize()
      else if (cmd === 'maximize') { if (w?.isMaximized()) w.unmaximize(); else w?.maximize() }
      else if (cmd === 'close') w?.close()
      else if (cmd === 'quit') app.quit()
    },
    'pop.open': (_, show, size) => windows.pop(show, size),
    'pop.close': (_, show) => windows.closePop(show),
    screens: () => windows.screens(),
    'deck.begin': (_, id: string, half?: 'off', via?: unknown, rules?: RuleWords) => {
      const source = origins.take(id, via)
      return source ? deck.begin(id, source, half === 'off' ? 'off' : undefined, rules) : { ok: false, error: 'That press came too late. Try again.' }
    },
    'deck.runStep': (_, run: string, i: number) => deck.runStep(run, i),
    'media.send': (_, cmd, value) => parts.media.send(cmd, value),
    volume: (_, cmd) => parts.system.volume(cmd && typeof cmd === 'object' ? cmd : undefined),
    // The names of programs and what they use, for the system widget in a window of its own.
    running: () => parts.running(),
    drives: () => parts.local.drives(), gpu: () => parts.local.gpu(), servers: () => parts.local.servers(), blue: () => parts.local.blue(),
  }
  const mainOnly: Record<string, Handler> = {
    'workspace.other': (_, action) => otherWindows.use(action),
    'workspace.snapshot': () => windows.snapshot(),
    'workspace.restore': (_, boxes) => windows.restore(boxes),
    appSounds: (_, change) => appSounds(change),
    floating: (_, s) => windows.setLook({ buddy: s?.buddy === true, dock: s?.dock === 'right' ? 'right' : 'left', roam: s?.roam }),
    erase: async () => { links.stop(); await school.leave(); gmail.forget(); github.cancel(); clips.drop(); suggestions.clear(); otherWindows.clear(); deck.erase(); windows.forget(); await parts.erase(); await change(defaults) },
    // Keys of a connection come in through `keep` alone, which ties them to their hosts.
    'secrets.set': (_, name, value) => (String(name).startsWith('link.') ? { ok: false, error: 'That key cannot be saved.' } : parts.secrets.set(name, value)),
    signIn: (_, link, source, client, secret) => links.signIn(link, source, client, secret),
    finishSignIn: (_, link, remember) => links.finishSignIn(link, remember),
    signOut: (_, link) => links.signOut(link),
    school: (_, what) => (what === null ? school.leave().then(() => ({ ok: true, data: true })) : typeof what === 'boolean' ? school.settle(what) : school.signIn(what)),
    control: (_, link, source, command, value) => links.control(link, source, command, value),
    ask: (_, link, ask) => links.ask(link, ask),
    keep: (_, name, value, hosts) => links.keep(name, value, hosts),
    'secrets.clear': (_, name) => { if (name === 'gmail') gmail.forget(); return parts.secrets.clear(name) },
    'secrets.present': () => parts.secrets.present(),
    'deck.approve': (_, a, rules) => deck.approve(a, rules),
    'deck.approvals': () => deck.approvals(),
    'deck.sync': (_, next) => { if (Array.isArray(next)) { list = next; deck.sync(next) } },
    calendar: async (_, a: number, b: number) => {
      const url = parts.secrets.get('ical')
      if (!url) return { ok: false, error: 'No calendar connected.' }
      try {
        const r = await get(url.replace(/^webcal:/, 'https:'), { signal: AbortSignal.timeout(20_000) })
        return r.ok ? { ok: true, data: parseICal(await r.text(), a, b) } : { ok: false, error: `The calendar answered ${r.status}.` }
      } catch { return { ok: false, error: 'The calendar could not be reached.' } }
    },
    github: async (_, user: string) => {
      try { return { ok: true, data: await fetchGitHub(user, parts.secrets.get('github') ?? null) } } catch (e) { return { ok: false, error: e instanceof TypeError ? 'GitHub could not be reached.' : (e as Error).message } }
    },
    'mail.connect': (_, id: string, secret: string) => gmail.connect(id, secret),
    'mail.fetch': (_, q: string) => gmail.fetch(q),
    tokens: () => settings.fileWatching ? parts.tokens() : filesOff,
    officialUsage: (_, p, days, team) => parts.officialUsage(p, days, team),
    stats: () => parts.stats(),
    watchFront: (_, on, ending) => {
      asked = { front: on === true, ending: ending === true }
      follow()
      if (!asked.front) windows.tell('front', '')
      // App time may already be watching the same app when a game rule is enabled.
      windows.send('main', 'current', settings.windowInfo && asked.front ? parts.system.current() : '')
    },
    clips: () => clips.read(),
    clip: (_, what, id) => { if (!settings.clipboardAccess) return; if (what === 'copy') clips.copy(id); else if (what === 'drop') clips.drop(String(id)); else if (what === 'clear') clips.drop() },
    clipboard: (_, text) => {
      const version = clipboardVersion
      return clipboardText(clipboard, () => settings.clipboardAccess && version === clipboardVersion, text)
    },
    appTime: () => parts.appTime.read(),
    'appTime.clear': () => parts.appTime.clear(),
    suggestions: () => settings.fileWatching ? suggestions.list() : filesOff,
    'suggestions.use': (_, id) => settings.fileWatching ? suggestions.use(id) : filesOff,
    downloads: () => settings.fileWatching ? downloads.list() : filesOff,
    'downloads.tidy': (_, names) => settings.fileWatching ? downloads.tidy(names) : filesOff,
    'downloads.undo': () => settings.fileWatching ? downloads.undo() : filesOff,
    shot: () => shot(),
    'github.start': () => github.start(), 'github.finish': (_, link) => github.finish(typeof link === 'string' ? link : undefined), 'github.cancel': () => github.cancel(),
    'media.read': () => parts.media.read(),
    'settings.get': () => settings,
    'settings.set': (_, patch) => change(patch ?? {}),
    hotkeys: (_, next) => (Array.isArray(next) ? hotkeys(next) : []),
    webhookToken: (_, rotate) => parts.webhookToken(rotate === true),
    'mirror.info': (_, fresh) => parts.mirror.info(fresh === true),
    'mirror.revoke': (_, id) => parts.mirror.revoke(id),
    'mirror.publish': (_, state) => parts.mirror.publish(state),
    'phone.info': (_, fresh) => parts.phone.info(fresh === true),
    'phone.revoke': (_, id) => parts.phone.revoke(id),
    'phone.done': (_, n, error) => errands.done(n, error),
    'phone.publish': (_, state) => parts.phone.publish(state),
    notify: (_, n) => {
      if (!settings.nativeNotifications || windows.focused() || !Notification.isSupported()) return
      const note = new Notification({ title: String(n.title).slice(0, 140), body: String(n.body ?? '').slice(0, 400), silent: n.silent !== false, icon: mac ? undefined : iconFile('icon.png') })
      notifications.add(note)
      note.once('close', () => notifications.delete(note))
      note.once('failed', () => notifications.delete(note))
      note.on('click', () => { if (settings.nativeNotifications) windows.show() })
      note.show()
    },
  }
  ipcMain.handle('pharos', (e, name: string, ...args: unknown[]) => {
    const role = windows.roleOf(e.sender)
    const page = e.senderFrame && e.senderFrame === e.sender.mainFrame && e.senderFrame.url.startsWith('app://pharos/')
    // Lyrics are open to everyone and need no key, so a pop-out may ask for them itself.
    const words = name === 'ask' && args[0] === 'lyrics' && String((args[1] as { url?: unknown })?.url).startsWith('https://lrclib.net/api/get?')
    // The command bar in its own window may ask a question and change the text on the clipboard. It gets no further.
    const bar = role === 'bar' && (['clipboard', 'shot', 'secrets.present', 'settings.get'].includes(name) || (name === 'ask' && args[0] === 'ask-model'))
    const run = words ? mainOnly.ask : bar ? mainOnly[name] : Object.hasOwn(anyone, name) ? anyone[name] : role === 'main' && Object.hasOwn(mainOnly, name) ? mainOnly[name] : null
    if (name === 'buddyInput' && page && (role === 'buddy' || role === 'island' || role === 'dock')) {
      if (role === 'buddy') windows.buddyInput(e.sender, args[0] === true)
      else if (args[0] === true) windows.get(role)?.focus()
      return
    }
    if (name === 'solid' && role && page) return windows.solid(e.sender, args[0] === true)
    if (!role || !page || !run) throw new Error('Not allowed.')
    if (role === 'pop' && name === 'win' && args[0] === 'close') return windows.closeSelf(e.sender)
    return run(role, ...args)
  })

  // The icon near the clock, or in the menu bar on a Mac.
  const image = nativeImage.createFromPath(iconFile(mac ? 'trayTemplate.png' : 'tray.png'))
  const tray = new Tray(image)
  tray.setToolTip('Pharos')
  const to = (mode: Mode) => () => windows.send('main', 'mode', mode)
  const menu = Menu.buildFromTemplate([
    { label: 'Open Pharos', click: () => windows.show() },
    { type: 'separator' },
    { label: 'Dashboard', click: to('dashboard') }, { label: 'Minimal', click: to('minimal') }, { label: 'Deck', click: to('deck') },
    { label: 'Floating island', click: to('island') }, { label: 'Side dock', click: to('dock') }, { label: 'Hide in the tray', click: to('tray') },
    { type: 'separator' },
    { label: 'Hide or show the buddies', click: () => windows.send('main', 'hotkey', { id: '@crew' }) },
    { type: 'separator' },
    { label: 'Quit Pharos', click: () => app.quit() },
  ])
  tray.on('click', () => windows.tray(tray.getBounds()))
  tray.on('right-click', () => tray.popUpContextMenu(menu))
  if (process.platform === 'linux') tray.setContextMenu(menu)
  if (mac) Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }]))
  else Menu.setApplicationMenu(null)

  apply(settings)
  void parts.serve(settings).catch(() => {})
  windows.openMain(!hidden)

  // A hidden page has its own timers slowed down, so the clock that reminders depend on comes from here.
  setInterval(() => { if (!windows.visible()) windows.send('main', 'tick') }, 5000)
  powerMonitor.on('resume', () => windows.send('main', 'tick'))
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed'] as const) screen.on(ev as 'display-added', () => { windows.arrange(); windows.send('main', 'screens') })
  setInterval(looksFull, 3000)
  let readingLedge = false
  if (process.platform === 'win32') setInterval(async () => {
    if (readingLedge || !settings.windowInfo || !windows.needsLedge()) return
    readingLedge = true
    try {
      const handle = windows.ledgeHandle()
      const rect = await parts.system.ledge(handle)
      if (settings.windowInfo && windows.needsLedge()) windows.perch(rect, handle)
    } catch { windows.perch(null, 0) }
    finally { readingLedge = false }
  }, 80)
  app.on('second-instance', () => windows.show())
  app.on('activate', () => windows.show())
  app.on('window-all-closed', () => {})
  app.on('before-quit', () => windows.quit())
  app.on('will-quit', () => { globalShortcut.unregisterAll(); links.stop(); clips.set(false); parts.stop() })
}

/** Serves the built pages, and nothing outside their folder. */
function serve() {
  protocol.handle('app', async (req) => {
    const url = new URL(req.url)
    const file = normalize(join(pages, decodeURIComponent(url.pathname)))
    if (url.host !== 'pharos' || !file.startsWith(pages + sep)) return new Response('Not found', { status: 404 })
    try {
      const type = TYPES[file.slice(file.lastIndexOf('.') + 1)] ?? 'application/octet-stream'
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': type, 'content-security-policy': /^\/assets\/voice-worker-[\w-]+\.js$/.test(url.pathname) ? VOICE_CSP : CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } })
    } catch { return new Response('Not found', { status: 404 }) }
  })
}

/** Pages stay where they are. Links open in the normal browser, and the page gets no extra powers. */
function guard(clipboardAllowed: () => boolean) {
  // A page in the web player may fill the screen with its video, and nothing else.
  const may = (p: string, own: boolean) => p === 'fullscreen' || (own && p === 'clipboard-sanitized-write' && clipboardAllowed())
  session.defaultSession.setPermissionRequestHandler((_, p, answer, d) => answer(may(p, d.isMainFrame && d.requestingUrl.startsWith('app://pharos/'))))
  session.defaultSession.setPermissionCheckHandler((_, p, _origin, d) => may(p, d.isMainFrame && !!d.requestingUrl?.startsWith('app://pharos/')))
  app.on('web-contents-created', (_, c) => {
    // The window for a school's sign-in has rules of its own, and no way into Pharos.
    if (c.session === session.fromPartition(TRIAL)) return c.on('will-attach-webview', (e) => e.preventDefault())
    c.on('will-navigate', (e, url) => { if (!url.startsWith('app://pharos/')) e.preventDefault() })
    c.on('will-attach-webview', (e) => e.preventDefault())
    c.setWindowOpenHandler(({ url }) => { const u = safeUrl(url); if (u) void shell.openExternal(u); return { action: 'deny' } })
  })
}
