import { join } from 'node:path'
import { app, BrowserWindow, screen, type WebContents } from 'electron'
import type { Mode } from '../src/core/types'
import type { Role } from '../src/platform/types'
import type { jsonFile } from './files'

type Overlay = 'island' | 'buddy' | 'dock' | 'tray'
export const HOME = 'app://pharos/index.html'
const APART = new Set<Mode>(['island', 'dock', 'tray'])
/** What a pop-out may show, see src/popout/pops.ts. */
const SHOW = /^(?:buddy|m:(?:island|dock|deck|tray|minimal)|[wpx]:.{1,90})$/
/** More than this at once is a mistake, not a wish. */
const MOST_POPS = 6
type Places = Record<string, Electron.Rectangle>
const mac = process.platform === 'darwin'

/** Every window Pharos has. Overlays are see-through, stay on top and let clicks pass except where something is drawn. */
export function createWindows(icon: string, places: ReturnType<typeof jsonFile<Places>>) {
  const open = new Map<Role, BrowserWindow>()
  /** Pop-outs, by what they show. A closed one is gone from here and from memory. */
  const pops = new Map<string, BrowserWindow>()
  /** The main window waits with showing itself until it is known that no island or dock takes its place. */
  let waits: ReturnType<typeof setTimeout> | null = null
  let quitting = false
  let mode: Mode = 'dashboard'
  let look = { buddy: false, dock: 'left' as 'left' | 'right' }
  let known = false
  let trayClosed = 0

  const get = (role: Role) => { const w = open.get(role); return w && !w.isDestroyed() ? w : null }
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
    if (role !== 'pop') open.set(role, w)
    w.on('closed', () => { if (open.get(role) === w) open.delete(role) })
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

  function overlay(role: Overlay, box: Electron.Rectangle, clickable = false) {
    const old = get(role)
    if (old) { old.setBounds(box); return old }
    const w = make(role, {
      ...box, transparent: true, frame: false, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, hasShadow: false, alwaysOnTop: true, focusable: role !== 'buddy', backgroundColor: '#00000000', ...(mac ? { type: 'panel' } : {}),
    })
    w.setAlwaysOnTop(true, role === 'tray' ? 'pop-up-menu' : 'floating')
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
    // While the main window is in sight the buddy lives inside it.
    if (look.buddy && !visible()) { const height = Math.min(460, a.height); want.buddy = { x: a.x, y: a.y + a.height - height, width: a.width, height } }
    for (const role of ['island', 'dock', 'buddy'] as const) {
      const box = want[role]
      if (box) overlay(role, box)
      else get(role)?.destroy()
    }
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
    const old = pops.get(show)
    if (old && !old.isDestroyed()) { old.show(); old.focus(); return }
    if (pops.size >= MOST_POPS) [...pops.values()][0]?.close()
    const fit = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v))) : d)
    const w = make('pop', {
      ...placeOf(show, { width: fit(size?.width, 240, 1200, 380), height: fit(size?.height, 110, 1200, 420) }), minWidth: 240, minHeight: 110, frame: false, minimizable: false, maximizable: false, fullscreenable: false,
      skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#04171c', ...(mac ? { type: 'panel' } : {}),
    }, `&show=${encodeURIComponent(show)}&in=app`)
    pops.set(show, w)
    w.setAlwaysOnTop(true, 'floating')
    w.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false, skipTransformProcessType: true })
    w.once('ready-to-show', () => w.show())
    let soon: ReturnType<typeof setTimeout> | null = null
    const keep = () => { soon = null; if (w.isDestroyed()) return; const { [show]: _, ...rest } = places.load(); places.save(Object.fromEntries([...Object.entries(rest).slice(-60), [show, w.getBounds()]])) }
    for (const ev of ['move', 'resize'] as const) w.on(ev as 'move', () => { soon ??= setTimeout(keep, 400) })
    w.on('close', () => { if (soon) { clearTimeout(soon); keep() } })
    w.on('closed', () => { if (pops.get(show) === w) pops.delete(show) })
  }

  return {
    pop,
    /** Forgets where they were. */
    forget: () => places.erase(),
    closePop: (show: unknown) => { pops.get(String(show))?.close() },
    /** A pop-out closes itself. */
    closeSelf: (c: WebContents) => { [...pops.values()].find((w) => !w.isDestroyed() && w.webContents === c)?.close() },
    get, main, visible, show, arrange, openMain,
    /** The role is a fact about the window, never something the page says. */
    roleOf: (c: WebContents) => [...open].find(([, w]) => !w.isDestroyed() && w.webContents === c)?.[0] ?? ([...pops.values()].some((w) => !w.isDestroyed() && w.webContents === c) ? 'pop' as const : null),
    focused: () => !!main()?.isFocused(),
    toggle() { if (visible() && main()!.isFocused()) main()!.hide(); else show() },
    setMode(next: Mode, launching: boolean) {
      mode = next
      known = true
      // On a Mac, living in the menu bar means being out of the Dock.
      if (mac) { if (next === 'tray') app.dock?.hide(); else void app.dock?.show() }
      if (!launching) { if (APART.has(next)) main()?.hide(); else show() }
      // The island and the dock stand in for the main window from the start. Hidden in the tray, a start by hand still shows it once.
      else if (first && next !== 'island' && next !== 'dock') show()
      if (waits) clearTimeout(waits)
      waits = null
      first = false
      arrange()
    },
    setLook(next: typeof look) { look = next; arrange() },
    solid(role: Role, on: boolean) { if (role !== 'main' && role !== 'tray') get(role)?.setIgnoreMouseEvents(!on, { forward: true }) },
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
    all: () => [...open.values(), ...pops.values()].filter((w) => !w.isDestroyed()),
    quit() { quitting = true },
  }
}
