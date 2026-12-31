export type Priority = 'low' | 'normal' | 'high' | 'urgent'

export type NotifKind =
  | 'info' | 'deadline' | 'event' | 'mail' | 'code' | 'money' | 'focus' | 'success' | 'warning' | 'weather' | 'system'

export interface Notif {
  id: string
  title: string
  body?: string
  source: string
  kind: NotifKind
  priority: Priority
  ts: number
  read: boolean
  snoozedUntil?: number
  dismissedAt?: number
  /** Only http(s) links, only ever opened by a click. */
  url?: string
  /** The same key goes out once. */
  dedupeKey?: string
  /** Why it landed without motion or sound: do not disturb, quiet hours, a muted source, or it came due while the app was closed. */
  held?: 'dnd' | 'quiet' | 'muted' | 'away' | 'focus'
  focusId?: string
  reason?: string
  repeats?: number
  repeatedAt?: number
  /** Something the person set or asked for themselves, like a reminder or a timer. Never held back. */
  own?: boolean
  /** The summary after a quiet stretch has counted this one. */
  told?: boolean
  /** The thing in the app that this is about, so that it can be dealt with right here. Only the app itself sets this. */
  about?: About
  /** A saved button to offer, by its id. Only a rule the person made sets this. */
  button?: string
  /** Was put off and has come back. */
  woken?: boolean
  /** Sent by a rule. Rules never react to these, so two of them cannot set each other off forever. */
  rule?: boolean
}

export interface About { kind: 'task' | 'deadline' | 'reminder' | 'timer'; id: string }

export type NewNotif = Omit<Notif, 'id' | 'ts' | 'read'> & { ts?: number }

export type Mode = 'dashboard' | 'minimal' | 'island' | 'dock' | 'deck' | 'tray'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type Step =
  | { type: 'app'; target: string; args?: string }
  | { type: 'url'; url: string }
  | { type: 'file'; path: string }
  | { type: 'command'; command: string; cwd?: string; showOutput?: boolean }
  | { type: 'script'; path: string; args?: string }
  | { type: 'request'; method: HttpMethod; url: string; headers?: string; body?: string }
  | { type: 'sound'; sound: string }
  | { type: 'theme'; theme: string }
  | { type: 'mode'; mode: Mode }
  | { type: 'timer'; minutes: number; label?: string }
  | { type: 'notify'; title: string; body?: string }
  | { type: 'dnd'; value: 'on' | 'off' | 'toggle' }
  | { type: 'profile'; profile: string }
  | { type: 'wait'; ms: number }
  | { type: 'stop' }
  | { type: 'media'; cmd: 'toggle' | 'next' | 'previous' }
  | { type: 'volume'; to: number }
  | { type: 'mute'; value: 'on' | 'off' | 'toggle' }
  | { type: 'rule'; rule: string; /** What it was called, to read. */ name?: string; value: 'on' | 'off' | 'toggle' }
  | { type: 'copy'; text: string }

export type StepType = Step['type']

/** What a switch goes by. All but `last` are read from the app or the computer. `last` only knows what was pressed last. */
export type Shows =
  | { of: 'last' | 'dnd' | 'timer' | 'playing' | 'muted' }
  | { of: 'theme' | 'profile' | 'rule' | 'link'; id: string }
/** What a slider moves: the computer's volume, the sounds of Pharos, how dark the background is, or a timer. */
export type SlideOf = 'volume' | 'sounds' | 'dim' | 'timer'

export interface Action {
  id: string
  label: string
  icon: string
  color: string
  steps: Step[]
  /** Always ask before running, even when nothing looks destructive. */
  confirm?: boolean
  hotkey?: string
  /** Shown on paired phones. */
  phone?: boolean
  /** Commands, scripts and files in it also run from a paired device without a yes at the computer. */
  phoneFree?: boolean
  /** Makes it a switch, which shows how something is right now. */
  shows?: Shows
  /** What a switch does when it is on. Without this it always does the same. */
  off?: Step[]
  /** Makes it a slider. It has no steps then. */
  slide?: SlideOf
}

export interface FolderSlot {
  kind: 'folder'
  id: string
  label: string
  icon: string
  color: string
  board: string
}
export interface ActionSlot {
  kind: 'action'
  id: string
  action: Action
}
export type Slot = FolderSlot | ActionSlot

export interface Board {
  id: string
  name: string
  parent?: string
  /** The apps this page goes with. It comes up by itself when one of them comes to the front. */
  apps?: string[]
  slots: Slot[]
}

export interface Deck {
  pages: string[]
  boards: Record<string, Board>
}

export interface Task {
  id: string
  title: string
  done: boolean
  createdAt: number
  doneAt?: number
  due?: number
  /** The date was given without a time. */
  dueDay?: boolean
  /** A picture of the screen that goes with it, kept on this device. */
  picture?: string
}

export interface Deadline {
  id: string
  title: string
  at: number
  createdAt: number
  /** When it was handed in or finished. */
  doneAt?: number
  tag?: string
  color?: string
}

export interface Note {
  id: string
  text: string
  updatedAt: number
  tint: number
}

export interface Repeat {
  every: 'hour' | 'day' | 'week' | 'month' | 'year'
  /** Every so many of them. */
  n: number
  /** Only for weeks: 0 is Sunday. */
  days?: number[]
  /** For months and years: the day of the month that was meant, which short months cannot always keep. */
  day?: number
  /** Minutes after midnight that were meant. A clock change can make one ring at another hour, and the next goes back to this. */
  clock?: number
}

export interface Reminder {
  id: string
  title: string
  at: number
  priority: Priority
  firedAt?: number
  /** With this it moves on to its next time instead of being done. */
  repeat?: Repeat
  /** Goes by when a task or deadline is due, and moves along with it. */
  before?: { kind: 'task' | 'deadline'; id: string; ms: number }
}

/** What stays of a finished task or deadline after it was cleared away, so that the statistics stay true. */
export interface DoneEntry { id: string; kind: 'task' | 'deadline'; title: string; at: number; due?: number }

/** When this happens. What comes from outside the app is marked as such in core/rules. */
export type Trigger =
  | { type: 'time'; at: number; days: number[] }
  | { type: 'deadline'; hours: number; words?: string }
  | { type: 'signal'; source?: string; kind?: NotifKind; words?: string }
  | { type: 'song'; words?: string }
  | { type: 'focus'; what: 'start' | 'end' }
  | { type: 'task' }
  | { type: 'open' }
  /** An app on this computer comes to the front, or is closed. Only its name is known. */
  | { type: 'app'; what: 'front' | 'end'; app: string }
export type Effect =
  | { type: 'buddy'; id: import('../store/settings').BuddyId }
  | { type: 'widget'; id: string }
  | { type: 'hideCrew' }
  | { type: 'notify'; title: string; body?: string; priority: Priority; button?: string }
  | { type: 'profile'; profile: string }
  | { type: 'theme'; theme: string }
  | { type: 'mode'; mode: Mode }
  | { type: 'dnd'; value: 'on' | 'off' }
  | { type: 'button'; id: string }
  | { type: 'say'; text: string }
export interface Rule { id: string; name: string; on: boolean; when: Trigger; then: Effect[]; /** A paired device switched it on, so it only presses what that device may press by itself. */ away?: true }

export interface CalEvent {
  uid: string
  title: string
  start: number
  end: number
  allDay: boolean
  location?: string
  url?: string
  calendar?: string
}
