import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Kbd } from "./kbd"

export const STUDY_SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ["Space", "Enter"], label: "Flip card" },
  { keys: ["←"], label: "Previous card" },
  { keys: ["→"], label: "Next card" },
  { keys: ["1"], label: "Need practice" },
  { keys: ["2"], label: "Know it" },
  { keys: ["Esc"], label: "Exit study session" },
]

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Available during a study session.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-xl border">
          {STUDY_SHORTCUTS.map((s) => (
            <li key={s.label} className="flex items-center justify-between px-4 py-3 text-sm">
              <span>{s.label}</span>
              <span className="flex items-center gap-1">
                {s.keys.map((k, i) => (
                  <span key={k} className="flex items-center gap-1">
                    {i > 0 && <span className="text-xs text-muted-foreground">or</span>}
                    <Kbd>{k}</Kbd>
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
