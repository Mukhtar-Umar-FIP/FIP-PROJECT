import { createContext, useContext } from "react"
import type { AuthApi } from "@/services"
import type { User } from "@/types"

export interface AuthContextValue {
  /** The signed-in user, or null when signed out. */
  user: User | null
  signIn: AuthApi["signIn"]
  signUp: AuthApi["signUp"]
  signOut(): Promise<void>
  updateProfile: AuthApi["updateProfile"]
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>")
  return ctx
}

/** For components that only render inside protected routes. */
export function useUser(): User {
  const { user } = useAuth()
  if (!user) throw new Error("useUser must be used inside a signed-in route")
  return user
}
