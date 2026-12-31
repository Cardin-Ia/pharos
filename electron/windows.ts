import { fitPanel, MAX_PANELS, validPanel, workspaceOf } from '../src/core/workspaces'
import { join } from 'node:path'
import { app, BrowserWindow, screen, type WebContents } from 'electron'
import { cleanRoam, roamBox, roamScreens, windowLedge, type Roam } from '../src/core/roam'
import type { Mode } from '../src/core/types'
import type { Role } from '../src/platform/types'
import type { jsonFile } from './files'

type Overlay = 'island' | 'buddy' | 'dock' | 'tray' | 'bar'
export const HOME = 'app://pharos/index.html'
const APART = new Set<Mode>(['island', 'dock', 'tray'])
/** What a pop-out may show, see src/popout/pops.ts. */
const SHOW = validPanel
/** More than this at once is a mistake, not a wish. */
const MOST_POPS = MAX_PANELS
type Places = Record<string, Electron.Rectangle>
const mac = process.platform === 'darwin'

/** Every window Pharos has. Overlays are see-through, stay on top and let clicks pass except where something is drawn. */
export function createWindows(icon: string, places: ReturnType<typeof jsonFile<Places>>) {
  const open = new Map<Role, BrowserWindow>()
  /** Pop-outs, by what they show. A closed one is gone from here and from memory. */
  const pops = new Map<string, BrowserWindow>()
  /** The windows the buddies walk in, one for each screen they may be on. */
  const crew = new Map<string, { w: BrowserWindow; talks: boolean; passive: boolean }>()
  /** Something fills the screen, so they stay out of it. */
  let covered = false
  let ledge: Electron.Rectangle | null = null
  let awayForPicture = false
  /** The main window waits with showing itself until it is known that no island or dock takes its place. */
  let waits: ReturnType<typeof setTimeout> | null = null
  let quitting = false
  let mode: Mode = 'dashboard'
  let look = { buddy: false, dock: 'left' as 'left' | 'right', roam: cleanRoam(null) as Roam }
  let known = false
  let trayClosed = 0

  const get = (role: Role) => { if (role === 'buddy') return [...crew.values()].find((c) => c.talks && !c.w.isDestroyed())?.w ?? null; const w = open.get(role); return w && !w.isDestroyed() ? w : null }
  const main = () => get('main')
  const visible = () => { const w = main(); return !!w && w.isVisible() && !w.isMinimized() }

  function make(role: Role, options: Electron.BrowserWindowConstructorOptions, what = '') {
    const w = new BrowserWindow({
      show: false, icon, title: 'Pharos', ...options,
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'), additionalArguments: [`--role=${role}`],
        sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: role === 'main', devTools: !app.isPackaged,
      },
    })
    if (role !== 'pop' && role !== 'buddy') open.set(role, w)
    w.on('closed', () => { if (open.get(role) === w) open.delete(role) })
    if (role === 'island' || role === 'dock') w.webContents.on('did-finish-load', roam)
    void w.loadURL(`${HOME}?role=${role}${what}`)
    return w
  }

  /** Whether it was asked to show itself at the start. */
  let first = false
  function openMain(show: boolean) {
    first = show
    const w = make('main', { width: 1360, height: 900, minWidth: 380, minHeight: 480, backgroundColor: '#04171c', autoHideMenuBar: true })
    w.once('ready-to-show', () => {
      if (!show || known) { arrange(); return }
      // The page says which mode it is in as soon as it has read it. If it never does, it is better in sight.
      waits = setTimeout(() => { waits = null; w.show() }, 4000)
    })
    // Closing puts Pharos in the tray. Quit is in the tray menu.
    w.on('close', (e) => { if (!quitting) { e.preventDefault(); w.hide() } })
    for (const ev of ['show', 'hide', 'minimize', 'restore'] as const) w.on(ev as 'show', arrange)
    return w
  }

  function overlay(role: Overlay, box: Electron.Rectangle, clickable = false, what = '') {
    const passive = role === 'buddy' && look.roam.area === 'window'
    const old = role === 'buddy' ? null : get(role)
    if (old) { old.setBounds(box); return old }
    const w = make(role, {
      ...box, transparent: true, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, hasShadow: false, alwaysOnTop: !passive, opacity: passive ? 0 : 1, focusable: role !== 'buddy' || (!passive && process.platform === 'linux'), backgroundColor: '#00000000', ...(mac ? { type: 'panel' } : {}),
    }, what)
    if (!passive) w.setAlwaysOnTop(true, role === 'tray' ? 'pop-up-menu' : 'floating')
    w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false, skipTransformProcessType: true })
    if (!clickable) {
      w.setIgnoreMouseEvents(true, { forward: true })
      w.once('ready-to-show', () => w.showInactive())
    }
    return w
  }

  /** Opens and closes the overlays so they match the mode and what is in sight. */
  function arrange() {
    if (quitting || !known) return
    const { workArea: a } = screen.getPrimaryDisplay()
    const want: Partial<Record<Overlay, Electron.Rectangle>> = {}
    if (mode === 'island') { const width = Math.min(680, a.width); want.island = { x: Math.round(a.x + (a.width - width) / 2), y: a.y, width, height: Math.min(720, a.height) } }
    if (mode === 'dock') want.dock = { x: look.dock === 'left' ? a.x : a.x + a.width - 560, y: a.y, width: 560, height: a.height }
    for (const role of ['island', 'dock'] as const) {
      const box = want[role]
      if (box) overlay(role, box)
      else get(role)?.destroy()
    }
    roam()
  }

  /** While the main window is in sight the buddies live inside it. */
  function roam() {
    const r = look.roam
    const passive = r.area === 'window'
    if (!passive || !roams()) ledge = null
    const want = new Map<string, { box: Electron.Rectangle; talks: boolean }>()
    const host = mode === 'island' || mode === 'dock' ? get(mode) : null
    const active = roams() && !(covered && r.makeWay)
    const primary = screen.getPrimaryDisplay()
    const { on, talks } = roamScreens(r, screen.getAllDisplays(), primary)
    const seated = active && r.area === 'surfaces' && talks.id === primary.id
    // The island and side dock know their rendered size and can move under the pointer.
    host?.webContents.send('pharos:seated', seated)
    if (active) {
      for (const d of on) {
        if (host && seated && d.id === primary.id) continue
        if (r.count !== undefined && d.id !== talks.id) continue
        const box = passive && ledge ? windowLedge(d.workArea, ledge) : roamBox(r, d.workArea)
        if (box) want.set(String(d.id), { box, talks: passive || d.id === talks.id })
        if (passive && box) break
      }
    }
    for (const [id, c] of crew) if (c.passive !== passive || want.get(id)?.talks !== c.talks) { crew.delete(id); if (!c.w.isDestroyed()) c.w.destroy() }
    for (const [id, { box, talks }] of want) {
      const old = crew.get(id)
      if (old && !old.w.isDestroyed()) {
        const b = old.w.getBounds()
        if (b.x !== box.x || b.y !== box.y || b.width !== box.width || b.height !== box.height) old.w.setBounds(box)
        continue
      }
      crew.set(id, { passive, w: overlay('buddy', box, false, `&screen=${encodeURIComponent(id)}${talks ? '' : '&talks=no'}`), talks })
    }
  }
  /** Whether the buddies have a window of their own right now, or would have if nothing filled the screen. */
  const roams = () => look.buddy && look.roam.count !== 0 && look.roam.area !== 'off' && !look.roam.hidden && !visible()

  /** The command bar in a window of its own, on the screen where the pointer is. */
  function bar() {
    const old = get('bar')
    if (old) { old.close(); return }
    const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const [width, height] = [Math.min(720, a.width), Math.min(620, a.height)]
    const w = overlay('bar', { width, height, x: Math.round(a.x + (a.width - width) / 2), y: Math.round(a.y + Math.min((a.height - height) / 2, a.height * 0.14)) }, true)
    w.once('ready-to-show', () => { w.show(); w.focus() })
    w.on('blur', () => { if (!w.isDestroyed()) w.close() })
  }
  /** Out of sight for as long as `job` takes, so that it is not in its own picture. */
  async function aside<T>(job: () => Promise<T>): Promise<T> {
    const away = [...open.values(), ...[...crew.values()].map((c) => c.w), ...pops.values()].filter((w) => !w.isDestroyed() && w.isVisible())
    const front = main()?.isFocused()
    awayForPicture = true
    for (const w of away) w.setOpacity(0)
    try {
      // The system needs a moment to draw what was behind.
      await new Promise((ok) => setTimeout(ok, 260))
      return await job()
    } finally { awayForPicture = false; for (const w of away) if (!w.isDestroyed() && !(look.roam.area === 'window' && w === get('buddy'))) w.setOpacity(1); if (front) main()?.focus() }
  }

  function show() {
    const w = main() ?? openMain(true)
    if (w.isMinimized()) w.restore()
    w.show()
    w.focus()
  }

  /** Where it was last time, as long as that is still on a screen. */
  function placeOf(show: string, size: { width: number; height: number }): Electron.Rectangle {
    const old = places.load()[show]
    if (old && [old.x, old.y, old.width, old.height].every(Number.isFinite)) {
      const at = screen.getDisplayMatching(old).workArea
      const [x, y] = [old.x + old.width / 2, old.y + 20]
      if (x > at.x && x < at.x + at.width && y > at.y && y < at.y + at.height) return old
    }
    const { workArea: a } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    const step = pops.size * 28
    return { ...size, x: Math.round(a.x + a.width - size.width - 24 - step), y: Math.round(a.y + 24 + step) }
  }
  function pop(show: unknown, size: any) {
    if (typeof show !== 'string' || !SHOW.test(show)) return
    const inactive = size?.inactive === true && show.startsWith('w:')
    const old = pops.get(show)
    if (old && !old.isDestroyed()) {
      if (inactive) { if (!old.isVisible()) old.showInactive() }
      else { old.show(); old.focus() }
      return
    }
    // An automatic rule must never close a window the user opened.
    if (inactive && pops.size >= MOST_POPS) return
    if (pops.size >= MOST_POPS) [...pops.values()][0]?.close()
    const fit = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v))) : d)
    const w = make('pop', {
      ...placeOf(show, { width: fit(size?.width, 240, 1200, 380), height: fit(size?.height, 110, 1200, 420) }), minWidth: 240, minHeight: 110, frame: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#04171c', ...(mac ? { type: 'panel' } : {}),
    }, `&show=${encodeURIComponent(show)}&in=app`)
    pops.set(show, w)
    w.setAlwaysOnTop(true, 'floating')
    w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false, skipTransformProcessType: true })
    w.once('ready-to-show', () => inactive ? w.showInactive() : w.show())
    let soon: ReturnType<typeof setTimeout> | null = null
    const keep = () => { soon = null; if (w.isDestroyed()) return; const { [show]: _, ...rest } = places.load(); places.save(Object.fromEntries([...Object.entries(rest).slice(-60), [show, w.getBounds()]])) }
    for (const ev of ['move', 'resize'] as const) w.on(ev as 'move', () => { soon ??= setTimeout(keep, 400) })
    w.on('close', () => { if (soon) { clearTimeout(soon); keep() } })
    w.on('closed', () => { if (pops.get(show) === w) pops.delete(show) })
  }

  return {
    pop,
    snapshot: () => [...pops].filter(([, w]) => !w.isDestroyed()).map(([show, w]) => ({ show, ...w.getBounds() })),
    restore(input: unknown) {
      const list = workspaceOf(input)
      if (!list || new Set([...pops.keys(), ...list.map((b) => b.show)]).size > MAX_PANELS) return false
      for (const box of list) {
        const { show, ...bounds } = box
        const safe = fitPanel(bounds, screen.getDisplayMatching(bounds).workArea)
        pop(show, safe)
        pops.get(show)?.setBounds(safe)
      }
      return true
    },
    /** Forgets where they were. */
    forget: () => places.erase(),
    closePop: (show: unknown) => { pops.get(String(show))?.close() },
    /** A pop-out closes itself. */
    closeSelf: (c: WebContents) => { [...pops.values()].find((w) => !w.isDestroyed() && w.webContents === c)?.close() },
    get, main, visible, show, arrange, openMain,
    /** The role is a fact about the window, never something the page says. */
    roleOf: (c: WebContents) => [...open].find(([, w]) => !w.isDestroyed() && w.webContents === c)?.[0] ?? ([...crew.values()].some((x) => !x.w.isDestroyed() && x.w.webContents === c) ? 'buddy' as const : null) ?? ([...pops.values()].some((w) => !w.isDestroyed() && w.webContents === c) ? 'pop' as const : null),
    focused: () => !!main()?.isFocused(),
    toggle() { if (visible() && main()!.isFocused()) main()!.hide(); else show() },
    setMode(next: Mode, launching: boolean) {
      mode = next
      known = true
      // On a Mac, living in the menu bar means being out of the Dock.
      if (mac) { if (next === 'tray') app.dock?.hide(); else void app.dock?.show() }
      const alone = launching && look.roam.alone && look.buddy && look.roam.count !== 0 && look.roam.area !== 'off' && !look.roam.hidden
      if (alone) { /* Only the buddies. The icon near the clock brings the rest. */ }
      else if (!launching) { if (APART.has(next)) main()?.hide(); else show() }
      // The island and the dock stand in for the main window from the start. Hidden in the tray, a start by hand still shows it once.
      else if (first && next !== 'island' && next !== 'dock') show()
      if (waits) clearTimeout(waits)
      waits = null
      first = false
      arrange()
    },
    setLook(next: { buddy: boolean; dock: 'left' | 'right'; roam?: unknown }) { look = { ...next, roam: cleanRoam(next.roam) }; arrange() },
    bar, aside,
    needsLedge: () => process.platform === 'win32' && look.roam.area === 'window' && roams() && !quitting,
    ledgeHandle() {
      const w = get('buddy')
      return w?.isVisible() ? w.getNativeWindowHandle().readUInt32LE() : 0
    },
    perch(rect: Electron.Rectangle | null, handle: number) {
      if (look.roam.area !== 'window' || quitting) return
      const w = get('buddy')
      // New overlays start transparent. Only show after the helper has put
      // this very window behind the apps, even when the front window moves.
      ledge = rect && roams() ? screen.screenToDipRect(null, rect) : null
      roam()
      if (handle && w && !w.isDestroyed() && w === get('buddy') && w.getNativeWindowHandle().readUInt32LE() === handle && !awayForPicture && w.getOpacity() === 0) w.setOpacity(1)
    },
    roams, makesWay: () => look.roam.makeWay,
    /** Something started or stopped filling the screen. */
    cover(on: boolean) { if (on !== covered) { covered = on; roam() } },
    screens: () => { const main = screen.getPrimaryDisplay().id; return screen.getAllDisplays().map((d, i) => ({ id: String(d.id), name: d.label || `Screen ${i + 1}`, main: d.id === main, width: d.bounds.width, height: d.bounds.height })) },
    // Linux only supports focusable at creation. showInactive keeps startup passive.
    buddyInput(c: WebContents, active: boolean) {
      const w = get('buddy')
      if (!w || w.webContents !== c || look.roam.area === 'window') return
      if (process.platform !== 'linux') w.setFocusable(active)
      if (active) w.focus()
      else if (w.isFocused()) w.blur()
    },
    /** Goes by the window that asks, since the buddies can have several. */
    solid(c: WebContents, on: boolean) {
      const w = [open.get('island'), open.get('dock'), ...[...crew.values()].map((x) => x.w)].find((x) => x && !x.isDestroyed() && x.webContents === c)
      if (look.roam.area === 'window' && w === get('buddy')) return
      w?.setIgnoreMouseEvents(!on, { forward: true })
    },
    /** The little window that drops from the tray or menu bar icon. */
    tray(at: Electron.Rectangle) {
      const old = get('tray')
      // Clicking the icon takes the focus away first, which already closed it.
      if (old || Date.now() - trayClosed < 250) { old?.destroy(); return }
      const { workArea: a } = screen.getDisplayMatching(at)
      const [width, height] = [390, Math.min(620, a.height)]
      const clamp = (v: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, v)))
      const w = overlay('tray', { width, height, x: clamp(at.x + at.width / 2 - width / 2, a.x, a.x + a.width - width), y: clamp(at.y < a.y + a.height / 2 ? at.y + at.height : at.y - height, a.y, a.y + a.height - height) }, true)
      w.once('ready-to-show', () => { w.show(); w.focus() })
      w.on('blur', () => { if (!w.isDestroyed()) { trayClosed = Date.now(); w.destroy() } })
    },
    send(role: Role, event: string, data?: unknown) { get(role)?.webContents.send(`pharos:${event}`, data) },
    /** The same for every window of ours, except pop-outs. */
    clipboardAccess(on: boolean) {
      for (const w of [...open.values(), ...pops.values(), ...[...crew.values()].map(c => c.w)]) {
        if (!w.isDestroyed()) w.webContents.send('pharos:clipboardAccess', on)
      }
    },
    tell(event: string, data?: unknown) { for (const w of [...open.values(), ...[...crew.values()].map((c) => c.w)]) if (!w.isDestroyed()) w.webContents.send(`pharos:${event}`, data) },
    all: () => [...open.values(), ...[...crew.values()].map((c) => c.w), ...pops.values()].filter((w) => !w.isDestroyed()),
    quit() { quitting = true },
  }
}
