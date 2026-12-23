import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, CircleHelpIcon, MoonIcon, SearchIcon, SunIcon } from "lucide-react"

import { BellLink } from "@/app/BellLink"
import { MemberMenu } from "@/app/MemberMenu"
import { NewMenu } from "@/app/NewMenu"
import { SettingsLink, SideLinks } from "@/app/SideMenu"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { MenuButton } from "@/components/MenuButton"
import { useEnumText } from "@/lib/enums"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { mod } from "@/lib/shortcuts"
import { setTheme, useDark } from "@/lib/theme"

const WorkspaceItems = lazy(() => import("@/app/WorkspaceItems").then((m) => ({ default: m.WorkspaceItems })))

export function Switcher() {
  const { membership } = useSession()
  const { role } = useEnumText()
  const { name, logo_url } = membership.workspace
  return (
    <MenuButton
      align="start"
      className="w-72"
      button={
        <button type="button" className="y-sw" aria-label={name} title={name}>
          <WorkspaceMark name={name} logo={logo_url} />
          <span className="y-col y-grow">
            <b className="y-el">{name}</b>
            <small>{role[membership.role]}</small>
          </span>
          <ChevronDownIcon aria-hidden className="y-i" size={16} />
        </button>
      }
    >
      <WorkspaceItems />
    </MenuButton>
  )
}

export function ThemeToggle() {
  const { t } = useLingui()
  const dark = useDark()
  const label = dark ? t`Light appearance` : t`Dark appearance`
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="y-bt y-gh y-ic y-hide-ph y-lbl"
    >
      {dark ? <SunIcon aria-hidden className="y-i" size={16} /> : <MoonIcon aria-hidden className="y-i" size={16} />}
    </button>
  )
}

export function Sidebar({ onSearch, onKeys }: { onSearch: () => void; onKeys: () => void }) {
  const { t } = useLingui()
  return (
    <aside className="y-sb" aria-label={t`Main menu`}>
      <div className="y-sbt">
        <Switcher />
        <div className="y-tools">
          <button type="button" className="y-srch" onClick={onSearch} aria-label={`${t`Search`} (${mod} K)`}>
            <SearchIcon aria-hidden className="y-i" size={16} />
            <span className="y-lbl">
              <Trans>Search</Trans>
            </span>
            <kbd>{mod} K</kbd>
          </button>
          <NewMenu tool />
          <BellLink />
        </div>
      </div>
      <nav className="y-nav" aria-label={t`Places`}>
        <SideLinks />
      </nav>
      <div className="y-sbb">
        <SettingsLink />
        <button type="button" className="y-nl" title={t`Help and shortcuts`} onClick={onKeys}>
          <CircleHelpIcon aria-hidden className="y-i" size={16} />
          <span className="y-lbl">
            <Trans>Help and shortcuts</Trans>
          </span>
        </button>
        <div className="y-row y-gap4">
          <MemberMenu />
          <ThemeToggle />
        </div>
      </div>
    </aside>
  )
}
