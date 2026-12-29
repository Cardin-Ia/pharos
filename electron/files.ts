import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'

/** A small JSON file that is either the old version or the new one, never half of each. */
export function jsonFile<T>(path: string, fallback: T) {
  return {
    load(): T {
      try { return JSON.parse(readFileSync(path, 'utf8')) as T } catch { return fallback }
    },
    save(value: T) {
      const next = `${path}.new`
      writeFileSync(next, JSON.stringify(value), { mode: 0o600 })
      renameSync(next, path)
    },
    erase() { rmSync(path, { force: true }) },
  }
}
