import { amount } from '../../core/options'
import { extra } from '../extra'

export const options = {
  goal: amount('A good night', 8, 5, 11, 0.5, (v) => `${v} hours`),
}
export default extra({ id: 'sleep', name: 'Sleep schedule', icon: 'bed', about: 'Your bedtime, and the nights behind you', shelf: 'Day', size: { w: 4, h: 5 }, words: 'bedtime wake night', options, view: () => import('./views/life-body').then((m) => ({ default: m.Nights })) })
