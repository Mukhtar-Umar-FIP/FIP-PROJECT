import { useEffect } from "react"
import { Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { useAuth } from "@/hooks/use-auth"
import { DecksProvider } from "@/providers/decks-provider"
import { session } from "@/services"

/** Only allow relative in-app paths as a post-sign-in destination. */
export function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : "/"
}

/** Wraps every page that needs an account. Signed-out visitors go to sign-in. */
export function RequireAuth() {
  const { user } = useAuth()
  const { pathname, search } = useLocation()
  const expired = !user && session.endReason() === "expired"

  useEffect(() => {
    if (expired) toast("Your session has expired", { id: "session-expired", description: "Sign in again to continue." })
  }, [expired])

  if (!user) {
    // After an expiry, come back to the same page; after signing out, start fresh.
    const next = expired && pathname !== "/" ? `?next=${encodeURIComponent(pathname + search)}` : ""
    return <Navigate to={`/sign-in${next}`} replace />
  }

  // Keyed by user so nothing from a previous account survives a switch.
  return (
    <DecksProvider key={user.id}>
      <Outlet />
    </DecksProvider>
  )
}

/** Sign-in and sign-up pages: once signed in, continue to the app. */
export function GuestOnly() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  if (user) return <Navigate to={safeNext(params.get("next"))} replace />
  return <Outlet />
}
