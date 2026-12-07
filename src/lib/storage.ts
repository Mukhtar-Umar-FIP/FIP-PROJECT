/** Thin, typed wrapper around localStorage with a namespaced key and safe parsing. */
const NAMESPACE = "flashgen"
const VERSION = 1

export function storageKey(name: string) {
  return `${NAMESPACE}:v${VERSION}:${name}`
}

export const storage = {
  read<T>(name: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(storageKey(name))
      return raw ? (JSON.parse(raw) as T) : fallback
    } catch {
      return fallback
    }
  },
  write<T>(name: string, value: T) {
    try {
      localStorage.setItem(storageKey(name), JSON.stringify(value))
    } catch {
      // Storage full or disabled (e.g. private mode): keep working in memory.
    }
  },
  remove(name: string) {
    try {
      localStorage.removeItem(storageKey(name))
    } catch {
      // ignore
    }
  },
}
