import { allActions, cleanDeck } from '../core/actions'
import { PREFIX } from '../platform/storage'
import { useData } from '../store/data'
import { useDeck } from '../store/deck'
import { cleanProfiles, useLayout } from '../store/layout'
import { defaults, settings, useSettings, type Settings } from '../store/settings'
import { toast, ui } from '../store/ui'
import { cleanTheme } from '../theme/themes'
import { pickFile } from './kit'

/** Settings worth carrying to another computer. Keys and tokens are never part of an export. */
const CARRY = ['theme', 'background', 'backgroundDim', 'gradient', 'performance', 'motion', 'tilt', 'clock24', 'celsius', 'buddy', 'sound', 'quiet', 'urgentBreaksThrough', 'eventLead', 'brief', 'budget', 'focus', 'deckColumns', 'dockSide', 'mailQuery'] as const

export function exportFile(withContent: boolean) {
  const s = settings()
  const d = useData.getState()
  const deck = useDeck.getState()
  const l = useLayout.getState()
  const out = {
    app: 'pharos', version: 1, made: new Date().toISOString(),
    settings: Object.fromEntries(CARRY.map((k) => [k, s[k]])), themes: s.customThemes, prices: s.prices,
    layouts: { profiles: l.profiles, active: l.active }, deck: { pages: deck.pages, boards: deck.boards },
    ...(withContent && { content: { tasks: d.tasks, deadlines: d.deadlines, notes: d.notes, reminders: d.reminders, focusLog: d.focusLog } }),
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }))
  a.download = `pharos-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const same = (a: unknown, b: unknown): boolean =>
  typeof a === typeof b && (a === null) === (b === null) && Array.isArray(a) === Array.isArray(b) && (typeof a !== 'object' || a === null || Array.isArray(a) || Object.keys(a).every((k) => k in (b as object) && same((a as any)[k], (b as any)[k])))

export function applyImport(j: any): string[] {
  if (j?.app !== 'pharos') throw new Error('That is not a Pharos export file.')
  const did: string[] = []
  const patch: Partial<Settings> = {}
  for (const k of CARRY) {
    const v = j.settings?.[k]
    // Keep a value only if it has the same shape as the default one.
    if (v !== undefined && (k === 'background' ? v === null || typeof v === 'string' : same(defaults[k], v))) (patch as any)[k] = v
  }
  const themes = (Array.isArray(j.themes) ? j.themes : []).map(cleanTheme).filter(Boolean).slice(0, 50)
  if (themes.length) patch.customThemes = themes
  if (Array.isArray(j.prices)) patch.prices = j.prices.filter((p: any) => p && typeof p.id === 'string' && ['input', 'output', 'cacheRead', 'cacheWriteShort', 'cacheWriteLong'].every((k) => typeof p[k] === 'number' && p[k] >= 0) && ['claude', 'codex'].includes(p.provider)).slice(0, 200)
  if (Object.keys(patch).length) { useSettings.setState(patch); did.push('settings') }
  const profiles = cleanProfiles(j.layouts?.profiles)
  if (profiles) { useLayout.getState().replaceAll(profiles, profiles.some((p) => p.id === j.layouts.active) ? j.layouts.active : profiles[0]!.id); did.push('layouts') }
  const deck = cleanDeck(j.deck)
  if (deck) { useDeck.getState().importDeck(deck); did.push('deck') }
  const c = j.content
  if (c && typeof c === 'object') {
    const list = (x: unknown, ok: (o: any) => boolean) => (Array.isArray(x) ? x.filter((o) => o && typeof o === 'object' && typeof o.id === 'string' && ok(o)).slice(0, 5000) : undefined)
    const next = {
      tasks: list(c.tasks, (o) => typeof o.title === 'string'), deadlines: list(c.deadlines, (o) => typeof o.title === 'string' && typeof o.at === 'number'),
      notes: list(c.notes, (o) => typeof o.text === 'string'), reminders: list(c.reminders, (o) => typeof o.title === 'string' && typeof o.at === 'number'),
      focusLog: Array.isArray(c.focusLog) ? c.focusLog.filter((o: any) => typeof o?.at === 'number' && typeof o?.minutes === 'number') : undefined,
    }
    useData.setState(Object.fromEntries(Object.entries(next).filter(([, v]) => v)))
    did.push('tasks and notes')
  }
  return did
}

export async function importFile() {
  const [f] = await pickFile('.json,application/json')
  if (!f) return
  try {
    const did = applyImport(JSON.parse(await f.text()))
    toast(`Brought in ${did.join(', ')}.`, 'good')
    if (did.includes('deck') && allActions(useDeck.getState()).length) ui({ sheet: 'review' })
  } catch (e) {
    toast(e instanceof SyntaxError ? 'That file could not be read.' : (e as Error).message, 'bad')
  }
}

export function eraseAll() {
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k)
  sessionStorage.clear()
  location.reload()
}
