import { Trans, useLingui } from "@lingui/react/macro"
import {
  BellIcon,
  CheckIcon,
  DownloadIcon,
  KeyboardIcon,
  LanguagesIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  SunIcon,
  UserIcon,
} from "lucide-react"
import { useNavigate } from "react-router"

import { PersonAvatar } from "@/components/PersonAvatar"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { Kbd } from "@/components/ui/kbd"
import { locales, type Locale } from "@/i18n"
import { useSetAvailability } from "@/lib/availability"
import { useEnumText } from "@/lib/enums"
import { useInstallPrompt } from "@/lib/pwa"
import { useSession, useSignOut } from "@/lib/session"
import { setTheme, useTheme, type Theme } from "@/lib/theme"
import { toast } from "@/lib/toast"
import { useChangeLocale } from "@/lib/useChangeLocale"
import { cn } from "@/lib/utils"

function Themes() {
  const { t } = useLingui()
  const theme = useTheme()
  const themes: [Theme, string, typeof SunIcon][] = [
    ["system", t`System`, MonitorIcon],
    ["light", t`Light`, SunIcon],
    ["dark", t`Dark`, MoonIcon],
  ]
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>
        <Trans>Theme</Trans>
      </DropdownMenuLabel>
      <div role="group" aria-label={t`Theme`} className="mx-1 mb-1 grid grid-cols-3 gap-0.5 rounded-md bg-muted p-0.5">
        {themes.map(([value, label, Icon]) => (
          <DropdownMenuItem
            key={value}
            closeOnClick={false}
            aria-checked={theme === value}
            role="menuitemradio"
            onClick={() => setTheme(value)}
            className={cn(
              "justify-center gap-1.5 px-1 text-xs",
              theme === value && "bg-background font-medium shadow-sm focus:bg-background"
            )}
          >
            <Icon className="size-3.5" />
            {label}
          </DropdownMenuItem>
        ))}
      </div>
    </DropdownMenuGroup>
  )
}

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

export function MemberItems({ onKeys }: { onKeys: () => void }) {
  const { t } = useLingui()
  const { me, membership } = useSession()
  const { role } = useEnumText()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const install = useInstallPrompt()
  const setAvailability = useSetAvailability()
  const { availability, name, email } = me.person
  const away = availability === "away"
  const go = (to: string) => void navigate(to)
  const pick = (v: "away" | "auto") =>
    setAvailability.mutate(v, { onError: () => toast(t`The status was not changed. Try again.`) })
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="flex items-center gap-3 py-2 text-foreground">
          <PersonAvatar name={name || email} online={!away} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium">{name || email}</span>
            <span className="truncate font-normal text-muted-foreground">
              {name && <>{email} · </>}
              {role[membership.role]}
            </span>
          </span>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Your status</Trans>
        </DropdownMenuLabel>
        <DropdownMenuItem aria-checked={!away} role="menuitemradio" onClick={() => pick("auto")}>
          <span aria-hidden className="mx-1 size-2 rounded-full bg-good" />
          <Trans>Online</Trans>
          {!away && <CheckIcon className="ms-auto text-primary" />}
        </DropdownMenuItem>
        <DropdownMenuItem aria-checked={away} role="menuitemradio" onClick={() => pick("away")} className="items-start">
          <span aria-hidden className="mx-1 mt-1.5 size-2 rounded-full border border-muted-foreground" />
          <span className="flex flex-col">
            <Trans>Away</Trans>
            <span className="text-xs text-muted-foreground">
              <Trans>No new conversations are assigned to you; you are notified only about your own</Trans>
            </span>
          </span>
          {away && <CheckIcon className="ms-auto text-primary" />}
        </DropdownMenuItem>
      </DropdownMenuGroup>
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
        <DropdownMenuItem onClick={onKeys}>
          <KeyboardIcon />
          <Trans>Keyboard shortcuts</Trans>
          <Kbd className="ms-auto">?</Kbd>
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <Themes />
      <DropdownMenuGroup>
        <Language />
        {install && (
          <DropdownMenuItem onClick={() => void install()}>
            <DownloadIcon />
            <Trans>Install app</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={() => void signOut().then(() => navigate("/sign-in", { replace: true }))}>
        <LogOutIcon />
        <Trans>Sign out</Trans>
      </DropdownMenuItem>
    </>
  )
}
