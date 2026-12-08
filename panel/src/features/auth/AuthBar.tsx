import { useLingui } from "@lingui/react/macro"
import { GlobeIcon, MoonIcon, SunIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { locales, type Locale } from "@/i18n"
import { setTheme, useTheme } from "@/lib/theme"
import { useChangeLocale } from "@/lib/useChangeLocale"

function isDark() {
  return document.documentElement.classList.contains("dark")
}

export function AuthBar({ context }: { context?: React.ReactNode }) {
  const { t, i18n } = useLingui()
  useTheme()
  const changeLocale = useChangeLocale()
  const dark = isDark()
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-4">
      <img src="/favicon.svg" alt="" className="size-6" />
      <span className="font-semibold">Yuva</span>
      {context && <span className="ms-1 min-w-0 truncate text-sm text-muted-foreground">{context}</span>}
      <div className="ms-auto flex shrink-0 items-center gap-1">
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-label={t`Language`} />}>
            <GlobeIcon data-icon="inline-start" />
            <span className="max-sm:sr-only">{locales[i18n.locale as Locale] ?? i18n.locale}</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-48 overflow-y-auto">
            <DropdownMenuRadioGroup value={i18n.locale} onValueChange={(v) => changeLocale(v as Locale)}>
              {Object.entries(locales).map(([value, label]) => (
                <DropdownMenuRadioItem closeOnClick key={value} value={value}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={dark ? t`Use the light theme` : t`Use the dark theme`}
          onClick={() => setTheme(dark ? "light" : "dark")}
        >
          {dark ? <MoonIcon /> : <SunIcon />}
        </Button>
      </div>
    </header>
  )
}
