/** Keys inside Pharos. "mod" is Ctrl, or Command on a Mac. */
export const KEYS = {
  palette: { name: 'Command bar', key: 'mod+k' }, signals: { name: 'Signals', key: 'n' }, edit: { name: 'Edit the layout', key: 'e' }, looks: { name: 'Looks', key: 't' },
  numbers: { name: 'Statistics', key: 's' }, rules: { name: 'Rules', key: 'r' }, settings: { name: 'Settings', key: ',' }, focus: { name: 'Start or stop a focus block', key: 'f' }, quiet: { name: 'Do not disturb', key: 'd' }, today: { name: 'Your day', key: 'a' }, shortcuts: { name: 'All keys', key: '?' },
} as const
export type KeyId = keyof typeof KEYS
export type KeyMap = Partial<Record<KeyId, string>>

/** The name of what was pressed, or null for a modifier on its own. */
export function pressed(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }): string | null {
  if (/^(Control|Meta|Alt|Shift|CapsLock|Dead|Unidentified|Process)$/.test(e.key) || !e.key) return null
  const k = e.key === ' ' ? 'space' : e.key.toLowerCase()
  // Shift is part of the sign itself for "?" and the like, and only counts for letters and named keys.
  return [(e.ctrlKey || e.metaKey) && 'mod', e.altKey && 'alt', e.shiftKey && (k.length > 1 || /\p{L}/u.test(k)) && 'shift', k].filter(Boolean).join('+')
}
/** These came later. Someone may have given their key to something else by then, and that stays. */
const LATER: readonly string[] = ['today', 'shortcuts'] satisfies KeyId[]
/** Something that can be pressed: one sign or the name of a key, with the modifiers in front of it. Empty means that it has no key. */
export const isKey = (k: unknown): k is string => typeof k === 'string' && k.length <= 24 && (k === '' || /^(mod\+)?(alt\+)?(shift\+)?([^\s]|[a-z][a-z\d]+)$/u.test(k))
/** One that was saved and is no key at all counts as none, so the first one is back. */
const own = (id: KeyId, mine: KeyMap) => (isKey(mine[id]) ? mine[id] : undefined)
export const keyFor = (id: KeyId, mine: KeyMap): string => own(id, mine) ?? (LATER.includes(id) && Object.entries(mine).some(([o, k]) => o !== id && k === KEYS[id].key) ? '' : KEYS[id].key)
export const keyFrom = (what: string, mine: KeyMap) => (Object.keys(KEYS) as KeyId[]).find((id) => keyFor(id, mine) === what)
/** Keys that mean something else already: Escape closes, digits go to pages, Tab and Enter move and press. */
export const taken = (k: string) => {
  const bare = k.replace(/^(mod\+)?(alt\+)?(shift\+)?/, '')
  // These belong to the browser or the system with every modifier: F5, Ctrl 1, Alt Left, Ctrl plus and so on.
  if (/^(escape|tab|enter|space|backspace|delete|insert|arrow\w+|home|end|page\w+|f\d{1,2}|browser\w+|audio\w+|media\w+|contextmenu|altgraph|printscreen|numlock|scrolllock|pause|fn\w*|launch\w+|\d)$/.test(bare)) return true
  if (k.startsWith('mod+alt+')) return false
  if (k.startsWith('mod+')) return !/^mod\+(k|b|e|;|'|\.|\/|\\|\[|\]|shift\+[aegklfxy])$/.test(k)
  return /^alt\+(shift\+)?[defhtv]$/.test(k)
}
/** "mod+k" as the keys it takes. Plus is a key too. */
export const capsOf = (k: string) => { const l = k.replace(/\+\+$|^\+$/, (x) => (x === '+' ? 'plus' : '+plus')).split('+'); return l.filter(Boolean).map((x) => (x === 'plus' ? '+' : x)) }
export const keyText = (k: string, mac: boolean) => capsOf(k).map((x) => (x === 'mod' ? (mac ? 'Cmd' : 'Ctrl') : x.length === 1 ? x.toUpperCase() : x[0]!.toUpperCase() + x.slice(1))).join(' ')
/** Keys from a file: only for things that exist, and never two for the same. */
export function cleanKeys(o: unknown): KeyMap {
  const out: KeyMap = {}
  if (o && typeof o === 'object') for (const id of Object.keys(KEYS) as KeyId[]) { const v = (o as KeyMap)[id]; if (isKey(v) && (v === '' || !taken(v))) out[id] = v }
  // One of its own that is already something else goes back to how it was. That can free or take another, so it looks again.
  for (let again = true; again;) {
    again = false
    const all = Object.keys(KEYS) as KeyId[]
    for (const id of all) { const k = keyFor(id, out); if (id in out && k && all.some((o) => o !== id && keyFor(o, out) === k)) { delete out[id]; again = true; break } }
  }
  return out
}
