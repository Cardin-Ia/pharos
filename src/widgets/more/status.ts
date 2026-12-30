import { onOff } from '../../core/options'
import { extra } from '../extra'

export const options = {
  github: onOff('GitHub', true), openai: onOff('OpenAI', true), claude: onOff('Claude', true), vercel: onOff('Vercel', true), cloudflare: onOff('Cloudflare', true), npm: onOff('npm', true), netlify: onOff('Netlify', false), supabase: onOff('Supabase', false), docker: onOff('Docker', false), discord: onOff('Discord', false), notion: onOff('Notion', false), linear: onOff('Linear', false),
}
export default extra({ id: 'status', name: 'Service status', icon: 'activity', about: 'Whether GitHub, OpenAI, Claude and others are up', shelf: 'Code', size: { w: 4, h: 5 }, words: 'outage uptime down statuspage', options, view: () => import('./views/life-dev').then((m) => ({ default: m.Status })) })
