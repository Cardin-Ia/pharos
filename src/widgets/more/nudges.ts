import { amount, pick } from '../../core/options'
import { extra } from '../extra'

const every = (v: number) => (v ? `${v} min` : 'Never')
const HINT = 'A quiet signal, only while you are using Pharos and never in quiet hours.'
export const options = {
  what: pick('Count', 'both', [{ id: 'both', name: 'Both' }, { id: 'water', name: 'Water' }, { id: 'breaks', name: 'Breaks' }]),
  goal: amount('Glasses a day', 8, 1, 16),
  water: { ...amount('Remind me to drink every', 0, 0, 180, 15, every), hint: HINT },
  breaks: { ...amount('Remind me of a break every', 0, 0, 180, 5, every), hint: HINT },
}
export default extra({ id: 'nudges', name: 'Water and breaks', icon: 'glass-water', about: 'Count glasses and breaks, with a nudge if you like', shelf: 'Day', size: { w: 3, h: 4 }, words: 'drink hydrate glass pause stretch rest health', options, view: () => import('./views/nudges') })
