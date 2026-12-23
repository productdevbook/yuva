import { Trans, useLingui } from "@lingui/react/macro"
import { BellIcon, DownloadIcon, LanguagesIcon, LogOutIcon, MoonIcon, SunIcon, UserIcon } from "lucide-react"
import { useRouter } from "@hamur/adapter-react"
import { usePwa } from "@hamur/pwa/react"

import { StatusItems } from "@/app/StatusItems"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { locales, type Locale } from "@/i18n"
import { useSignOut } from "@/lib/session"
import { setTheme, useDark } from "@/lib/theme"
import { useChangeLocale } from "@/lib/useChangeLocale"

function Language() {
  const { i18n } = useLingui()
  const changeLocale = useChangeLocale()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <LanguagesIcon />
        <Trans>Language</Trans>
        <span className="ms-auto text-xs text-muted-foreground">{locales[i18n.locale as Locale]}</span>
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
  )
}

export function MemberItems() {
  const { navigate, replace } = useRouter()
  const signOut = useSignOut()
  const { installable, install } = usePwa()
  const dark = useDark()
  const go = (to: string) => void navigate(to)
  return (
    <>
      <StatusItems />
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => go("/settings/profile")}>
          <UserIcon />
          <Trans>Your profile</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("/settings/notifications")}>
          <BellIcon />
          <Trans>Notification settings</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme(dark ? "light" : "dark")}>
          {dark ? <SunIcon /> : <MoonIcon />}
          {dark ? <Trans>Light appearance</Trans> : <Trans>Dark appearance</Trans>}
        </DropdownMenuItem>
        <Language />
        {installable && (
          <DropdownMenuItem onClick={() => void install()}>
            <DownloadIcon />
            <Trans>Install app</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => void signOut().then(() => replace("/sign-in", { block: false }))}>
        <LogOutIcon />
        <Trans>Sign out</Trans>
      </DropdownMenuItem>
    </>
  )
}
