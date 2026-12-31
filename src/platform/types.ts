import type { Answer, Ask } from '../connect/types'
import type { ScanResult, UsageBucket } from '../core/tokens/types'
import type { Action, CalEvent, Mode, Step } from '../core/types'
import type { Roam, Screen } from '../core/roam'
import type { Verb } from '../link/words'

export type Role = 'main' | 'island' | 'buddy' | 'dock' | 'tray' | 'pop' | 'bar' | 'remote'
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
  /** The computer's own volume, and which app is in front. */
  system: boolean
  gmail: boolean
  usageApi: boolean
}

export interface Stats { cpu: number; memUsed: number; memTotal: number; diskUsed: number; diskTotal: number; uptime: number; self: { cpu: number; mem: number }; /** Each part of the processor, 0 to 1. */ cores?: number[]; /** Bytes a second. Null while that is not known. */ net?: { down: number; up: number } | null }
/** A program, with all its processes together. `cpu` is its part of the whole processor, 0 to 1. */
export interface Running { name: string; cpu: number; mem: number; count: number }
/** A drive or a card, in bytes. */
export interface Drive { id: string; name: string; total: number; used: number }
/** `busy` is 0 to 1, or null when the computer does not say. */
export interface Gpu { name: string; busy: number | null; memUsed?: number; memTotal?: number; heat?: number }
/** Something on this computer that waits for connections. `open` means that others on the network could reach it too. */
export interface LocalServer { port: number; app: string; open: boolean }
export interface BlueThing { name: string; parts: { part: '' | 'left' | 'right' | 'case'; level: number }[] }
export interface Clip { id: string; text: string; at: number }
export interface AppDay { day: string; spans: { app: string; from: number; to: number }[] }
export interface FileSuggestion { id: string; name: string; reason: string; action: 'Open file' | 'Open folder' | 'Show in folder' }
/** `to` is the folder it would go in, or null when Pharos does not know the kind. */
export interface Download { name: string; size: number; at: number; to: string | null }
/** Things only the desktop app can look up. None of them leaves the computer. */
export interface Local {
  canUseClipboard(): Promise<boolean>
  drives(): Promise<Result<Drive[]>>
  gpu(): Promise<Result<Gpu[]>>
  servers(): Promise<Result<LocalServer[]>>
  blue(): Promise<Result<BlueThing[]>>
  clips(): Promise<{ on: boolean; list: Clip[]; /** How many looked like a secret and were left out. */ skipped: number }>
  /** Puts one back on the clipboard, drops one, or drops all of them. */
  clip(what: 'copy' | 'drop' | 'clear', id?: string): Promise<void>
  appTime(): Promise<{ on: boolean; days: AppDay[] }>
  clearAppTime(): Promise<void>
  suggestions(): Promise<Result<FileSuggestion[]>>
  useSuggestion(id: string): Promise<Result<boolean>>
  downloads(): Promise<Result<{ files: Download[]; undo: number }>>
  /** Moves them after a question outside of the page. An empty error means that the answer was no. */
  tidyDownloads(names: string[]): Promise<Result<number>>
  undoDownloads(): Promise<Result<number>>
  /** The text on the clipboard, for a command that was just chosen. */
  clipboard(text?: string): Promise<string>
  /** A picture of the screen, as a PNG. The window of Pharos steps aside for it. */
  shot(): Promise<Result<Uint8Array>>
}
export interface Volume { value: number; muted: boolean }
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
export interface MailItem { id: string; from: string; subject: string; snippet: string; at: number; unread: boolean; url: string; /** The mailbox it came to. */ to?: string; /** The search for replies found it. */ reply?: boolean; /** False when it is not waiting in the inbox. */ inbox?: boolean; /** Only here to be looked at: the newest of the inbox, and what was sent or is not sent yet. */ box?: MailBox; /** Who it goes to. */ who?: string }
export type MailBox = 'inbox' | 'sent' | 'drafts'
export type OfficialProvider = 'claude' | 'codex' | 'grok'
export interface OfficialUsage { limitReached?: boolean; buckets: UsageBucket[]; cost: { day: string; usd: number }[]; refreshedAt: number | null }

export interface DesktopSettings {
  launchAtLogin: boolean
  startHidden: boolean
  webhook: { enabled: boolean; port: number }
  mirror?: { enabled: boolean; port: number }
  phone: { enabled: boolean; port: number }
  /** The Pharos website in a browser on this same computer. */
  site: { enabled: boolean; port: number }
  nativeNotifications: boolean
  clipboardAccess: boolean
  fileWatching: boolean
  windowInfo: boolean
  /** Remembers what was copied, until Pharos closes. */
  clips: boolean
  /** Counts which app was in front. */
  appTime: boolean
}
export interface PhoneInfo {
  /** Where a phone finds this computer, and where a browser on it does. Empty when that is off. */
  url: string; here: string
  code: string; codeExpires: number
  /** What the QR code holds: the address and a longer secret, behind a # so that it is never sent anywhere. */
  scan: string
  /** Phones from before the traffic was encrypted, which have to pair again. */
  old: number
  /** False when keys cannot be kept here, so that pairing ends with Pharos. */
  safe: boolean
  /** True while a removed device is not off the saved list yet. */
  unsaved: boolean
  devices: { id: string; name: string; kind: 'phone' | 'web' | 'mirror'; lastSeen: number; here: boolean }[]
}

/** A press that was not made here, with the number the desktop side gave it. */
export interface Via { kind: 'phone' | 'hotkey'; press: number }

export interface AppSound { id: string; name: string; level: number }
export interface Platform {
  workspace?: {
    other(action: 'save' | 'restore' | 'count'): Promise<Result<number>>
    snapshot(): Promise<import('../core/workspaces').PanelBox[]>
    restore(boxes: import('../core/workspaces').PanelBox[]): Promise<boolean>
  }
  appSounds?(change?: { id: string; level: number }): Promise<Result<AppSound[]>>
  os: 'win32' | 'darwin' | 'linux' | 'web'
  role: Role
  caps: Caps
  openUrl(url: string): void
  /** Forgets every stored key, and on desktop every approval and paired phone too. */
  erase(): Promise<void>
  setMode(mode: Mode): Promise<void>
  /** What the windows outside the page should look like: whether a buddy floats, and which edge the dock sits on. */
  floating(state: { buddy: boolean; dock: 'left' | 'right'; /** Where buddies walk outside of the window. */ roam?: Roam }): void
  /** The screens of this computer. */
  screens?(): Promise<Screen[]>
  /** Secret values go in and never come back out. */
  secrets: {
    set(name: SecretName, value: string, remember?: boolean): Promise<Result<true>>
    clear(name: string): Promise<void>
    present(): Promise<Record<Account, boolean>>
  }
  deck: {
    /** Asks the person, outside the page, to approve what an action does. */
    approve(action: Action, /** What the rules in it are called and do right now, by id. */ rules?: Record<string, string>): Promise<boolean>
    approvals(): Promise<Record<string, string>>
    /** The deck as it is now. An approval for a button that changed or went away ends here. */
    sync(actions: Action[]): void
    /** `half` is for a switch with steps for on and for off. */
    begin(actionId: string, half?: 'off', /** When it was not pressed here. */ via?: Via, /** As for approve. */ rules?: Record<string, string>): Promise<Result<string>>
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
  /** Opens the school's own Canvas sign-in in a window and waits until it is through. It is on trial until `true` keeps it, and `false` drops it again. Null signs out. */
  school?(what: string | boolean | null): Promise<Result<true>>
  /** One of the few fixed things a connection may do besides reading, like pausing the music. What is sent for each is written in the app, never in the call. */
  control?(link: string, source: string, command: PlayerCommand, value?: number): Promise<Result<true>>
  /** Sends one saved web request from the browser. The desktop app sends its own through runStep. */
  request(step: Extract<Step, { type: 'request' }>): Promise<Result<string>>
  calendar(from: number, to: number): Promise<Result<CalEvent[]>>
  github(user: string): Promise<Result<GitHubData>>
  /** Signs in to GitHub with a short code. `start` opens the page for it, `finish` waits for the person. */
  githubSignIn?: { start(): Promise<Result<{ code: string }>>; /** With the ID of a connection, that one gets the key as well. */ finish(link?: string): Promise<Result<true>>; cancel(): void }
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
  local?: Local
  media: { read(): Promise<Result<NowPlaying | null>>; send(cmd: PlayerCommand, value?: number): Promise<void> }
  /** Reads the computer's volume, or changes it first. */
  volume(cmd?: { value: number } | { muted: boolean }): Promise<Result<Volume>>
  /** Whether anything here needs to know which app is in front. It is only looked at while this is on. */
  watchFront(on: boolean, /** Also whether the ones that were in front are closed. */ ending?: boolean): void
  settings: { get(): Promise<DesktopSettings | null>; set(patch: Partial<DesktopSettings>): Promise<Result<DesktopSettings>> }
  hotkeys(list: { id: string; keys: string }[]): Promise<string[]>
  webhookToken(rotate?: boolean): Promise<string | null>
  mirror?: Platform['phone']
  phone: { info(newCode?: boolean): Promise<PhoneInfo | null>; revoke(id: string): Promise<void>; publish(state: unknown): void }
  notify(n: { title: string; body?: string; silent: boolean }): void
  win(cmd: 'minimize' | 'maximize' | 'close' | 'quit' | 'show'): void
  /** Pop-outs that stay on top, in the desktop app. What is shown goes by the names in src/popout/pops.ts. */
  pop?: { open(show: string, size: { width: number; height: number; inactive?: boolean }): Promise<void>; close(show: string): Promise<void> }
  /** Island and buddy windows: whether the pointer is over something solid. */
  solid(on: boolean): void
  buddyInput?(open: boolean): void
  on(event: 'tick', cb: () => void): () => void
  /** What a script sent to the webhook, exactly as it came. It goes through parseWebhook here too. */
  on(event: 'incoming', cb: (body: unknown) => void): () => void
  /** Something a paired device asked for. Resolves with what went wrong, or null once it is done. After `until` nobody waits for it any more. */
  on(event: 'verb', cb: (asked: { verb: Verb; until: number; /** The same number again is the same thing asked again. */ n: number; /** The device. */ by?: string; press?: number }) => Promise<string | null>): () => void
  /** Devices that lost their access just now, by id. */
  on(event: 'gone', cb: (ids: string[]) => void): () => void
  /** The name of a device that was just paired. */
  on(event: 'joined', cb: (name: string) => void): () => void
  /** How many devices are looking right now. */
  on(event: 'phones', cb: (n: number) => void): () => void
  on(event: 'permissions', cb: (settings: DesktopSettings) => void): () => void
  /** The name of the app that came to the front. */
  on(event: 'front' | 'current', cb: (app: string) => void): () => void
  /** An app that had been in front was closed. */
  on(event: 'ended', cb: (app: string) => void): () => void
  /** A screen came, went or changed. */
  on(event: 'seated', cb: (on: boolean) => void): () => void
  on(event: 'screens', cb: () => void): () => void
  on(event: 'hotkey', cb: (pressed: { id: string; press?: number }) => void): () => void
  on(event: 'mode', cb: (mode: Mode) => void): () => void
}
