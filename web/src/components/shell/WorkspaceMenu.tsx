import { Trans, useLingui } from "@lingui/react/macro"
import {
  BellIcon,
  ChevronDownIcon,
  CompassIcon,
  DownloadIcon,
  LanguagesIcon,
  LogOutIcon,
  PackageIcon,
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
import { mod } from "@/components/common/ShortcutSheet"
import {
  DropdownMenu,
  DropdownMenuContent,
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
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { locales, type Locale } from "@/i18n"
import { useVersion, type Availability } from "@/lib/api"
import { useSetAvailability } from "@/lib/availability"
import { useInstallPrompt } from "@/lib/pwa"
import { useRealtimeStatus } from "@/lib/realtime"
import { useSession, useSignOut } from "@/lib/session"
import { setTheme, useTheme, type Theme } from "@/lib/theme"
import { cn } from "@/lib/utils"
import { isSupport, useInboxes, useMembers } from "@/lib/workspace"

export const RELEASES_URL = "https://useyuva.com/releases"

function statusClass(a: Availability, live: boolean) {
  if (a === "away") return "bg-warning"
  return live ? "bg-success" : "bg-faint"
}

function WorkspaceMark({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-md bg-brand-solid text-tiny font-medium text-primary-foreground uppercase",
        className
      )}
    >
      {Array.from(name.trim())[0] ?? ""}
    </span>
  )
}

function ProductMenu() {
  const { t } = useLingui()
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  const [value, set] = useInboxFilter()
  if (inboxes.length < 2) return null
  const picked = inboxes.find((i) => i.id === value)
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger data-testid="page-product-current">
        <PackageIcon />
        <span className="flex-1">
          <Trans>Product</Trans>
        </span>
        <span className="max-w-28 truncate text-caption text-muted-foreground">{picked?.name ?? t`All products`}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 min-w-52 overflow-y-auto">
        <DropdownMenuRadioGroup value={value || "all"} onValueChange={(v) => set(v === "all" ? "" : String(v))}>
          <DropdownMenuRadioItem value="all" data-testid="page-product-all">
            <Trans>All products</Trans>
          </DropdownMenuRadioItem>
          {inboxes.map((i) => (
            <DropdownMenuRadioItem key={i.id} value={i.id} data-testid={`page-product-${i.id}`}>
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-mark bg-muted-foreground"
                style={i.branding.color ? { backgroundColor: i.branding.color } : undefined}
              />
              <span className="truncate">{i.name}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

export function WorkspaceMenu({ onNavigate }: { onNavigate?: () => void }) {
  const { t, i18n } = useLingui()
  const { me, membership, switchWorkspace, canManage } = useSession()
  const navigate = useNavigate()
  const signOut = useSignOut()
  const install = useInstallPrompt()
  const changeLocale = useChangeLocale()
  const theme = useTheme()
  const { version, signup } = useVersion().data ?? {}
  const live = useRealtimeStatus() === "live"
  const availability = me.person.availability
  const setAvailability = useSetAvailability()
  const members = useMembers().data ?? []
  const fmt = new Intl.NumberFormat(i18n.locale)
  const online = fmt.format(members.filter((m) => m.online).length)
  const total = fmt.format(members.length)
  const workspace = membership.workspace.name
  const name = workspace
  const person = me.person.name || me.person.email
  const statusText = availability === "away" ? t`Away` : live ? t`Available` : t`Offline`
  const go = (to: string) => {
    onNavigate?.()
    navigate(to)
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-small font-medium text-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring data-popup-open:bg-sidebar-accent"
        aria-label={t`Workspace: ${name}`}
        title={`${person} · ${statusText}`}
        data-testid="page-workspace"
      >
        <span className="relative shrink-0">
          <WorkspaceMark name={workspace} />
          <span
            className={cn(
              "absolute -end-0.5 -bottom-0.5 size-2 rounded-full ring-2 ring-sidebar",
              statusClass(availability, live)
            )}
            data-testid="availability-dot"
            data-availability={availability}
          />
        </span>
        <span className="min-w-0 truncate" data-testid="header-workspace">
          {workspace}
        </span>
        <ChevronDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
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
              <Trans>Getting started</Trans>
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
          <ProductMenu />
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
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
