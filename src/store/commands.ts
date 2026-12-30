import { saved } from './persist'

export const useCommands = saved<{ recent: string[]; pinned: string[] }>('commands', () => ({ recent: [], pinned: [] }))
export const picked = (id: string) => useCommands.setState(({ recent }) => ({ recent: [id, ...recent.filter((x) => x !== id)].slice(0, 5) }))
export const pin = (id: string) => useCommands.setState(({ pinned }) => ({ pinned: pinned.includes(id) ? pinned.filter((x) => x !== id) : [...pinned, id] }))
