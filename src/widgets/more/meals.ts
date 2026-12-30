import { amount } from '../../core/options'
import { extra } from '../extra'

export const options = {
  glasses: amount('Glasses a day', 8, 3, 16),
}
export default extra({ id: 'meals', name: 'Water and meals', icon: 'utensils', about: 'Glasses of water and what you are eating this week', shelf: 'Day', size: { w: 4, h: 5 }, words: 'food drink lunch dinner hydration', options, view: () => import('./views/life-body').then((m) => ({ default: m.Meals })) })
