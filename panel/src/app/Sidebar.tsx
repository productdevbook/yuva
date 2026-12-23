import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, CircleHelpIcon, MoonIcon, SearchIcon, SunIcon } from "lucide-react"

import { BellLink } from "@/app/BellLink"
import { MemberMenu } from "@/app/MemberMenu"
import { NewMenu } from "@/app/NewMenu"
import { SettingsLink, SideLinks, slim, useNavLink, useSlim } from "@/app/SideMenu"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { MenuButton } from "@/components/MenuButton"
import { useEnumText } from "@/lib/enums"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { mod } from "@/lib/shortcuts"
import { setTheme, useDark } from "@/lib/theme"
import { cn } from "@/lib/utils"

const WorkspaceItems = lazy(() => import("@/app/WorkspaceItems").then((m) => ({ default: m.WorkspaceItems })))

export const tool =
  "relative flex h-9 min-w-9 items-center justify-center gap-2 rounded-lg border bg-card text-ink-quiet outline-none hover:border-line-strong focus-visible:ring-2 focus-visible:ring-ring aria-expanded:border-line-strong [&_svg]:size-4"

export function Switcher() {
  const { membership } = useSession()
  const { role } = useEnumText()
  const thin = useSlim()
  const { name, logo_url } = membership.workspace
  return (
    <MenuButton
      align="start"
      className="w-72"
      button={
        <button
          type="button"
          aria-label={name}
          title={name}
          className={cn(
            "flex h-11 w-full items-center gap-2 rounded-lg px-2 py-1 text-start outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-hover",
            slim(thin, "sm:max-lg:justify-center sm:max-lg:px-1")
          )}
        >
          <WorkspaceMark name={name} logo={logo_url} className="size-8 text-sm" />
          <span className={cn("flex min-w-0 flex-1 flex-col", slim(thin, "sm:max-lg:hidden"))}>
            <b className="truncate leading-[18px] font-semibold">{name}</b>
            <small className="truncate text-xs text-ink-quiet">{role[membership.role]}</small>
          </span>
          <ChevronDownIcon aria-hidden className={cn("size-4 text-ink-quiet", slim(thin, "sm:max-lg:hidden"))} />
        </button>
      }
    >
      <WorkspaceItems />
    </MenuButton>
  )
}

function ThemeToggle() {
  const { t } = useLingui()
  const dark = useDark()
  const label = dark ? t`Light appearance` : t`Dark appearance`
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-quiet outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring sm:max-lg:hidden"
    >
      {dark ? <SunIcon aria-hidden className="size-4" /> : <MoonIcon aria-hidden className="size-4" />}
    </button>
  )
}

export function Sidebar({ onSearch, onKeys }: { onSearch: () => void; onKeys: () => void }) {
  const { t } = useLingui()
  const navLink = useNavLink()
  return (
    <aside
      aria-label={t`Main menu`}
      className="sticky top-0 z-30 flex h-svh w-(--sidebar-width) shrink-0 flex-col border-e bg-ground py-2 max-xl:w-[216px] max-lg:w-16 max-sm:hidden"
    >
      <div className="px-2">
        <Switcher />
        <div className="my-2 flex gap-1 sm:max-lg:flex-col">
          <button
            type="button"
            onClick={onSearch}
            aria-label={t`Search`}
            title={`${t`Search`} (${mod} K)`}
            className={cn(tool, "flex-1 justify-start px-2 sm:max-lg:justify-center sm:max-lg:px-0")}
          >
            <SearchIcon aria-hidden />
            <span className="sm:max-lg:hidden">
              <Trans>Search</Trans>
            </span>
            <kbd className="ms-auto rounded bg-muted px-1 text-xs leading-[18px] font-medium whitespace-nowrap text-ink-quiet sm:max-lg:hidden">
              {mod} K
            </kbd>
          </button>
          <NewMenu tool={tool} />
          <BellLink className={tool} />
        </div>
      </div>
      <nav
        aria-label={t`Places`}
        className="flex flex-1 flex-col overflow-y-auto px-2 pt-1 pb-2 [scrollbar-width:thin]"
      >
        <SideLinks />
      </nav>
      <div className="flex flex-col gap-0.5 border-t px-2 pt-2">
        <SettingsLink />
        <button type="button" className={navLink} title={t`Help and shortcuts`} onClick={onKeys}>
          <CircleHelpIcon aria-hidden />
          <span className="truncate sm:max-lg:hidden">
            <Trans>Help and shortcuts</Trans>
          </span>
        </button>
        <div className="flex items-center gap-1">
          <MemberMenu row />
          <ThemeToggle />
        </div>
      </div>
    </aside>
  )
}
