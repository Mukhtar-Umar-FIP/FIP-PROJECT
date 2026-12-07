import { Link } from "react-router-dom"
import { ArrowLeft, Compass } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/shared/empty-state"

export function NotFoundPage() {
  return (
    <EmptyState
      icon={Compass}
      title="Page not found"
      description="The page you're looking for doesn't exist or has moved."
      actions={
        <Button asChild variant="outline">
          <Link to="/">
            <ArrowLeft data-icon="inline-start" /> Back to dashboard
          </Link>
        </Button>
      }
    />
  )
}
