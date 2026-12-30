import { allActions, boardsUnder, findAction, fingerprint, needsApproval } from '../core/actions'
import { savedKeys } from '../core/secrets'
import type { Action, Board, Deck, Slot } from '../core/types'
import { caps, platform } from '../platform'
import { saved, uid } from './persist'

const act = (id: string, label: string, icon: string, color: string, steps: Action['steps']): Slot => ({ kind: 'action', id, action: { id, label, icon, color, steps } })

/** The buttons a new deck comes with. In-app and website steps only, so there is nothing in them to approve. */
export const starterDeck = (): Deck => ({
  pages: ['home'],
  boards: {
    home: {
      id: 'home', name: 'Home',
      slots: [
        act('d-focus', 'Focus 25', 'timer', '#ff9d5c', [{ type: 'timer', minutes: 25, label: 'Focus' }]),
        act('d-deep', 'Deep work', 'anchor', '#3fc1d0', [{ type: 'dnd', value: 'on' }, { type: 'timer', minutes: 50, label: 'Deep work' }, { type: 'sound', sound: 'bell' }]),
        act('d-github', 'GitHub', 'git-branch', '#9b8cff', [{ type: 'url', url: 'https://github.com/' }]),
        act('d-cal', 'Calendar', 'calendar', '#4aa8ff', [{ type: 'url', url: 'https://calendar.google.com/' }]),
        act('d-dnd', 'Quiet', 'bell-off', '#5fc9a8', [{ type: 'dnd', value: 'toggle' }]),
        { kind: 'folder', id: 'f-looks', label: 'Looks', icon: 'palette', color: '#ff7fb2', board: 'looks' },
        { kind: 'folder', id: 'f-spaces', label: 'Layouts', icon: 'layout-grid', color: '#ffc857', board: 'spaces' },
      ],
    },
    looks: {
      id: 'looks', name: 'Looks', parent: 'home',
      slots: [
        act('d-t1', 'Night', 'lamp', '#ffcb70', [{ type: 'theme', theme: 'night-watch' }]),
        act('d-t2', 'Limestone', 'landmark', '#4aa8ff', [{ type: 'theme', theme: 'alexandria' }]),
        act('d-t3', 'Flags', 'flag', '#ff5d5d', [{ type: 'theme', theme: 'signal-flags' }]),
        act('d-t4', 'Radar', 'radar', '#5dff8f', [{ type: 'theme', theme: 'radar' }]),
        act('d-t5', 'Aurora', 'sparkles', '#b08cff', [{ type: 'theme', theme: 'aurora' }]),
      ],
    },
    spaces: {
      id: 'spaces', name: 'Layouts', parent: 'home',
      slots: [
        act('d-p1', 'Work', 'briefcase', '#ffb454', [{ type: 'profile', profile: 'work' }]),
        act('d-p2', 'School', 'graduation-cap', '#5fc9a8', [{ type: 'profile', profile: 'school' }]),
        act('d-p3', 'Chill', 'sofa', '#9b8cff', [{ type: 'profile', profile: 'chill' }]),
      ],
    },
  },
})

const firstDeck = () => { const d = starterDeck(); return { ...d, trusted: Object.fromEntries(allActions(d).map((a) => [a.id, fingerprint(a)])) } }
/** Nothing was ever put on it. */
const untouched = (d: Partial<Deck>) => { const b = Object.values(d.boards ?? {}); return b.length === 1 && b[0]!.id === 'home' && b[0]!.name === 'Home' && !b[0]!.slots?.length && !b[0]!.apps?.length }

interface DeckState extends Deck {
  /** What each action did when the person approved it. Anything else must be reviewed first. */
  trusted: Record<string, string>
  putSlot: (board: string, slot: Slot) => void
  moveSlot: (board: string, from: number, to: number) => void
  removeSlot: (board: string, id: string) => void
  addBoard: (name: string, parent?: string) => string
  renameBoard: (id: string, name: string) => void
  /** The apps a page comes up with. */
  setApps: (id: string, apps: string[]) => void
  removePage: (id: string) => void
  trust: (a: Action) => void
  untrust: (id: string) => void
  /** Adds the ready-made buttons, because the person asked for them. */
  addStarters: () => void
}

/** The boards with this button in place, new or in the spot it had. */
export const withSlot = (s: Pick<Deck, 'boards'>, board: string, slot: Slot): Deck['boards'] => {
  const b = s.boards[board]
  if (!b) return s.boards
  return { ...s.boards, [board]: { ...b, slots: b.slots.some((x) => x.id === slot.id) ? b.slots.map((x) => (x.id === slot.id ? slot : x)) : [...b.slots, slot] } }
}

export const useDeck = saved<DeckState>('deck', (set, get) => {
  const editBoard = (id: string, fn: (b: Board) => Board) => set((s) => (s.boards[id] ? { boards: { ...s.boards, [id]: fn(s.boards[id]) } } : s))
  /** Takes boards out whole, along with every approval their buttons had. */
  const without = (s: DeckState, gone: Set<string>, extra: Action[] = []): Pick<DeckState, 'boards' | 'trusted'> => {
    const dead = [...extra, ...[...gone].flatMap((b) => s.boards[b]?.slots.flatMap((x) => (x.kind === 'action' ? [x.action] : [])) ?? [])]
    const ids = new Set(dead.map((a) => a.id))
    return { boards: Object.fromEntries(Object.entries(s.boards).filter(([k]) => !gone.has(k))), trusted: Object.fromEntries(Object.entries(s.trusted).filter(([k]) => !ids.has(k))) }
  }
  return {
    ...firstDeck(),
    putSlot: (board, slot) => set((s) => ({ boards: withSlot(s, board, slot) })),
    moveSlot: (board, from, to) => {
      // Told by neighbour and not by number, because another window may add or remove buttons in between.
      const now = get().boards[board]?.slots ?? []
      const id = now[from]?.id
      const next = now[to]?.id
      if (!id || !next || id === next) return
      editBoard(board, (b) => {
        const it = b.slots.find((x) => x.id === id)
        const slots = b.slots.filter((x) => x.id !== id)
        const at = slots.findIndex((x) => x.id === next)
        if (!it || at < 0) return b
        slots.splice(to > from ? at + 1 : at, 0, it)
        return { ...b, slots }
      })
    },
    removeSlot: (board, id) => set((s) => {
      const b = s.boards[board]
      const gone = b?.slots.find((x) => x.id === id)
      if (!b || !gone) return s
      const next = without(s, gone.kind === 'folder' ? boardsUnder(s, gone.board) : new Set(), gone.kind === 'action' ? [gone.action] : [])
      return { ...next, boards: { ...next.boards, [board]: { ...b, slots: b.slots.filter((x) => x.id !== id) } } }
    }),
    addBoard: (name, parent) => {
      const id = uid()
      set((s) => ({ boards: { ...s.boards, [id]: { id, name, parent, slots: [] } }, pages: parent ? s.pages : [...s.pages, id] }))
      return id
    },
    renameBoard: (id, name) => editBoard(id, (b) => ({ ...b, name })),
    setApps: (id, apps) => editBoard(id, ({ apps: _, ...b }) => ({ ...b, ...(apps.length && { apps }) })),
    removePage: (id) => set((s) => (s.pages.length < 2 || !s.pages.includes(id) ? s : { ...without(s, boardsUnder(s, id)), pages: s.pages.filter((p) => p !== id) })),
    trust: (a) => set((s) => ({ trusted: { ...s.trusted, [a.id]: fingerprint(a) } })),
    untrust: (id) => set((s) => ({ trusted: Object.fromEntries(Object.entries(s.trusted).filter(([k]) => k !== id)) })),
    addStarters: () => set((s) => {
      const d = starterDeck()
      const have = new Set(allActions(s).map((a) => a.id))
      const fresh = allActions(d).filter((a) => !have.has(a.id))
      if (!fresh.length) return s
      const home = s.pages[0]!
      const slots = d.boards.home!.slots.filter((x) => (x.kind === 'action' ? !have.has(x.action.id) : !s.boards[x.board]))
      return {
        boards: { ...Object.fromEntries(['looks', 'spaces'].filter((k) => !s.boards[k]).map((k) => [k, { ...d.boards[k]!, parent: home }])), ...s.boards, [home]: { ...s.boards[home]!, slots: [...s.boards[home]!.slots, ...slots] } },
        trusted: { ...s.trusted, ...Object.fromEntries(fresh.map((a) => [a.id, fingerprint(a)])) },
      }
    }),
  }
}, {
  version: 2,
  // The deck used to start empty. One that still is gets the first buttons this one time.
  migrate: (old, from) => (from < 2 && untouched(old) ? { ...old, ...firstDeck() } : old),
  // A stored header value goes once the button it belonged to is gone from disk, and never before.
  after: (was, is) => {
    if (was.boards === is.boards) return
    const kept = new Set(allActions(is).flatMap(savedKeys))
    for (const k of new Set(allActions(was).flatMap(savedKeys))) if (!kept.has(k)) void platform.secrets.clear(k)
  },
})

/** A backup cannot bring back an approval the desktop app has since withdrawn. */
export async function restoredTrust(deck: DeckState) {
  const trusted = { ...deck.trusted }
  if (!caps.commands) return trusted
  const approved: Record<string, string> = await platform.deck.approvals().catch(() => ({}))
  for (const id of Object.keys(trusted)) {
    const a = findAction(deck, id)
    if (!a || (needsApproval(a) && approved[id] !== fingerprint(a))) delete trusted[id]
  }
  return trusted
}

const prints = new WeakMap<Action, string>()
const printOf = (a: Action) => { let p = prints.get(a); if (!p) prints.set(a, (p = fingerprint(a))); return p }
/** Approved exactly as it stands now, and the only button with its id. */
export const isTrusted = (a: Action) => {
  const s = useDeck.getState()
  const now = findAction(s, a.id)
  // The button may have been replaced while a question about the old one was open.
  return !!now && Object.hasOwn(s.trusted, a.id) && s.trusted[a.id] === printOf(a) && printOf(now) === printOf(a)
}
