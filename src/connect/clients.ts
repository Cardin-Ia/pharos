/**
 * Pharos as the sign-in services know it. A client ID is public, it travels in every sign-in address, so it may be in here.
 * With one, connecting is a single button. Without one, the setup asks for the person's own, step by step.
 * A client secret never goes in here.
 */
export const CLIENTS: Record<'google' | 'microsoft' | 'spotify', string> = { google: '1047197056210-oiu2d8ic0s0id53a6heor736i7099plh.apps.googleusercontent.com', microsoft: '', spotify: '' }

/**
 * Google lets this registration answer to the website only. The desktop app signs in through it: the page there hands the answer
 * to the app on the same computer. See public/signin.js.
 */
export const BRIDGE = 'https://cardin-ia.github.io/pharos/signin.html'

const WHO: Record<string, { name: string; web: keyof typeof CLIENTS; desktop: keyof typeof CLIENTS }> = {
  gmailweb: { name: 'Google', web: 'google', desktop: 'google' },
  gcal: { name: 'Google', web: 'google', desktop: 'google' },
  outlook: { name: 'Microsoft', web: 'microsoft', desktop: 'microsoft' },
  spotify: { name: 'Spotify', web: 'spotify', desktop: 'spotify' },
}

/** Who to sign in with and as which app, or nothing when Pharos is not registered there. */
export function builtIn(source: string, desktop: boolean): { name: string; client: string } | undefined {
  const w = Object.hasOwn(WHO, source) ? WHO[source]! : undefined
  const client = w && CLIENTS[desktop ? w.desktop : w.web]
  return client ? { name: w!.name, client } : undefined
}
