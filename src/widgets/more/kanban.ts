import { extra } from '../extra'

export default extra({ id: 'kanban', name: 'Kanban board', icon: 'square-kanban', about: 'Your tasks on a board with columns of your own', shelf: 'Get things done', size: { w: 7, h: 6 }, words: 'board trello cards columns', view: () => import('./views/life-boards').then((m) => ({ default: m.Kanban })) })
