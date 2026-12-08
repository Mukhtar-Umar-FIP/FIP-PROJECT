import { Suspense } from "react"
import { Outlet, ScrollRestoration, useLocation } from "react-router-dom"
import { PageFallback } from "./page-fallback"
import { AppHeader } from "./app-header"
import { AppSidebar } from "./app-sidebar"

export function AppShell() {
  const { pathname } = useLocation()

  return (
    <div className="flex min-h-dvh">
      <ScrollRestoration />
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader />
        <main id="main" className="flex-1">
          <div
            key={pathname}
            className="animate-in fade-in-0 slide-in-from-bottom-1.5 duration-300 ease-[var(--ease-out)] mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6 sm:pt-8 lg:px-10 lg:pt-12"
          >
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  )
}
