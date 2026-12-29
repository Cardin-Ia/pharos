import type { Answer, Ask } from '../connect/types'
import type { ScanResult, UsageBucket } from '../core/tokens/types'
import type { Action, CalEvent, Mode, Step } from '../core/types'

export type Role = 'main' | 'island' | 'buddy' | 'dock' | 'tray' | 'pop' | 'remote'
/** `note` is something the person should know about data that did arrive. */
export type Result<T> = { ok: true; data: T; note?: string } | { ok: false; error: string }
export type Account = 'github' | 'ical' | 'anthropicAdmin' | 'openaiAdmin' | 'xaiManagement' | 'gmail'
/** An account key, or one header value that belongs to a deck button. */
export type SecretName = Account | `deck.${string}` | `link.${string}`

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

export interface Stats { cpu: number; memUsed: number; memTotal: number; diskUsed: number; diskTotal: number; uptime: number; self: { cpu: number; mem: number }; /** Each part of the processor, 0 to 1. */ cores?: number[]; /** Bytes a second. Null while that is not known. */ net?: { down: number; up: number } | null }
/** A program, with all its processes together. `cpu` is its part of the whole processor, 0 to 1. */
export interface Running { name: string; cpu: number; mem: number; count: number }
export type PlayerCommand = 'toggle' | 'next' | 'previous' | 'seek' | 'volume'
export interface NowPlaying {
  title: string
  artist: string
  app: string
  playing: boolean
  album?: string
  /** An https address, or the picture itself as a data address. */
  cover?: string
  /** Milliseconds into the track, and when that was true. While it plays the rest is counted from there. */
  position?: number
  positionAt?: number
  length?: number
  /** 0 to 1. Null when the player does not say. */
  volume?: number | null
  /** What the player lets others do. A command that is left out here has no control on screen. */
  can?: PlayerCommand[]
  /** Why something cannot be done, in one sentence, like an account that does not include it. */
  cannot?: string
  /** Where it plays, like "Kitchen speaker", and where the track can be opened. */
  device?: string
  url?: string
}
export interface GitHubItem { id: string; title: string; repo: string; type: string; at: number; url: string }
export interface GitHubData { login: string; items: GitHubItem[]; /** Set when GitHub's own limit cut the list short, so counts are a minimum. */
  partial: boolean; days: { day: string; count: number }[]; unread: number | null; unreadMore: boolean; notices: { id: string; title: string; repo: string; reason: string; url: string }[] }
export interface MailItem { id: string; from: string; subject: string; snippet: string; at: number; unread: boolean; url: string }
export type OfficialProvider = 'claude' | 'codex' | 'grok'
export interface OfficialUsage { limitReached?: boolean; buckets: UsageBucket[]; cost: { day: string; usd: number }[]; refreshedAt: number | null }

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
  /** Forgets every stored key, and on desktop every approval and paired phone too. */
  erase(): Promise<void>
  setMode(mode: Mode): Promise<void>
  /** What the windows outside the page should look like: whether a buddy floats, and which edge the dock sits on. */
  floating(state: { buddy: boolean; dock: 'left' | 'right' }): void
  /** Secret values go in and never come back out. */
  secrets: {
    set(name: SecretName, value: string, remember?: boolean): Promise<Result<true>>
    clear(name: string): Promise<void>
    present(): Promise<Record<Account, boolean>>
  }
  deck: {
    /** Asks the person, outside the page, to approve what an action does. */
    approve(action: Action): Promise<boolean>
    approvals(): Promise<Record<string, string>>
    /** The deck as it is now. An approval for a button that changed or went away ends here. */
    sync(actions: Action[]): void
    begin(actionId: string): Promise<Result<string>>
    runStep(run: string, index: number): Promise<Result<string>>
  }
  /** A request of a connection. The keys it names are put in on the way out. */
  ask(link: string, ask: Ask): Promise<Result<Answer>>
  /** Keeps a key of a connection, together with the only hosts it may go to. */
  keep(name: string, value: string, hosts: string[], remember?: boolean): Promise<Result<true>>
  /** Opens the sign-in page of a connection in the browser and waits for the answer. The tokens stay with the platform and are never returned. */
  signIn?(link: string, source: string, client: string, secret?: string): Promise<Result<true>>
  /** Keeps the sign-in tried under trial(link) after the connection test succeeds. */
  finishSignIn?(link: string, remember: boolean): Promise<Result<true>>
  signOut?(link: string): Promise<void>
  /** One of the few fixed things a connection may do besides reading, like pausing the music. What is sent for each is written in the app, never in the call. */
  control?(link: string, source: string, command: PlayerCommand, value?: number): Promise<Result<true>>
  /** Sends one saved web request from the browser. The desktop app sends its own through runStep. */
  request(step: Extract<Step, { type: 'request' }>): Promise<Result<string>>
  calendar(from: number, to: number): Promise<Result<CalEvent[]>>
  github(user: string): Promise<Result<GitHubData>>
  mail: {
    connect(clientId: string, clientSecret: string): Promise<Result<true>>
    fetch(query: string): Promise<Result<MailItem[]>>
  }
  tokens(): Promise<Result<ScanResult>>
  /** `team` is only for xAI, whose billing address holds the team's ID. */
  officialUsage(provider: OfficialProvider, days: number, team?: string): Promise<Result<OfficialUsage>>
  stats(): Promise<Result<Stats>>
  /** What is running, the ones that use the most. Only the desktop app can see that. */
  running?(): Promise<Result<Running[]>>
  media: { read(): Promise<Result<NowPlaying | null>>; send(cmd: PlayerCommand, value?: number): Promise<void> }
  settings: { get(): Promise<DesktopSettings | null>; set(patch: Partial<DesktopSettings>): Promise<Result<DesktopSettings>> }
  hotkeys(list: { id: string; keys: string }[]): Promise<string[]>
  webhookToken(rotate?: boolean): Promise<string | null>
  phone: { info(newCode?: boolean): Promise<PhoneInfo | null>; revoke(id: string): Promise<void>; publish(state: unknown): void }
  notify(n: { title: string; body?: string; silent: boolean }): void
  win(cmd: 'minimize' | 'maximize' | 'close' | 'quit' | 'show'): void
  /** Pop-outs that stay on top, in the desktop app. What is shown goes by the names in src/popout/pops.ts. */
  pop?: { open(show: string, size: { width: number; height: number }): Promise<void>; close(show: string): Promise<void> }
  /** Island and buddy windows: whether the pointer is over something solid. */
  solid(on: boolean): void
  on(event: 'tick', cb: () => void): () => void
  /** What a script sent to the webhook, exactly as it came. It goes through parseWebhook here too. */
  on(event: 'incoming', cb: (body: unknown) => void): () => void
  on(event: 'press', cb: (actionId: string) => void): () => void
  on(event: 'hotkey', cb: (id: string) => void): () => void
  on(event: 'mode', cb: (mode: Mode) => void): () => void
}
