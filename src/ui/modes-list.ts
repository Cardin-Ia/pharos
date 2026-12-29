import type { Mode } from '../core/types'
export const MODES: { id: Mode; name: string; icon: string; about: string }[] = [
  { id: 'dashboard', name: 'Full dashboard', icon: 'layout-grid', about: 'Every widget, every page' },
  { id: 'minimal', name: 'Minimal', icon: 'moon', about: 'The time and the next thing' },
  { id: 'island', name: 'Island', icon: 'waves', about: 'A small pill at the top that opens up' },
  { id: 'dock', name: 'Side dock', icon: 'app-window', about: 'A slim strip on the edge' },
  { id: 'deck', name: 'Deck', icon: 'smartphone', about: 'Big buttons for a small touchscreen' },
  { id: 'tray', name: 'Hidden in tray', icon: 'power', about: 'Out of sight, still on watch' },
]
