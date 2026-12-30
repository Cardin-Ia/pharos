import { extra } from '../extra'

export default extra({ id: 'meetings', name: 'Meeting assistant', icon: 'users', about: 'What is next, with room to prepare and take notes', shelf: 'School and work', size: { w: 5, h: 6 }, words: 'agenda notes call prep', view: () => import('./views/life-meetings').then((m) => ({ default: m.Meetings })) })
