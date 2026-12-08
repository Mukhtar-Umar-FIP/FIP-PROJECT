import { lazy, Suspense } from "react"
import { createBrowserRouter, RouterProvider, ScrollRestoration } from "react-router-dom"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { GuestOnly, RequireAuth } from "@/components/auth/route-guards"
import { AppShell } from "@/components/layout/app-shell"
import { AuthProvider } from "@/providers/auth-provider"
import { SettingsProvider } from "@/providers/settings-provider"
import { DashboardPage } from "@/pages/dashboard-page"

// Secondary routes are split out so the dashboard loads fast.
const page = <T extends Record<string, React.ComponentType>>(load: () => Promise<T>, name: keyof T) =>
  lazy(() => load().then((m) => ({ default: m[name] })))
const CreatePage = page(() => import("@/pages/create-page"), "CreatePage")
const DecksPage = page(() => import("@/pages/decks-page"), "DecksPage")
const DeckDetailPage = page(() => import("@/pages/deck-detail-page"), "DeckDetailPage")
const StudyPage = page(() => import("@/pages/study-page"), "StudyPage")
const StudySessionPage = page(() => import("@/pages/study-session-page"), "StudySessionPage")
const SettingsPage = page(() => import("@/pages/settings-page"), "SettingsPage")
const NotFoundPage = page(() => import("@/pages/not-found-page"), "NotFoundPage")
const SignInPage = page(() => import("@/pages/sign-in-page"), "SignInPage")
const SignUpPage = page(() => import("@/pages/sign-up-page"), "SignUpPage")

const router = createBrowserRouter([
  // Public: sign in / create an account.
  {
    element: (
      <Suspense fallback={null}>
        <ScrollRestoration />
        <GuestOnly />
      </Suspense>
    ),
    children: [
      { path: "/sign-in", element: <SignInPage /> },
      { path: "/sign-up", element: <SignUpPage /> },
    ],
  },
  // Everything else needs an account.
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: "/", element: <DashboardPage /> },
          { path: "/create", element: <CreatePage /> },
          { path: "/decks", element: <DecksPage /> },
          { path: "/decks/:id", element: <DeckDetailPage /> },
          { path: "/study", element: <StudyPage /> },
          { path: "/settings", element: <SettingsPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
      // Study sessions are full-screen and distraction-free, outside the app shell.
      {
        path: "/study/:id",
        element: (
          <Suspense fallback={null}>
            <ScrollRestoration />
            <StudySessionPage />
          </Suspense>
        ),
      },
    ],
  },
])

export default function App() {
  return (
    <SettingsProvider>
      <AuthProvider>
        <TooltipProvider delayDuration={400} skipDelayDuration={300}>
          <RouterProvider router={router} />
          <Toaster />
        </TooltipProvider>
      </AuthProvider>
    </SettingsProvider>
  )
}
