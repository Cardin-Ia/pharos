import type { ScanResult, UsageBucket } from '../core/tokens/types'
import type { Action, CalEvent, Mode, NewNotif } from '../core/types'

export type Role = 'main' | 'island' | 'buddy' | 'dock' | 'tray' | 'remote'
export type Result<T> = { ok: true; data: T } | { ok: false; error: string }
export type SecretName = 'github' | 'ical' | 'anthropicAdmin' | 'openaiAdmin' | 'gmail'

export interface Caps {
  desktop: boolean
  secureSecrets: boolean
  tray: boolean
  hotkeys: boolean
  commands: boolean
  stats: boolean
  nowPlaying: boolean
  logs: boolean
  webhook: boolean
  phone: boolean
  gmail: boolean
  usageApi: boolean
}

export interface Stats { cpu: number; memUsed: number; memTotal: number; diskUsed: number; diskTotal: number; uptime: number; self: { cpu: number; mem: number } }
export interface NowPlaying { title: string; artist: string; app: string; playing: boolean }
export interface GitHubItem { id: string; title: string; repo: string; type: string; at: number; url: string }
export interface GitHubData { login: string; items: GitHubItem[]; days: { day: string; count: number }[]; unread: number | null; notices: { id: string; title: string; repo: string; reason: string; url: string }[] }
export interface MailItem { id: string; from: string; subject: string; snippet: string; at: number; unread: boolean; url: string }
export interface OfficialUsage { buckets: UsageBucket[]; cost: { day: string; usd: number }[]; refreshedAt: number | null }

export interface DesktopSettings {
  launchAtLogin: boolean
  startHidden: boolean
  webhook: { enabled: boolean; port: number }
  phone: { enabled: boolean; port: number }
  nativeNotifications: boolean
}
export interface PhoneInfo { url: string; code: string; codeExpires: number; devices: { id: string; name: string; lastSeen: number }[] }

export interface Platform {
  os: 'win32' | 'darwin' | 'linux' | 'web'
  role: Role
  caps: Caps
  openUrl(url: string): void
  setMode(mode: Mode): Promise<void>
  /** Secret values go in and never come back out. */
  secrets: {
    set(name: SecretName, value: string, remember?: boolean): Promise<Result<true>>
    clear(name: SecretName): Promise<void>
    present(): Promise<Record<SecretName, boolean>>
  }
  deck: {
    /** Asks the person, outside the page, to approve what an action does. */
    approve(action: Action): Promise<boolean>
    approvals(): Promise<Record<string, string>>
    begin(actionId: string): Promise<Result<string>>
    runStep(run: string, index: number): Promise<Result<string>>
  }
  calendar(from: number, to: number): Promise<Result<CalEvent[]>>
  github(user: string): Promise<Result<GitHubData>>
  mail: {
    connect(clientId: string, clientSecret: string): Promise<Result<true>>
    fetch(query: string): Promise<Result<MailItem[]>>
  }
  tokens(): Promise<Result<ScanResult>>
  officialUsage(provider: 'claude' | 'codex', days: number): Promise<Result<OfficialUsage>>
  stats(): Promise<Result<Stats>>
  media: { read(): Promise<Result<NowPlaying | null>>; send(cmd: 'toggle' | 'next' | 'previous'): Promise<void> }
  settings: { get(): Promise<DesktopSettings | null>; set(patch: Partial<DesktopSettings>): Promise<Result<DesktopSettings>> }
  hotkeys(list: { id: string; keys: string }[]): Promise<string[]>
  webhookToken(rotate?: boolean): Promise<string | null>
  phone: { info(newCode?: boolean): Promise<PhoneInfo | null>; revoke(id: string): Promise<void>; publish(state: unknown): void }
  notify(n: { title: string; body?: string; silent: boolean }): void
  win(cmd: 'minimize' | 'maximize' | 'close' | 'quit' | 'show'): void
  /** Island and buddy windows: whether the pointer is over something solid. */
  solid(on: boolean): void
  on(event: 'tick', cb: () => void): () => void
  on(event: 'incoming', cb: (n: NewNotif) => void): () => void
  on(event: 'press', cb: (actionId: string) => void): () => void
  on(event: 'hotkey', cb: (id: string) => void): () => void
  on(event: 'mode', cb: (mode: Mode) => void): () => void
}
