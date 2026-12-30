import { pick } from '../../core/options'
import { extra } from '../extra'

export const options = {
  range: pick('Counts', 'month', [{ id: 'week', name: '7 days' }, { id: 'month', name: 'This month' }, { id: 'all', name: 'Everything' }]),
}
export default extra({ id: 'models', name: 'Model comparison', icon: 'scale', about: 'What each model did, and what others would have cost', shelf: 'Code', size: { w: 6, h: 5 }, words: 'claude gpt gemini grok price tokens', options, view: () => import('./views/life-ai').then((m) => ({ default: m.Models })) })
