import { storage, storageKey } from "@/lib/storage"
import type { User } from "@/types"
import { API_URL } from "./config"

/**
 * The signed-in session: tokens from POST /api/auth/login, kept in
 * localStorage so a reload stays signed in. Access tokens last about an hour
 * and are refreshed shortly before they expire (or after a 401).
 *
 * Only the FlashGen API's own tokens are stored here. The browser never
 * holds a Supabase or OpenRouter key.
 */
export interface Session {
  accessToken: string
  refreshToken: string
  /** Unix time, in seconds, when the access token expires. */
  expiresAt: number
  user: User
}

/** Why the last session ended: decides whether sign-in sends you back where you were. */
export type EndReason = "signed_out" | "expired"

/** The session as the API returns it. */
export interface ApiSession {
  access_token: string
  refresh_token: string
  expires_at: number
  user: User
}

const KEY = "session"
const REFRESH_MARGIN_MS = 60_000

let current: Session | null = storage.read<Session | null>(KEY, null)
let endReason: EndReason | null = null
const listeners = new Set<() => void>()

function notify() {
  listeners.forEach((fn) => fn())
}

export function fromApiSession(data: ApiSession): Session {
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_at,
    user: data.user,
  }
}

export const session = {
  get(): Session | null {
    return current
  },
  set(next: Session | null, reason: EndReason = "signed_out") {
    if (!next && current) endReason = reason
    if (next) endReason = null
    current = next
    if (next) storage.write(KEY, next)
    else storage.remove(KEY)
    notify()
  },
  setUser(user: User) {
    if (current) session.set({ ...current, user })
  },
  /** Why the previous session ended, if it did. */
  endReason(): EndReason | null {
    return endReason
  },
  subscribe(fn: () => void) {
    listeners.add(fn)
    return () => {
      listeners.delete(fn)
    }
  },
}

// Signing in or out in another tab applies here too.
window.addEventListener("storage", (event) => {
  if (event.key !== storageKey(KEY)) return
  const next = storage.read<Session | null>(KEY, null)
  if (!next && current) endReason = "signed_out"
  current = next
  notify()
})

let refreshing: Promise<Session | null> | null = null

/**
 * Exchange the refresh token for a new session. Concurrent callers share one
 * request. Resolves to null (and signs out) when the session can't be renewed.
 */
export function refreshSession(): Promise<Session | null> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null
    })
  }
  return refreshing
}

async function doRefresh(): Promise<Session | null> {
  const stale = current
  if (!stale) return null
  let response: Response
  try {
    response = await fetch(`${API_URL}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: stale.refreshToken }),
    })
  } catch {
    return stale // offline or server down: keep the session; the request will report the problem
  }
  if (response.ok) {
    const next = fromApiSession((await response.json()) as ApiSession)
    session.set(next)
    return next
  }
  if (response.status >= 500) return stale
  // Another tab may have rotated the token already.
  if (current && current.refreshToken !== stale.refreshToken) return current
  session.set(null, "expired")
  return null
}

/** A valid access token, refreshed first if it is about to expire. */
export async function getAccessToken(): Promise<string | null> {
  const s = current
  if (!s) return null
  if (s.expiresAt * 1000 - Date.now() > REFRESH_MARGIN_MS) return s.accessToken
  return (await refreshSession())?.accessToken ?? null
}
