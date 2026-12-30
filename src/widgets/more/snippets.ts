import { extra } from '../extra'

export default extra({ id: 'snippets', name: 'Snippets', icon: 'braces', about: 'Text and code you use again, one click to copy', shelf: 'Code', size: { w: 4, h: 5 }, words: 'code clipboard template', view: () => import('./views/life-dev').then((m) => ({ default: m.Snippets })) })
