import { useEffect, useState, type ReactNode } from "react"
import { useLocation } from "react-router-dom"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import { Download, Loader2, LogOut, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { CARD_TYPE_OPTIONS, COUNT_OPTIONS, DIFFICULTY_OPTIONS, FOCUS_OPTIONS } from "@/components/create/options"
import { ConfirmDialog } from "@/components/shared/confirm-dialog"
import { PageHeader } from "@/components/shared/page-header"
import { SegmentedControl } from "@/components/shared/segmented-control"
import { useAuth, useUser } from "@/hooks/use-auth"
import { useDecks } from "@/hooks/use-decks"
import { useSettings } from "@/hooks/use-settings"
import { initials } from "@/lib/format"
import type { CardCount, CardType, Settings, ThemePreference } from "@/types"

const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(60, "Keep your name under 60 characters."),
  institution: z.string().trim().max(80, "Keep this under 80 characters."),
})
type ProfileValues = z.infer<typeof profileSchema>

function SettingsSection({ id, title, description, children }: { id?: string; title: string; description: string; children: ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-24 gap-4 border-t py-8 first:border-t-0 first:pt-0 md:grid-cols-[240px_1fr] md:gap-10">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0 rounded-2xl border bg-card shadow-sm">{children}</div>
    </section>
  )
}

function Row({ label, hint, htmlFor, children, stacked }: { label: string; hint?: string; htmlFor?: string; children: ReactNode; stacked?: boolean }) {
  return (
    <div className={stacked ? "flex flex-col gap-3 px-5 py-4" : "flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"}>
      <div className="min-w-0">
        <Label htmlFor={htmlFor} className="text-sm font-medium">
          {label}
        </Label>
        {hint && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function ProfileForm() {
  const user = useUser()
  const { updateProfile } = useAuth()
  const saved = { name: user.name, institution: user.institution }
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema), defaultValues: saved })
  const { register, handleSubmit, formState, reset, watch } = form
  const { errors, isDirty, isSubmitting } = formState
  const name = watch("name")

  // Pick up changes made elsewhere (another tab or device).
  useEffect(() => reset({ name: user.name, institution: user.institution }), [user.name, user.institution, reset])

  const onSubmit = handleSubmit(async (values) => {
    try {
      const next = await updateProfile(values)
      reset({ name: next.name, institution: next.institution })
      toast.success("Profile updated")
    } catch (e) {
      toast.error("Couldn't save your profile", { description: e instanceof Error ? e.message : undefined })
    }
  })

  return (
    <form onSubmit={onSubmit} noValidate>
      <div className="flex items-center gap-4 border-b px-5 py-4">
        <Avatar className="size-12">
          <AvatarFallback className="bg-primary-soft text-base font-semibold text-primary">{initials(name || user.email)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{name || "Your name"}</p>
          <p className="truncate text-[13px] text-muted-foreground">{user.email}</p>
        </div>
      </div>
      <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="profile-name" className="mb-2">
            Full name
          </Label>
          <Input id="profile-name" autoComplete="name" aria-invalid={!!errors.name} {...register("name")} />
          {errors.name && <p className="mt-1.5 text-[13px] text-destructive">{errors.name.message}</p>}
        </div>
        <div>
          <Label htmlFor="profile-email" className="mb-2">
            Email
          </Label>
          <Input id="profile-email" type="email" value={user.email} readOnly disabled aria-describedby="profile-email-hint" />
          <p id="profile-email-hint" className="mt-1.5 text-[13px] text-muted-foreground">
            Used to sign in. It can't be changed here.
          </p>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="profile-institution" className="mb-2">
            School or university
          </Label>
          <Input
            id="profile-institution"
            autoComplete="organization"
            aria-invalid={!!errors.institution}
            {...register("institution")}
          />
          {errors.institution && <p className="mt-1.5 text-[13px] text-destructive">{errors.institution.message}</p>}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t px-5 py-3">
        <Button
          type="button"
          variant="ghost"
          disabled={!isDirty || isSubmitting}
          onClick={() => reset({ name: user.name, institution: user.institution })}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={!isDirty || isSubmitting}>
          {isSubmitting && <Loader2 className="animate-spin" data-icon="inline-start" />}
          Save profile
        </Button>
      </div>
    </form>
  )
}

export function SettingsPage() {
  const { settings, patchSettings, resetAll } = useSettings()
  const { signOut } = useAuth()
  const { decks } = useDecks()
  const { hash } = useLocation()
  const [resetOpen, setResetOpen] = useState(false)

  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" })
  }, [hash])

  /** Preferences apply instantly; a quiet toast confirms the save. */
  const set = (fn: (s: Settings) => Settings) => {
    patchSettings(fn)
    toast.success("Preference saved", { id: "pref-saved", duration: 1500 })
  }

  const exportDecks = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), decks }, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `flashgen-decks-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    toast.success(`Exported ${decks.length} ${decks.length === 1 ? "deck" : "decks"}`)
  }

  return (
    <>
      <PageHeader title="Settings" description="Manage your profile and how FlashGen generates and presents your flashcards." />

      <div className="flex flex-col">
        <SettingsSection id="profile" title="Profile" description="Your FlashGen account. Your name appears on the dashboard.">
          <ProfileForm />
        </SettingsSection>

        <SettingsSection id="appearance" title="Appearance" description="Choose how FlashGen looks on this device.">
          <div className="divide-y">
            <Row label="Theme" hint="System follows your device setting.">
              <SegmentedControl<ThemePreference>
                aria-label="Theme"
                value={settings.appearance.theme}
                onChange={(theme) => set((s) => ({ ...s, appearance: { ...s.appearance, theme } }))}
                options={[
                  { value: "light", label: "Light" },
                  { value: "dark", label: "Dark" },
                  { value: "system", label: "System" },
                ]}
                className="sm:w-60"
              />
            </Row>
            <Row label="Reduce motion" hint="Minimise animations, including the card flip." htmlFor="reduce-motion">
              <Switch
                id="reduce-motion"
                checked={settings.appearance.reduceMotion}
                onCheckedChange={(reduceMotion) => set((s) => ({ ...s, appearance: { ...s.appearance, reduceMotion } }))}
              />
            </Row>
          </div>
        </SettingsSection>

        <SettingsSection id="defaults" title="Flashcard defaults" description="Pre-selected options when you create a new deck.">
          <div className="divide-y">
            <Row label="Default difficulty">
              <SegmentedControl
                aria-label="Default difficulty"
                value={settings.defaults.difficulty}
                onChange={(difficulty) => set((s) => ({ ...s, defaults: { ...s.defaults, difficulty } }))}
                options={DIFFICULTY_OPTIONS}
                className="sm:w-60"
              />
            </Row>
            <Row label="Default number of cards">
              <SegmentedControl
                aria-label="Default number of cards"
                value={String(settings.defaults.count) as `${CardCount}`}
                onChange={(v) => set((s) => ({ ...s, defaults: { ...s.defaults, count: Number(v) as CardCount } }))}
                options={COUNT_OPTIONS}
                className="sm:w-60"
              />
            </Row>
            <Row label="Default flashcard type" htmlFor="default-type">
              <Select
                value={settings.defaults.cardType}
                onValueChange={(v) => set((s) => ({ ...s, defaults: { ...s.defaults, cardType: v as CardType } }))}
              >
                <SelectTrigger id="default-type" className="w-full sm:w-60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="end">
                  {CARD_TYPE_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Row>
          </div>
        </SettingsSection>

        <SettingsSection id="ai" title="AI generation" description="Fine-tune what the generator prioritises in your material.">
          <div className="divide-y">
            <Row label="Focus" hint="Concepts favours definitions; Details favours specific facts.">
              <SegmentedControl
                aria-label="Generation focus"
                value={settings.ai.focus}
                onChange={(focus) => set((s) => ({ ...s, ai: { ...s.ai, focus } }))}
                options={FOCUS_OPTIONS}
                className="sm:w-60"
              />
            </Row>
            <Row label="Tag cards with topics" hint="Label each card with the concept it covers." htmlFor="include-topics">
              <Switch
                id="include-topics"
                checked={settings.ai.includeTopics}
                onCheckedChange={(includeTopics) => set((s) => ({ ...s, ai: { ...s.ai, includeTopics } }))}
              />
            </Row>
            <Row label="Shuffle cards when studying" hint="Present cards in a random order each session." htmlFor="shuffle">
              <Switch
                id="shuffle"
                checked={settings.ai.shuffleStudy}
                onCheckedChange={(shuffleStudy) => set((s) => ({ ...s, ai: { ...s.ai, shuffleStudy } }))}
              />
            </Row>
          </div>
        </SettingsSection>

        <SettingsSection id="data" title="Your data" description="Your decks and progress are saved to your account.">
          <div className="divide-y">
            <Row label="Export decks" hint="Download all decks and progress as a JSON file.">
              <Button variant="outline" onClick={exportDecks} disabled={!decks.length}>
                <Download data-icon="inline-start" /> Export
              </Button>
            </Row>
            <Row label="Reset preferences" hint="Restore appearance, defaults and AI options in this browser. Decks aren't affected.">
              <Button variant="outline" onClick={() => setResetOpen(true)}>
                <RotateCcw data-icon="inline-start" /> Reset
              </Button>
            </Row>
            <Row label="Sign out" hint="Sign out of FlashGen on this device.">
              <Button variant="destructive-ghost" onClick={() => void signOut().then(() => toast.success("Signed out"))}>
                <LogOut data-icon="inline-start" /> Sign out
              </Button>
            </Row>
          </div>
        </SettingsSection>
      </div>

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        title="Reset preferences?"
        description="Appearance, flashcard defaults and AI options go back to their defaults in this browser. Your decks and progress stay as they are."
        confirmLabel="Reset preferences"
        onConfirm={async () => {
          await resetAll()
          toast.success("Preferences reset")
        }}
      />
    </>
  )
}
