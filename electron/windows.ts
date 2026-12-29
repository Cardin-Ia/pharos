import { join } from 'node:path'
import { app, BrowserWindow, screen, type WebContents } from 'electron'
import type { Mode } from '../src/core/types'
import type { Role } from '../src/platform/types'

type Overlay = 'island' | 'buddy' | 'dock' | 'tray'
export const HOME = 'app://pharos/index.html'
const APART = new Set<Mode>(['island', 'dock', 'tray'])
const mac = process.platform === 'darwin'

/** Every window Pharos has. Overlays are see-through, stay on top and let clicks pass except where something is drawn. */
export function createWindows(icon: string) {
  const open = new Map<Role, BrowserWindow>()
  let quitting = false
  let mode: Mode = 'dashboard'
  let look = { buddy: false, dock: 'left' as 'left' | 'right' }
  let known = false
  let trayClosed = 0

  const get = (role: Role) => { const w = open.get(role); return w && !w.isDestroyed() ? w : null }
  const main = () => get('main')
  const visible = () => { const w = main(); return !!w && w.isVisible() && !w.isMinimized() }

  function make(role: Role, options: Electron.BrowserWindowConstructorOptions) {
    const w = new BrowserWindow({
      show: false, icon, title: 'Pharos', ...options,
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'), additionalArguments: [`--role=${role}`],
        sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: role === 'main', devTools: !app.isPackaged,
      },
    })
    open.set(role, w)
    w.on('closed', () => { if (open.get(role) === w) open.delete(role) })
    void w.loadURL(`${HOME}?role=${role}`)
    return w
  }

  function openMain(show: boolean) {
    const w = make('main', { width: 1360, height: 900, minWidth: 380, minHeight: 480, backgroundColor: '#04171c', autoHideMenuBar: true })
    w.once('ready-to-show', () => { if (show) w.show(); arrange() })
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
    if (mode === 'dock') want.dock = { x: look.dock === 'left' ? a.x : a.x + a.width - 240, y: a.y, width: 240, height: a.height }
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

  return {
    get, main, visible, show, arrange, openMain,
    /** The role is a fact about the window, never something the page says. */
    roleOf: (c: WebContents) => [...open].find(([, w]) => !w.isDestroyed() && w.webContents === c)?.[0] ?? null,
    focused: () => !!main()?.isFocused(),
    toggle() { if (visible() && main()!.isFocused()) main()!.hide(); else show() },
    setMode(next: Mode, launching: boolean) {
      mode = next
      known = true
      // On a Mac, living in the menu bar means being out of the Dock.
      if (mac) { if (next === 'tray') app.dock?.hide(); else void app.dock?.show() }
      if (!launching) { if (APART.has(next)) main()?.hide(); else show() }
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
    all: () => [...open.values()].filter((w) => !w.isDestroyed()),
    quit() { quitting = true },
  }
}
