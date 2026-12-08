import { useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react"
import { authApi, session } from "@/services"
import { AuthContext, type AuthContextValue } from "@/hooks/use-auth"

const subscribe = (fn: () => void) => session.subscribe(fn)
const getUser = () => session.get()?.user ?? null

/**
 * Exposes the signed-in user. The session is restored from storage at once,
 * so a reload doesn't flash the sign-in page; it is then checked with the
 * server, which also picks up profile changes made on another device. An
 * expired session signs out automatically (see services/http.ts).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const user = useSyncExternalStore(subscribe, getUser)
  const userId = user?.id

  useEffect(() => {
    if (userId) void authApi.me().catch(() => {})
  }, [userId])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      signIn: authApi.signIn,
      signUp: authApi.signUp,
      signOut: authApi.signOut,
      updateProfile: authApi.updateProfile,
    }),
    [user],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
