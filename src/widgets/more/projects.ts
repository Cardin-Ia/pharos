import { extra } from '../extra'

export default extra({ id: 'projects', name: 'Projects', icon: 'folder-kanban', about: 'Steps, progress and what waits for what', shelf: 'Get things done', size: { w: 5, h: 6 }, words: 'subtasks dependencies plan', view: () => import('./views/life-projects').then((m) => ({ default: m.Projects })) })
