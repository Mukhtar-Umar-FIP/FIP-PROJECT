import { Skeleton } from "@/components/ui/skeleton"
import { formatNumber } from "@/lib/format"
import type { UsageStats } from "@/types"

interface DashboardStatsProps {
  stats: UsageStats
  loading?: boolean
}

export function DashboardStats({ stats, loading }: DashboardStatsProps) {
  const items = [
    { label: "Total decks", value: stats.totalDecks },
    { label: "Flashcards created", value: stats.totalCards },
    { label: "Cards reviewed", value: stats.cardsReviewed },
  ]

  return (
    <dl className="grid grid-cols-3 divide-x rounded-2xl border bg-card shadow-sm">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-1 px-4 py-4 sm:px-6 sm:py-5">
          <dt className="text-xs font-medium text-muted-foreground sm:text-[13px]">{item.label}</dt>
          <dd className="tabular text-xl font-semibold tracking-[-0.02em] sm:text-[26px] sm:leading-8">
            {loading ? <Skeleton className="mt-1 h-6 w-10 sm:h-7" /> : formatNumber(item.value)}
          </dd>
        </div>
      ))}
    </dl>
  )
}
