import { extra } from '../extra'

export default extra({ id: 'mood', name: 'Mood tracker', icon: 'smile', about: 'One tap a day, and a month in color', shelf: 'Day', size: { w: 4, h: 5 }, words: 'feelings diary', view: () => import('./views/life-body').then((m) => ({ default: m.MoodBoard })) })
