import type { User } from "@/types"
import { request } from "./http"
import { fromApiSession, session, type ApiSession } from "./session"
import type { AuthApi } from "./types"

interface ApiSignUp {
  session: ApiSession | null
  confirmation_required: boolean
  message: string
}

export const authApi: AuthApi = {
  async signUp({ name, email, password }) {
    const result = await request<ApiSignUp>("/api/auth/signup", {
      method: "POST",
      auth: false,
      json: { name, email, password },
    })
    if (result.session) session.set(fromApiSession(result.session))
    return { signedIn: !!result.session, message: result.message }
  },

  async signIn(email, password) {
    const data = await request<ApiSession>("/api/auth/login", { method: "POST", auth: false, json: { email, password } })
    const next = fromApiSession(data)
    session.set(next)
    return next.user
  },

  async adoptTokens({ accessToken, refreshToken, expiresAt }) {
    const user = await request<User>("/api/auth/me", { token: accessToken })
    session.set({ accessToken, refreshToken, expiresAt, user })
    return user
  },

  async signOut() {
    const current = session.get()
    session.set(null, "signed_out")
    if (!current) return
    // Revoke the session on the server too; signing out locally never waits on it.
    void request("/api/auth/logout", { method: "POST", token: current.accessToken }).catch(() => {})
  },

  async me() {
    const user = await request<User>("/api/auth/me")
    session.setUser(user)
    return user
  },

  async updateProfile(changes) {
    const user = await request<User>("/api/auth/me", { method: "PUT", json: changes })
    session.setUser(user)
    return user
  },
}
