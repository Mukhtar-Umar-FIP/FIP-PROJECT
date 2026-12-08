import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { BookOpen, GraduationCap, MoreHorizontal, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { useDecks } from "@/hooks/use-decks"
import { cn } from "@/lib/utils"
import type { Deck } from "@/types"

export function DeckActionsMenu({ deck, className }: { deck: Deck; className?: string }) {
  const navigate = useNavigate()
  const { deleteDeck } = useDecks()
  const [confirmOpen, setConfirmOpen] = useState(false)

  return (
    // Stop clicks (including from portalled menus/dialogs) reaching clickable parents.
    <div className="contents" onClick={(e) => e.stopPropagation()}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${deck.title}`}
            className={cn("text-muted-foreground hover:text-foreground", className)}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => navigate(`/decks/${deck.id}`)}>
            <BookOpen /> Open deck
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => navigate(`/study/${deck.id}`)}>
            <GraduationCap /> Study deck
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setConfirmOpen(true)}>
            <Trash2 /> Delete deck
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete “${deck.title}”?`}
        description={`This permanently removes the deck, its ${deck.cards.length} flashcards and your study progress.`}
        confirmLabel="Delete deck"
        destructive
        onConfirm={async () => {
          try {
            await deleteDeck(deck.id)
            toast.success("Deck deleted", { description: deck.title })
          } catch {
            toast.error("Couldn't delete the deck. Please try again.")
          }
        }}
      />
    </div>
  )
}
