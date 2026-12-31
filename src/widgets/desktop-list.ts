import { onOff } from '../core/options'
import { extra } from './extra'

const at = (name: 'Suggestions' | 'Clips' | 'NetSpeed' | 'Drives' | 'Graphics' | 'AppTime' | 'Downloads' | 'Servers' | 'Batteries') => () => import('./desktop').then((m) => ({ default: m[name] }))
export const servers = { all: onOff('Show every program', false, 'Otherwise only what looks like something you are building.') }
/** What only the desktop app can see. The views are in ./desktop, and what they ask for is in electron/. */
export const DESKTOP = [
  extra({ id: 'workspaces', name: 'Window workspaces', icon: 'app-window', about: 'Save Pharos pop-outs and restore positions of other open apps', words: 'desktop windows layouts screens', shelf: 'Pharos', size: { w: 4, h: 4 }, desktop: true, view: () => import('./WindowTools').then((m) => ({ default: m.Workspaces })) }),
  extra({ id: 'mixer', name: 'App volume', icon: 'volume-2', about: 'Adjust playing apps on Windows, or Music and Spotify on Mac', words: 'sound volume mixer audio', shelf: 'Music and video', size: { w: 4, h: 4 }, desktop: true, view: () => import('./WindowTools').then((m) => ({ default: m.Mixer })) }),
  extra({ id: 'cliphistory', name: 'Clipboard history', icon: 'clipboard', about: 'What you copied lately, once you switch it on', words: 'copy paste recent', shelf: 'Handy', size: { w: 4, h: 5 }, desktop: true, view: at('Clips') }),
  extra({ id: 'network', name: 'Network speed', icon: 'wifi', about: 'Down and up over the last hour', words: 'internet traffic bandwidth', shelf: 'Handy', size: { w: 5, h: 4 }, desktop: true, view: at('NetSpeed') }),
  extra({ id: 'drives', name: 'Storage', icon: 'database', about: 'How full each drive is', words: 'disk space usb', shelf: 'Handy', size: { w: 4, h: 4 }, desktop: true, view: at('Drives') }),
  extra({ id: 'gpu', name: 'Graphics card', icon: 'cpu', about: 'How busy it is, with memory and heat where it says so', words: 'gpu nvidia amd video', shelf: 'Handy', size: { w: 3, h: 3 }, desktop: true, view: at('Graphics') }),
  extra({ id: 'apptime', name: 'App time', icon: 'app-window', about: 'Which apps your day went to, once you switch it on', words: 'screen time usage timeline', shelf: 'Get things done', size: { w: 5, h: 5 }, desktop: true, view: at('AppTime') }),
  extra({ id: 'fileSuggestions', name: 'File suggestions', icon: 'folder', about: 'Open recent downloads, familiar files and your working folder', words: 'files recent downloads project copied paths frequent', shelf: 'Handy', size: { w: 4, h: 5 }, desktop: true, view: at('Suggestions') }),
  extra({ id: 'downloads', name: 'Downloads', icon: 'folder', about: 'Sorts loose files into folders, after asking', words: 'files organize tidy', shelf: 'Handy', size: { w: 4, h: 5 }, desktop: true, view: at('Downloads') }),
  extra({ id: 'localservers', name: 'Local servers', icon: 'server', about: 'What is listening on this computer, one press from open', words: 'localhost port dev', shelf: 'Code', size: { w: 4, h: 4 }, desktop: true, options: servers, view: at('Servers') }),
  extra({ id: 'batteries', name: 'Batteries', icon: 'headphones', about: 'Mouse, keyboard and earphones, as far as they say', words: 'bluetooth charge', shelf: 'Handy', size: { w: 3, h: 3 }, desktop: true, view: at('Batteries') }),
]
