/**
 * Apps a link may open, by the first part of the link. Only these: some systems have links that change settings or start
 * programs, so an unknown one is never followed. None of these runs anything without the app itself asking first.
 */
const APPS: Record<string, string> = {
  spotify: 'Spotify', discord: 'Discord', slack: 'Slack', vscode: 'VS Code', 'vscode-insiders': 'VS Code Insiders', cursor: 'Cursor', zed: 'Zed', notion: 'Notion', obsidian: 'Obsidian',
  figma: 'Figma', linear: 'Linear', zoommtg: 'Zoom', zoomus: 'Zoom', msteams: 'Teams', steam: 'Steam', tg: 'Telegram', whatsapp: 'WhatsApp', sgnl: 'Signal', things: 'Things', todoist: 'Todoist',
  'x-github-client': 'GitHub Desktop', music: 'Music', podcasts: 'Podcasts', facetime: 'FaceTime', mailto: 'your mail app', tel: 'your phone app',
}

/** The address and the name of the app, when this is a link to one Pharos knows. "spotify:" on its own is enough. */
export function appLink(v: unknown): { url: string; app: string } | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  const m = /^([a-z][a-z0-9+.-]*):\S*$/i.exec(t)
  const app = m && t.length <= 2000 && Object.hasOwn(APPS, m[1]!.toLowerCase()) ? APPS[m[1]!.toLowerCase()]! : null
  return app ? { url: t, app } : null
}
