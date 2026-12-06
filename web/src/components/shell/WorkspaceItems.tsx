import { Trans, useLingui } from "@lingui/react/macro"
import {
  BellIcon,
  CompassIcon,
  DownloadIcon,
  LanguagesIcon,
  LogOutIcon,
  PlusIcon,
  SettingsIcon,
  SunMoonIcon,
  UserIcon,
  UsersIcon,
  ArrowDownToLineIcon,
} from "lucide-react"
import { useNavigate } from "react-router"

import { YuvaMark } from "@/components/common"
import { useChangeLocale } from "@/components/common/LanguageMenu"
import { MenuPopup } from "@/components/common/MenuPopup"
import { mod } from "@/components/common/shortcuts"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { useSetupProgress } from "@/features/setup/progress"
import { locales, type Locale } from "@/i18n"
import { useVersion, type Availability } from "@/lib/api"
import { useSetAvailability } from "@/lib/availability"
import { useInstallPrompt } from "@/lib/pwa"
import { useSession, useSignOut } from "@/lib/session"
import { setTheme, useTheme, type Theme } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { useMembers } from "@/lib/workspace"

import { RELEASES_URL, statusClass, WorkspaceMark } from "@/components/shell/workspaceMark"

export function WorkspaceItems({ onNavigate }: { onNavigate?: () => void }) {
  const { t, i18n } = useLingui()
  const { me, membership, switchWorkspace, canManage } = useSession()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const install = useInstallPrompt()
  const changeLocale = useChangeLocale()
  const theme = useTheme()
  const { version, signup } = useVersion().data ?? {}
  const setup = useSetupProgress()
  const availability = me.person.availability
  const setAvailability = useSetAvailability()
  const members = useMembers().data ?? []
  const fmt = new Intl.NumberFormat(i18n.locale)
  const online = fmt.format(members.filter((m) => m.online).length)
  const total = fmt.format(members.length)
  const person = me.person.name || me.person.email
  const go = (to: string) => {
    onNavigate?.()
    navigate(to)
  }
  return (
    <MenuPopup
      align="start"
      className="max-h-vh-90 w-64"
      finalFocus={(type) => type === "keyboard"}
      data-testid="workspace-menu"
    >
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Workspace</Trans>
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={membership.workspace.id}
          onValueChange={(id) => {
            if (id !== membership.workspace.id) switchWorkspace(String(id))
          }}
        >
          {me.memberships.map((m) => (
            <DropdownMenuRadioItem key={m.workspace.id} value={m.workspace.id} data-testid="workspace-option">
              <WorkspaceMark name={m.workspace.name} className="size-4" />
              <span className="truncate">{m.workspace.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {signup === "open" && (
          <DropdownMenuItem onClick={() => go("/workspaces/new")} data-testid="workspace-create">
            <PlusIcon />
            <Trans>Create workspace</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel className="truncate" title={me.person.email}>
          {person}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={availability}
          onValueChange={(v) => {
            if (v !== availability) setAvailability.mutate(v as Availability)
          }}
        >
          <DropdownMenuRadioItem value="auto" closeOnClick={false} data-testid="availability-auto">
            <span className={cn("size-2 shrink-0 rounded-full", statusClass("auto", true))} />
            <Trans>Available</Trans>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="away" closeOnClick={false} data-testid="availability-away">
            <span className={cn("size-2 shrink-0 rounded-full", statusClass("away", true))} />
            <Trans>Away</Trans>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {setAvailability.error && (
          <p role="alert" className="px-2.5 py-1 text-caption text-destructive">
            <Trans>The status was not changed. Try again.</Trans>
          </p>
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => go("/settings")} data-testid="workspace-settings">
          <SettingsIcon />
          <Trans>Settings</Trans>
          <DropdownMenuShortcut>{`${mod} ,`}</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("/team")} data-testid="menu-team">
          <UsersIcon />
          <span className="flex-1">
            <Trans>Team</Trans>
          </span>
          {members.length > 1 && (
            <span className="text-caption text-muted-foreground" data-testid="menu-team-online">
              <Trans>
                {online} of {total} online
              </Trans>
            </span>
          )}
        </DropdownMenuItem>
        {canManage && (
          <DropdownMenuItem onClick={() => go("/settings/migrations")} data-testid="menu-imports">
            <ArrowDownToLineIcon />
            <Trans>Imports</Trans>
          </DropdownMenuItem>
        )}
        {canManage && (
          <DropdownMenuItem onClick={() => go("/setup")} data-testid="menu-setup">
            <CompassIcon />
            <span className="flex-1">
              <Trans>Setup</Trans>
            </span>
            {setup && (
              <span className="text-caption text-muted-foreground tabular-nums" data-testid="menu-setup-progress">
                {fmt.format(setup.done)}/{fmt.format(setup.total)}
              </span>
            )}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => go("/settings/profile")} data-testid="menu-profile">
          <UserIcon />
          <Trans>My profile</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("/settings/notifications")} data-testid="menu-notifications">
          <BellIcon />
          <Trans>Notifications</Trans>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid="menu-theme">
            <SunMoonIcon />
            <Trans>Theme</Trans>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="min-w-36">
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
              {(
                [
                  ["system", t`System`],
                  ["light", t`Light`],
                  ["dark", t`Dark`],
                ] as const
              ).map(([value, label]) => (
                <DropdownMenuRadioItem key={value} value={value} data-testid={`theme-${value}`}>
                  {label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <LanguagesIcon />
            <span className="flex-1">
              <Trans>Language</Trans>
            </span>
            <span className="text-caption text-muted-foreground">{locales[i18n.locale as Locale]}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-80 min-w-44 overflow-y-auto">
            <DropdownMenuRadioGroup value={i18n.locale} onValueChange={(v) => changeLocale(v as Locale)}>
              {Object.entries(locales)
                .sort(([a], [b]) => Number(b === i18n.locale) - Number(a === i18n.locale))
                .map(([k, v]) => (
                  <DropdownMenuRadioItem key={k} value={k}>
                    {v}
                  </DropdownMenuRadioItem>
                ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {install && (
          <DropdownMenuItem onClick={() => void install()} data-testid="install-app">
            <DownloadIcon />
            <Trans>Install app</Trans>
          </DropdownMenuItem>
        )}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        onClick={async () => {
          await signOut()
          navigate("/sign-in", { replace: true })
        }}
        data-testid="menu-sign-out"
      >
        <LogOutIcon />
        <Trans>Sign out</Trans>
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem
        render={<a href={RELEASES_URL} target="_blank" rel="noreferrer" />}
        className="text-caption text-muted-foreground"
        data-testid="menu-version"
      >
        <YuvaMark className="size-4" />
        <span className="flex-1 truncate">{version ? <Trans>Yuva {version}</Trans> : "Yuva"}</span>
        <span>
          <Trans>What's new</Trans>
        </span>
      </DropdownMenuItem>
    </MenuPopup>
  )
}
