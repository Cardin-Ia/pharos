import gmail from './sources/gmailweb'
import spotify, { playback } from './sources/spotify'
import type { Answer, Ask } from './types'

// Main is bundled without Vite's source glob. Only these built-in services can ask for a sign-in.
export const accounts = {
  sources: { [spotify.id]: spotify, [gmail.id]: gmail },
  current: async (source: string, ask: (a: Ask) => Promise<Answer>) => source === spotify.id ? playback(ask) : null,
}
