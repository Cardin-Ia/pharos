import { crew } from '../crew/state'
import { createContext, useContext } from 'react'
import { create } from 'zustand'
import { platform } from '../platform'
import { hear, say, type Word } from '../platform/channel'
import { isPlace, useContents, type Contents, type Place } from '../store/contents'
import { activePage, useLayout, type Profile, type WidgetRef } from '../store/layout'
import { toast } from '../store/ui'
import { WIDGETS } from '../widgets'

/**
 * Pop-outs: a small window that shows one thing from Pharos while you are in another tab or app.
 *
 * To let something pop out, call `popOut(what)` from a click. `what` is one of these:
 *   w:<id of a widget>   that same widget, with what it holds and how it is set up, from a page or from a mode. From a page,
 *                        `popOut` puts @ and the id of that page behind it, because older copies of a layout have the same widgets
 *   p:<id of a page>     every widget of a dashboard page
 *   m:<mode>             what is in a mode, as a small dashboard
 *   buddy                the buddy, bringing the signals
 * A part of the app that is not a widget takes a line in EXTRAS, in ./PopPage.tsx, and is then `x:<its name>`.
 * `usePopped(what)` says whether it is out now and `bringBack(what)` closes it. Something that may only run once, like a
 * player, asks `usePlaysHere(id)` and shows <Elsewhere/> in its place while that is false.
 *
 * The window loads this same page with ?role=pop, so styles, menus, focus and saved data work in it as they do anywhere.
 * A floating window in a browser has to be asked for with a click, there is one at a time, and it goes with its tab.
 */
export type Show = `w:${string}` | `p:${string}` | `m:${Place}` | `x:${string}` | 'buddy'
/** The mini player: a song, its cover, its buttons and how far it is. */
export const MINI = 'x:player' as const
export const isShow = (x: unknown): x is Show => typeof x === 'string' && (x === 'buddy' || /^[wpx]:.{1,90}$/.test(x) || (x.startsWith('m:') && isPlace(x.slice(2))))

/** One window that is out. `holds` are the ids of the widgets in it. */
export interface Out { who: string; show: Show; holds: string[]; at: number }
interface Pops { out: Out[]; /** Shown on the page itself, where no window can be had. */ here: Show | null }
export const usePops = create<Pops>(() => ({ out: [], here: null }))

interface Floating { requestWindow(o: { width: number; height: number }): Promise<Window> }
const PLAIN = 'pharos:pop-plain'
/** Whether this browser has shown that it cannot draw in a floating window. It gets ordinary ones from then on. */
const plain = () => { try { return localStorage.getItem(PLAIN) === '1' } catch { return false } }
const floating = () => (plain() ? undefined : (window as { documentPictureInPicture?: Floating }).documentPictureInPicture)
/** From a click: opens it as an ordinary window, now and later, in place of the floating one if that is still there. */
export function popPlain(show: Show) {
  try { localStorage.setItem(PLAIN, '1') } catch { /* Then it is asked again next time. */ }
  if (mine?.show === show) mine.w.close()
  void popOut(show)
}
/** How long a floating window may take before it counts as empty: once its page is there, and altogether. */
const DRAWN = 4000, LOADED = 15_000
/** What a pop-out can do here: stay on top, only be a window, or, on a phone, open on the page. */
export const popKind = (): 'top' | 'window' | 'page' => (platform.pop || floating() ? 'top' : matchMedia('(pointer: coarse) and (hover: none)').matches ? 'page' : 'window')

const params = new URLSearchParams(location.search)
/** What this window shows, when it is a pop-out itself. */
export const popped: Show | null = platform.role === 'pop' && isShow(params.get('show')) ? (params.get('show') as Show) : null
/** How this window is held: floating on top, as a plain window, or by the desktop app. */
export const heldIn = (params.get('in') ?? 'app') as 'top' | 'window' | 'app'

/** The widget that a `w:` means, and the page it is on. With a page in the name it is on that page or nowhere: the same id on another page is another widget. */
export function widgetOf(name: string, profiles: Profile[] = useLayout.getState().profiles, by: Contents['by'] = useContents.getState().by): { w: WidgetRef; page?: string } | undefined {
  const on = profiles.flatMap((p) => p.pages).flatMap((p) => p.items.flatMap((i) => i.widgets.map((w) => ({ w, page: p.id }))))
  const mode = Object.values(by).flat().find((w) => w?.id === name)
  return on.find((x) => name === `${x.w.id}@${x.page}`) ?? on.find((x) => name === x.w.id) ?? (mode && { w: mode })
}
const px = { s: [320, 260], m: [380, 420], l: [460, 560] } as const
function sizeOf(show: Show): { width: number; height: number } {
  if (show.startsWith('w:')) {
    const w = widgetOf(show.slice(2))?.w
    const d = w && WIDGETS[w.type]?.size
    if (d) return { width: Math.min(640, Math.max(300, d.w * 80)), height: Math.min(640, Math.max(220, d.h * 78)) }
  }
  // A bar. The desktop window has a strip to drag it by, and an ordinary one has to say that it cannot stay in front.
  if (show === MINI) return { width: 380, height: platform.pop ? 134 : popKind() === 'window' ? 160 : 100 }
  const [width, height] = show === 'buddy' ? (crew().ways.on && crew().mates.length ? [1040, 420] : [320, 340]) : show.startsWith('w:') ? px.m : px.l
  return { width, height }
}

const address = (show: Show, how: 'top' | 'window') => { const u = new URL('index.html', document.baseURI); u.search = new URLSearchParams({ role: 'pop', show, in: how }).toString(); return u.href }
/** The windows this tab opened itself. In a browser that is one at a time, so the next one takes its place. */
let mine: { show: Show; w: Window } | null = null

// A foreground rule must not take focus from the app that triggered it.
export async function openRuleWidget(id: string) {
  if (!platform.pop) return false
  const found = widgetOf(id)
  const show = `w:${id}` as const
  if (!found?.page || id !== `${found.w.id}@${found.page}` || !isShow(show)) return false
  await platform.pop.open(show, { ...sizeOf(show), inactive: true })
  return true
}

/** Opens it in a window of its own. Has to come from a click. True when it is out, or on its way. */
export async function popOut(what: Show): Promise<boolean> {
  const from = activePage(useLayout.getState())
  const show: Show = what.startsWith('w:') && from.items.some((i) => i.widgets.some((w) => `w:${w.id}` === what)) ? `${what as `w:${string}`}@${from.id}` : what
  const size = sizeOf(show)
  if (platform.pop) { await platform.pop.open(show, size); return true }
  const top = floating()
  if (top) {
    try {
      // The one that is out goes first. Swapped by the browser, both are there for a moment, and some browsers trip over that.
      if (mine && navigator.userActivation?.isActive) {
        const old = mine.w
        const shut = new Promise((ok) => { old.addEventListener('pagehide', ok, { once: true }); setTimeout(ok, 400) })
        old.close()
        await shut
      }
      const w = await top.requestWindow(size)
      const f = w.document.createElement('iframe')
      f.src = address(show, 'top'); f.title = 'Pharos'
      w.document.title = 'Pharos'
      for (const el of [w.document.documentElement, w.document.body]) Object.assign(el.style, { margin: '0', height: '100%', overflow: 'hidden', background: getComputedStyle(document.documentElement).getPropertyValue('--bg') })
      Object.assign(f.style, { display: 'block', width: '100%', height: '100%', border: '0' })
      // Said by the page in it once something is on the screen. Without that word it may be nothing but black.
      const wait = w.document.createElement('p')
      wait.textContent = 'Opening'
      Object.assign(wait.style, { position: 'absolute', inset: '0', margin: 'auto', height: '1.5em', textAlign: 'center', font: '15px/1.5 system-ui, sans-serif', color: getComputedStyle(document.documentElement).getPropertyValue('--text') || '#fff', pointerEvents: 'none' })
      const empty = () => {
        clearTimeout(late)
        if (w.closed) return
        w.close()
        toast('The floating window stayed empty in this browser.', 'bad', { label: 'Use an ordinary window', run: () => popPlain(show) })
      }
      let late = setTimeout(empty, LOADED), drawn = false
      const drew = (e: MessageEvent) => { if (e.source === f.contentWindow && e.origin === location.origin && e.data?.popDrawn) { drawn = true; clearTimeout(late); wait.remove() } }
      // A page that could not be loaded is the browser's own, which cannot be looked into.
      f.addEventListener('error', empty)
      f.addEventListener('load', () => { let own = false; try { own = !!f.contentDocument } catch { /* Not ours. */ } if (!own) empty(); else if (!drawn) { clearTimeout(late); late = setTimeout(empty, DRAWN) } })
      // The frame speaks to the window it is in.
      w.addEventListener('message', drew)
      w.addEventListener('pagehide', () => clearTimeout(late))
      w.document.body.append(f, wait)
      mine = { show, w }
      w.addEventListener('pagehide', () => { if (mine?.w === w) mine = null; gone((o) => o.show === show) })
      return true
    } catch (e) {
      // Only a click may open one, and some browsers have the name but not the thing.
      if ((e as DOMException).name === 'NotAllowedError') { toast('The browser only opens this right after a click. Press it once more.'); return false }
    }
  }
  if (popKind() === 'page') { usePops.setState({ here: show }); return true }
  const w = window.open(address(show, 'window'), 'pharos-pop', `popup,width=${size.width},height=${size.height}`)
  if (!w) { toast('The browser stopped the window from opening. Allow pop-up windows for this page, or see it here.', 'bad', { label: 'Show it here', run: () => usePops.setState({ here: show }) }); return false }
  mine = { show, w }
  w.focus()
  // A window that crashed or was closed says nothing, so it is looked after for as long as it is there.
  const look = setInterval(() => { if (!w.closed) return; clearInterval(look); if (mine?.w === w) mine = null; gone((o) => o.show === show) }, 1500)
  return true
}

/** Closes it, wherever it is, so it is back in its place. */
export function bringBack(show: Show) {
  if (usePops.getState().here === show) usePops.setState({ here: null })
  if (platform.pop) { void platform.pop.close(show); return }
  if (mine?.show === show) mine.w.close()
  say({ bring: show })
  gone((o) => o.show === show)
}
function gone(which: (o: Out) => boolean) {
  const off = usePops.getState().out.filter(which)
  usePops.setState((s) => ({ out: s.out.filter((o) => !which(o)) }))
  for (const o of off) say({ popGone: o.who })
}

export const usePopped = (show: Show) => usePops((s) => s.out.some((o) => o.show === show))
export const useAnyPopped = () => usePops((s) => s.out.length > 0)

/** The name of this window, when it is a pop-out. */
const me = popped ? crypto.randomUUID() : ''
export const HERE = 'here'
/** Whether this is the one place where a widget that may only run once does so: the newest window it is in, or else the page. */
export const playsIn = (out: Out[], id: string, who: string) => { const last = out.filter((o) => o.holds.includes(id)).sort((a, b) => a.at - b.at).at(-1); return !last || last.who === who }
/** Which window, or which part of the page, something is drawn in. */
export const Inside = createContext(me)
export const usePlaysHere = (id: string) => { const who = useContext(Inside); return usePops((s) => playsIn(s.out, id, who)) }
export const showOf = (id: string) => usePops.getState().out.filter((o) => o.holds.includes(id)).sort((a, b) => a.at - b.at).at(-1)?.show

const good = (o: any): o is Out => !!o && typeof o.who === 'string' && isShow(o.show) && Array.isArray(o.holds) && typeof o.at === 'number'
hear((w) => {
  if ('popped' in w && good(w.popped)) { const o = w.popped; usePops.setState((s) => ({ out: [...s.out.filter((x) => x.who !== o.who && x.show !== o.show), o] })) }
  if ('popGone' in w) usePops.setState((s) => ({ out: s.out.filter((o) => o.who !== w.popGone) }))
  if ('pops' in w && mineNow) say({ popped: mineNow })
  if ('bring' in w && popped && w.bring === popped) closeMe()
})
say({ pops: true })

let mineNow: Out | null = null
/** Says what is in this window, or in the one drawn on the page itself. The answer takes it back. */
export function holds(show: Show, ids: string[]) {
  const o: Out = { who: popped ? me : HERE, show, holds: ids, at: Date.now() }
  usePops.setState((s) => ({ out: [...s.out.filter((x) => x.who !== o.who), o] }))
  if (popped) { mineNow = o; say({ popped: o }) }
  return () => { if (!popped) usePops.setState((s) => ({ out: s.out.filter((x) => x !== o) })) }
}
if (popped) {
  addEventListener('pagehide', () => { mineNow = null; say({ popGone: me }) })
  // A tab in the background has slow timers. This window is in sight, so it keeps the reminders of the tab on time.
  if (!platform.pop) setInterval(() => say({ tick: true }), 5000)
}
/** The window around this page: the floating one, or this one. */
const frame = () => (heldIn === 'top' ? window.parent : window)
/** Tells the window around this page that it has been drawn. */
export const sayDrawn = () => { if (heldIn === 'top') requestAnimationFrame(() => requestAnimationFrame(() => window.parent.postMessage({ popDrawn: true }, location.origin))) }
export const closeMe = () => { if (platform.pop) platform.win('close'); else frame().close() }

/** The tab a pop-out came from. The desktop app finds its main window by itself. */
const tab = (): Window | null => { try { const w = (window.opener ?? window.parent.opener) as Window | null; return w && !w.closed ? w : null } catch { return null } }
/** Asks the main window, or the one tab this came from, for something only it has room for. False when it is gone. */
export function askMain(w: Word): boolean {
  if (platform.pop) { say(w); return true }
  const to = tab()
  to?.postMessage({ pharos: w }, location.origin)
  return !!to
}
/** The other end of that. */
export function hearAsked(f: (w: Word) => void) {
  if (platform.pop) return hear(f)
  const on = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.pharos && typeof e.data.pharos === 'object') f(e.data.pharos) }
  addEventListener('message', on)
  return () => removeEventListener('message', on)
}
