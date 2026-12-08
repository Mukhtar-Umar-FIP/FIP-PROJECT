import { AlertTriangle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { EmptyState } from "@/components/shared/empty-state"

export function LoadError({ message, onRetry }: { message: string | null; onRetry(): void }) {
  return (
    <EmptyState
      icon={AlertTriangle}
      title="Something went wrong"
      description={message ?? "We couldn't load your data. Check your connection and try again."}
      actions={
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw data-icon="inline-start" /> Try again
        </Button>
      }
    />
  )
}
