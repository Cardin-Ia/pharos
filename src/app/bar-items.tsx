import { ArrowLeft, ArrowRight, Copy, Pencil, Plus, Share2, Trash2 } from 'lucide-react'
import { activeProfile, useLayout } from '../store/layout'
import { confirmBox, nameBox, ui } from '../store/ui'
import type { MenuItem } from '../ui/kit'

/** What the menus of the bar hold. The command bar offers the same, so nothing can only be found in one of them. */
export function layoutItems(): MenuItem[] {
  const s = useLayout.getState(), p = activeProfile(s)
  return [
    { key: 'try', label: 'Try things out', disabled: !!s.trial, run: () => { s.tryLayout(); ui({ editing: true }) } },
    { key: 'new', label: 'New layout', icon: <Plus size={15} />, run: async () => { const n = await nameBox('Name the new layout', '', 'Create'); if (n) s.addProfile(n, false) } },
    { key: 'copy', label: `Copy ${p.name}`, icon: <Copy size={14} />, run: async () => { const n = await nameBox('Name the copy', `${p.name} 2`, 'Copy'); if (n) s.addProfile(n, true) } },
    { key: 'rename', label: `Rename ${p.name}`, icon: <Pencil size={14} />, run: async () => { const n = await nameBox('Name this layout', p.name); if (n) s.renameProfile(p.id, n) } },
    { key: 'share', label: `Share ${p.name}`, icon: <Share2 size={14} />, run: () => ui({ sheet: 'share', settingsTab: 'layout', shared: '' }) },
    { key: 'delete', label: `Delete ${p.name}`, icon: <Trash2 size={14} />, danger: true, disabled: s.trial?.original.id === p.id || s.profiles.length < 2, run: async () => { if (await confirmBox({ title: `Delete the ${p.name} layout?`, body: 'Its pages and widget places go. Your tasks, notes and dates stay.', yes: 'Delete', danger: true })) s.removeProfile(p.id) } },
  ]
}
export const addPage = async () => { const n = await nameBox('Name the new page', '', 'Add page'); if (n) { useLayout.getState().addPage(n); ui({ editing: true }) } }
/** What can be done with a page, from the editor and by holding its name. */
export function pageItems(id: string): (MenuItem | 'line')[] {
  const s = useLayout.getState(), p = activeProfile(s), i = p.pages.findIndex((x) => x.id === id), page = p.pages[i]
  return !page ? [] : [
    { key: 'page-rename', label: 'Rename page', icon: <Pencil size={14} />, run: async () => { const n = await nameBox('Name this page', page.name); if (n) s.renamePage(page.id, n) } },
    { key: 'page-left', label: 'Move page left', icon: <ArrowLeft size={14} />, disabled: i === 0, run: () => s.movePage(page.id, -1) },
    { key: 'page-right', label: 'Move page right', icon: <ArrowRight size={14} />, disabled: i === p.pages.length - 1, run: () => s.movePage(page.id, 1) },
    'line',
    { key: 'page-delete', label: 'Delete page', icon: <Trash2 size={14} />, danger: true, disabled: p.pages.length < 2, run: async () => { if (!page.items.length || await confirmBox({ title: `Delete the page ${page.name}?`, body: 'The widgets on it go. What is in them stays.', yes: 'Delete', danger: true })) s.removePage(page.id) } },
  ]
}
