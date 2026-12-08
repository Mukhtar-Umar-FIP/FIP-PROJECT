import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { MotionConfig } from "motion/react"
import { api, DEFAULT_SETTINGS } from "@/services"
import type { Settings } from "@/types"
import { SettingsContext, type SettingsContextValue } from "@/hooks/use-settings"

function useSystemDark() {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const onChange = () => setDark(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])
  return dark
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [ready, setReady] = useState(false)
  const systemDark = useSystemDark()

  useEffect(() => {
    let alive = true
    void api.settings.get().then((s) => {
      if (!alive) return
      setSettings(s)
      setReady(true)
    })
    return () => {
      alive = false
    }
  }, [])

  const { theme, reduceMotion } = settings.appearance
  const resolvedTheme = theme === "system" ? (systemDark ? "dark" : "light") : theme

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle("dark", resolvedTheme === "dark")
    root.classList.toggle("reduce-motion", reduceMotion)
  }, [resolvedTheme, reduceMotion])

  const updateSettings = useCallback(async (next: Settings) => {
    const saved = await api.settings.update(next)
    setSettings(saved)
  }, [])

  const patchSettings = useCallback((fn: (prev: Settings) => Settings) => {
    setSettings((prev) => {
      const next = fn(prev)
      void api.settings.update(next)
      return next
    })
  }, [])

  const resetAll = useCallback(async () => {
    await api.reset()
    setSettings(DEFAULT_SETTINGS)
  }, [])

  const value = useMemo<SettingsContextValue>(
    () => ({ settings, ready, resolvedTheme, updateSettings, patchSettings, resetAll }),
    [settings, ready, resolvedTheme, updateSettings, patchSettings, resetAll],
  )

  return (
    <SettingsContext.Provider value={value}>
      <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>{children}</MotionConfig>
    </SettingsContext.Provider>
  )
}
