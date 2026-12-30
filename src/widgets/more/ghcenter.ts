import { extra } from '../extra'

export default extra({ id: 'ghcenter', name: 'GitHub center', icon: 'git-pull-request', about: 'What needs you, what you did and how the builds are', shelf: 'Code', size: { w: 6, h: 6 }, words: 'pull requests issues notifications command', view: () => import('./views/life-dev').then((m) => ({ default: m.Center })) })
