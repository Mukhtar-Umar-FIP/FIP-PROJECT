import { useEffect, useState } from "react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { AuthLayout, Field, FormAlert, PasswordInput } from "@/components/auth/auth-layout"
import { safeNext } from "@/components/auth/route-guards"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAuth } from "@/hooks/use-auth"
import { ApiError, authApi } from "@/services"

const schema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
})
type Values = z.infer<typeof schema>

/**
 * Supabase's confirmation link returns to /sign-in with the new session in the
 * URL fragment (#access_token=…&refresh_token=…). Signing the user straight in
 * saves them typing their password again.
 */
function tokensFromHash(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ""))
  const accessToken = params.get("access_token")
  const refreshToken = params.get("refresh_token")
  if (!accessToken || !refreshToken) return null
  const expiresAt = Number(params.get("expires_at")) || Math.floor(Date.now() / 1000) + Number(params.get("expires_in") || 3600)
  return { accessToken, refreshToken, expiresAt }
}

export function SignInPage() {
  const { signIn } = useAuth()
  const [params] = useSearchParams()
  const { hash } = useLocation()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(() => !!tokensFromHash(hash))
  const confirmed = params.get("confirmed") === "1"
  const linkError = new URLSearchParams(hash.replace(/^#/, "")).get("error_description")

  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "", password: "" } })
  const { register, handleSubmit, formState } = form
  const { errors, isSubmitting } = formState

  useEffect(() => {
    const tokens = tokensFromHash(hash)
    if (!tokens) return
    // Remove the tokens from the address bar and history straight away.
    navigate({ search: params.toString(), hash: "" }, { replace: true })
    authApi
      .adoptTokens(tokens)
      .then(() => toast.success("Email confirmed", { description: "Welcome to FlashGen." }))
      .catch(() => {
        setConfirming(false)
        setError("That confirmation link has expired. Sign in with your email and password instead.")
      })
    // Runs once for the URL the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setError(null)
    try {
      await signIn(email, password)
      // GuestOnly redirects to ?next= (or the dashboard) once the user is set.
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "We couldn't sign you in. Please try again.")
    }
  })

  const signUpLink = `/sign-up${params.get("next") ? `?next=${encodeURIComponent(safeNext(params.get("next")))}` : ""}`

  return (
    <AuthLayout
      title="Welcome back"
      description="Sign in to study your flashcards."
      footer={
        <>
          New to FlashGen?{" "}
          <Link to={signUpLink} className="font-medium text-primary underline-offset-4 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      {confirming ? (
        <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" /> Confirming your email…
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          {error && <FormAlert>{error}</FormAlert>}
          {!error && linkError && <FormAlert>{linkError.replace(/\+/g, " ")}</FormAlert>}
          {!error && !linkError && confirmed && (
            <FormAlert tone="info">Your email is confirmed. Sign in to get started.</FormAlert>
          )}
          <Field id="email" label="Email" error={errors.email?.message}>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              autoFocus
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? "email-error" : undefined}
              {...register("email")}
            />
          </Field>
          <Field id="password" label="Password" error={errors.password?.message}>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? "password-error" : undefined}
              {...register("password")}
            />
          </Field>
          <Button type="submit" size="lg" className="mt-2 w-full" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="animate-spin" data-icon="inline-start" />}
            {isSubmitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
      )}
    </AuthLayout>
  )
}
