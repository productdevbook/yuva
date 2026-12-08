import { useLingui } from "@lingui/react/macro"

import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu"
import { locales, type Locale } from "@/i18n"
import { useChangeLocale } from "@/lib/useChangeLocale"

export function LanguageItems() {
  const { i18n } = useLingui()
  const changeLocale = useChangeLocale()
  return (
    <DropdownMenuRadioGroup value={i18n.locale} onValueChange={(v) => changeLocale(v as Locale)}>
      {Object.entries(locales).map(([value, label]) => (
        <DropdownMenuRadioItem closeOnClick key={value} value={value}>
          {label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
}
