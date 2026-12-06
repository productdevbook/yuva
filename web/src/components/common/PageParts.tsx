import { useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon, MoonIcon, SunIcon } from "lucide-react"

import { useDark } from "@/components/common/emailParts"
import { setTheme } from "@/lib/theme"
import { cn } from "@/lib/utils"

export function ThemeToggle() {
  const { t } = useLingui()
  const dark = useDark()
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-pressed={dark}
      aria-label={t`Dark mode`}
      title={t`Dark mode`}
      className="grid size-8 place-items-center rounded-lg border bg-background text-fg2 outline-none transition-colors hover:bg-raise hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="theme-toggle"
    >
      {dark ? <SunIcon className="size-4" /> : <MoonIcon className="size-4" />}
    </button>
  )
}

export function BackArrow({ className }: { className?: string }) {
  return <ArrowLeftIcon aria-hidden className={cn("shrink-0 rtl:-scale-x-100", className)} />
}
