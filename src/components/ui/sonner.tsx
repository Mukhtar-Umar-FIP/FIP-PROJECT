import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import { useSyncExternalStore } from "react"
import { useSettings } from "@/hooks/use-settings"

const mobileQuery = "(max-width: 639px)"
function useIsMobile() {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(mobileQuery)
      mq.addEventListener("change", cb)
      return () => mq.removeEventListener("change", cb)
    },
    () => window.matchMedia(mobileQuery).matches,
  )
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { resolvedTheme } = useSettings()
  // On phones, keep toasts clear of bottom-anchored controls (e.g. study buttons).
  const isMobile = useIsMobile()

  return (
    <Sonner
      theme={resolvedTheme}
      className="toaster group"
      position={isMobile ? "top-center" : "bottom-right"}
      icons={{
        success: <CircleCheckIcon className="size-4 text-success" />,
        info: <InfoIcon className="size-4 text-primary" />,
        warning: <TriangleAlertIcon className="size-4 text-warning" />,
        error: <OctagonXIcon className="size-4 text-destructive" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "12px",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast !shadow-lg !gap-2.5 !px-4 !py-3",
          title: "!font-medium !text-[13.5px]",
          description: "!text-muted-foreground !text-[13px]",
          actionButton: "!bg-primary !text-primary-foreground !rounded-md !font-medium !h-7 !px-2.5",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
