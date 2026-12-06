import { useLingui } from "@lingui/react/macro"
import {
  ChartNoAxesColumnIcon,
  GlobeIcon,
  InboxIcon,
  LayoutDashboardIcon,
  MegaphoneIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"

import { SHORTCUTS } from "@/lib/shortcuts"

type Page = { to: string; label: string; keys?: string }

export type Place = { key: string; to: string; label: string; icon: LucideIcon; pages: Page[] }

export function usePlaces(): Place[] {
  const { t } = useLingui()
  return [
    {
      key: "overview",
      to: "/",
      label: t`Overview`,
      icon: LayoutDashboardIcon,
      pages: [{ to: "/", label: t`Overview`, keys: SHORTCUTS.overview }],
    },
    {
      key: "inbox",
      to: "/inbox",
      label: t`Inbox`,
      icon: InboxIcon,
      pages: [{ to: "/inbox", label: t`Inbox`, keys: SHORTCUTS.conversations }],
    },
    {
      key: "people",
      to: "/contacts",
      label: t`People`,
      icon: UsersIcon,
      pages: [{ to: "/contacts", label: t`People`, keys: SHORTCUTS.contacts }],
    },
    {
      key: "campaigns",
      to: "/broadcasts",
      label: t`Campaigns`,
      icon: MegaphoneIcon,
      pages: [
        { to: "/broadcasts", label: t`Broadcasts`, keys: SHORTCUTS.broadcasts },
        { to: "/broadcasts/triggered", label: t`Triggered` },
        { to: "/broadcasts/lists", label: t`Lists` },
        { to: "/broadcasts/designs", label: t`Designs` },
      ],
    },
    {
      key: "public",
      to: "/knowledge",
      label: t`Public pages`,
      icon: GlobeIcon,
      pages: [
        { to: "/knowledge", label: t`Help center`, keys: SHORTCUTS.helpCenter },
        { to: "/updates", label: t`Updates`, keys: SHORTCUTS.updates },
        { to: "/board", label: t`Roadmap`, keys: SHORTCUTS.roadmap },
        { to: "/status", label: t`Status`, keys: SHORTCUTS.status },
        { to: "/docs", label: t`Docs`, keys: SHORTCUTS.docs },
      ],
    },
    {
      key: "insights",
      to: "/insights",
      label: t`Reports`,
      icon: ChartNoAxesColumnIcon,
      pages: [
        { to: "/insights", label: t`Summary` },
        { to: "/analytics", label: t`Visitors`, keys: SHORTCUTS.analytics },
        { to: "/reports", label: t`Support`, keys: SHORTCUTS.reports },
      ],
    },
  ]
}

export function useWorkspacePages(): Page[] {
  const { t } = useLingui()
  return [
    { to: "/settings", label: t`Settings` },
    { to: "/team", label: t`Team`, keys: SHORTCUTS.team },
    { to: "/setup", label: t`Setup` },
  ]
}

function within(pathname: string, root: string) {
  return pathname === root || pathname.startsWith(`${root}/`)
}

export function placeAt(places: Place[], pathname: string) {
  return places.find((p) => p.pages.some((page) => within(pathname, page.to)))
}

export function pageAt(pages: Page[], pathname: string) {
  return pages.filter((p) => within(pathname, p.to)).toSorted((a, b) => b.to.length - a.to.length)[0]
}

export function scoped(to: string, product: string) {
  return product && to !== "/" ? `${to}${to.includes("?") ? "&" : "?"}product=${encodeURIComponent(product)}` : to
}
