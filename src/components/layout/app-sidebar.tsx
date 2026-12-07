import { Link } from "react-router-dom"
import { Logo } from "@/components/brand/logo"
import { NavList } from "./nav-list"
import { UserMenu } from "./user-menu"

export function AppSidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r bg-sidebar lg:flex">
      <div className="flex h-16 items-center px-5">
        <Link to="/" className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/25" aria-label="FlashGen home">
          <Logo />
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-3 pt-2">
        <NavList />
      </div>
      <div className="border-t p-3">
        <UserMenu />
      </div>
    </aside>
  )
}
