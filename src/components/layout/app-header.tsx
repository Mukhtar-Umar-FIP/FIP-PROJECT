import { useEffect, useState } from "react"
import { Link, useLocation } from "react-router-dom"
import { Menu } from "lucide-react"
import { Logo } from "@/components/brand/logo"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { NavList } from "./nav-list"
import { UserMenu } from "./user-menu"

/** Top bar for tablet and mobile, with a slide-out navigation sheet. */
export function AppHeader() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])

  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur-md supports-[backdrop-filter]:bg-background/75 sm:px-5 lg:hidden">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Open navigation" className="-ml-1">
            <Menu className="size-5" strokeWidth={1.75} />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-[84%] max-w-72 gap-0 bg-sidebar p-0" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Move between sections of FlashGen</SheetDescription>
          <div className="flex h-14 items-center px-5">
            <Logo />
          </div>
          <div className="flex-1 overflow-y-auto px-3 pt-2">
            <NavList onNavigate={() => setOpen(false)} layoutId="nav-active-mobile" />
          </div>
          <div className="border-t p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <UserMenu onNavigate={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      <Link to="/" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/25" aria-label="FlashGen home">
        <Logo markClassName="size-6" />
      </Link>

    </header>
  )
}
