import { useLingui } from "@lingui/react/macro"
import { GlobeIcon, MoonIcon, SunIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { locales, type Locale } from "@/i18n"
import { lazy } from "@/lib/lazy"
import { setTheme, useTheme } from "@/lib/theme"

const LanguageItems = lazy(() => import("@/features/auth/LanguageItems").then((m) => ({ default: m.LanguageItems })))

function isDark() {
  return document.documentElement.classList.contains("dark")
}

export function AuthBar({ context }: { context?: React.ReactNode }) {
  const { t, i18n } = useLingui()
  useTheme()
  const dark = isDark()
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 px-4">
      {context && <span className="min-w-0 truncate text-[13px] text-ink-quiet">{context}</span>}
      <div className="ms-auto flex shrink-0 items-center gap-1">
        <MenuButton
          align="end"
          className="max-h-80 w-48 overflow-y-auto"
          button={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`${t`Language`}: ${locales[i18n.locale as Locale] ?? i18n.locale}`}
            >
              <GlobeIcon />
            </Button>
          }
        >
          <LanguageItems />
        </MenuButton>
        <Button
          variant="ghost"
          size="sm"
          title={dark ? t`Use the light theme` : t`Use the dark theme`}
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? <SunIcon data-icon="inline-start" /> : <MoonIcon data-icon="inline-start" />}
          {dark ? t`Light theme` : t`Dark theme`}
        </Button>
      </div>
    </header>
  )
}
