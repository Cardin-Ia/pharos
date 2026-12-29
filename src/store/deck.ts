import { allActions, fingerprint } from '../core/actions'
import type { Action, Board, Deck, Slot } from '../core/types'
import { saved, uid } from './persist'

const act = (id: string, label: string, icon: string, color: string, steps: Action['steps']): Slot => ({ kind: 'action', id, action: { id, label, icon, color, steps } })

/** The starter deck only uses harmless in-app and website steps. */
export const starterDeck = (): Deck => ({
  pages: ['home'],
  boards: {
    home: {
      id: 'home', name: 'Home',
      slots: [
        act('d-focus', 'Focus 25', 'timer', '#ff9d5c', [{ type: 'dnd', value: 'on' }, { type: 'timer', minutes: 25, label: 'Focus' }, { type: 'sound', sound: 'bell' }]),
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
        act('d-p3', 'Chill', 'sofa', '#9b8cff', [{ type: 'profile', profile: 'chill' }, { type: 'dnd', value: 'on' }]),
      ],
    },
  },
})

interface DeckState extends Deck {
  /** What each action did when the person approved it. Anything else must be reviewed first. */
  trusted: Record<string, string>
  putSlot: (board: string, slot: Slot) => void
  moveSlot: (board: string, from: number, to: number) => void
  removeSlot: (board: string, id: string) => void
  addBoard: (name: string, parent?: string) => string
  renameBoard: (id: string, name: string) => void
  removePage: (id: string) => void
  trust: (a: Action) => void
  untrust: (id: string) => void
  /** Brings in a deck from a file. Nothing in it can run until it has been reviewed. */
  importDeck: (d: Deck) => void
}

export const useDeck = saved<DeckState>('deck', (set) => {
  const start = starterDeck()
  const editBoard = (id: string, fn: (b: Board) => Board) => set((s) => (s.boards[id] ? { boards: { ...s.boards, [id]: fn(s.boards[id]) } } : s))
  return {
    ...start,
    trusted: Object.fromEntries(allActions(start).map((a) => [a.id, fingerprint(a)])),
    putSlot: (board, slot) => editBoard(board, (b) => ({ ...b, slots: b.slots.some((x) => x.id === slot.id) ? b.slots.map((x) => (x.id === slot.id ? slot : x)) : [...b.slots, slot] })),
    moveSlot: (board, from, to) => editBoard(board, (b) => {
      if (to < 0 || to >= b.slots.length) return b
      const slots = [...b.slots]
      slots.splice(to, 0, ...slots.splice(from, 1))
      return { ...b, slots }
    }),
    removeSlot: (board, id) => set((s) => {
      const b = s.boards[board]
      if (!b) return s
      const boards = { ...s.boards, [board]: { ...b, slots: b.slots.filter((x) => x.id !== id) } }
      const gone = b.slots.find((x) => x.id === id)
      const purge = (bid: string) => {
        for (const x of boards[bid]?.slots ?? []) if (x.kind === 'folder') purge(x.board)
        delete boards[bid]
      }
      if (gone?.kind === 'folder') purge(gone.board)
      return { boards }
    }),
    addBoard: (name, parent) => {
      const id = uid()
      set((s) => ({ boards: { ...s.boards, [id]: { id, name, parent, slots: [] } }, pages: parent ? s.pages : [...s.pages, id] }))
      return id
    },
    renameBoard: (id, name) => editBoard(id, (b) => ({ ...b, name })),
    removePage: (id) => set((s) => (s.pages.length < 2 ? s : { pages: s.pages.filter((p) => p !== id) })),
    trust: (a) => set((s) => ({ trusted: { ...s.trusted, [a.id]: fingerprint(a) } })),
    untrust: (id) => set((s) => ({ trusted: Object.fromEntries(Object.entries(s.trusted).filter(([k]) => k !== id)) })),
    importDeck: (d) => set({ pages: d.pages, boards: d.boards, trusted: {} }),
  }
})

export const isTrusted = (a: Action) => useDeck.getState().trusted[a.id] === fingerprint(a)
