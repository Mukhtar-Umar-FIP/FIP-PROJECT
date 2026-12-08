import { createContext, useContext } from "react"
import type { Settings } from "@/types"

export interface SettingsContextValue {
  settings: Settings
  ready: boolean
  /** Resolved theme after applying the "system" preference. */
  resolvedTheme: "light" | "dark"
  updateSettings(next: Settings): Promise<void>
  /** Applies a change instantly (e.g. theme toggle) and persists in the background. */
  patchSettings(fn: (prev: Settings) => Settings): void
  resetAll(): Promise<void>
}

export const SettingsContext = createContext<SettingsContextValue | null>(null)

export function useSettings() {
  const ctx = useContext(SettingsContext)
  if (!ctx) throw new Error("useSettings must be used within <SettingsProvider>")
  return ctx
}
