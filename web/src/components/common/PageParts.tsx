import { useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon, MoonIcon, SunIcon } from "lucide-react"
import { createContext, useContext } from "react"
import { createPortal } from "react-dom"
import { Link, type To } from "react-router"

import { useDark } from "@/components/common/EmailHtml"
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

const TopSlotContext = createContext<HTMLElement | null>(null)

export const TopSlotProvider = TopSlotContext.Provider

export function TopPortal({ children }: { children: React.ReactNode }) {
  const slot = useContext(TopSlotContext)
  return slot ? createPortal(children, slot) : children
}

export function MoreLink({ to, children, testId }: { to: To; children: React.ReactNode; testId?: string }) {
  return (
    <Link
      to={to}
      className="rounded-sm whitespace-nowrap text-fg2 underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      data-testid={testId}
    >
      {children}
    </Link>
  )
}
