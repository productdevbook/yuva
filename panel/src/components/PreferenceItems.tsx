import { Trans, useLingui } from "@lingui/react/macro"
import { LanguagesIcon, SunMoonIcon } from "lucide-react"

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { locales, type Locale } from "@/i18n"
import { setTheme, useTheme, type Theme } from "@/lib/theme"
import { useChangeLocale } from "@/lib/useChangeLocale"

export function PreferenceItems() {
  const { t, i18n } = useLingui()
  const theme = useTheme()
  const changeLocale = useChangeLocale()
  const themes: Record<Theme, string> = { system: t`System`, light: t`Light`, dark: t`Dark` }
  return (
    <>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <SunMoonIcon />
          <Trans>Theme</Trans>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent>
          <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
            {Object.entries(themes).map(([value, label]) => (
              <DropdownMenuRadioItem closeOnClick key={value} value={value}>
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <LanguagesIcon />
          <Trans>Language</Trans>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="max-h-80 w-48 overflow-y-auto">
          <DropdownMenuRadioGroup value={i18n.locale} onValueChange={(v) => changeLocale(v as Locale)}>
            {Object.entries(locales)
              .toSorted(([a], [b]) => Number(b === i18n.locale) - Number(a === i18n.locale))
              .map(([value, label]) => (
                <DropdownMenuRadioItem closeOnClick key={value} value={value}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  )
}
