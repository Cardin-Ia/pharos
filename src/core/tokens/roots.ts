import type { Provider } from './types'

interface LogRoot {
  provider: Provider
  env: string
  /** Paths relative to the home folder, or to the override when set. */
  defaults: string[]
  override: string[]
  files: string[]
  metadata?: string[]
}

export const HOME_VARIABLE = { win32: 'USERPROFILE', darwin: 'HOME', linux: 'HOME' } as const

/** File patterns are relative to each root. Metadata identifies children and contributes no usage. */
export const LOG_ROOTS: LogRoot[] = [
  {
    provider: 'claude', env: 'CLAUDE_CONFIG_DIR',
    defaults: ['.claude/projects', '.config/claude/projects'], override: ['projects'],
    files: ['**/*.jsonl'],
  },
  {
    provider: 'codex', env: 'CODEX_HOME',
    defaults: ['.codex/sessions', '.codex/archived_sessions'], override: ['sessions', 'archived_sessions'],
    files: ['**/*.jsonl', '**/*.jsonl.zst'],
  },
  {
    provider: 'gemini', env: 'GEMINI_CLI_HOME',
    defaults: ['.gemini/tmp'], override: ['.gemini/tmp'],
    files: ['*/chats/session-*.jsonl', '*/chats/session-*.json', '*/chats/*/*.jsonl'],
  },
  {
    provider: 'grok', env: 'GROK_HOME',
    defaults: ['.grok/sessions'], override: ['sessions'],
    files: ['*/*/usage.json'], metadata: ['*/*/summary.json', '*/*/subagents/*/meta.json'],
  },
]
