import { useLingui } from "@lingui/react/macro"
import {
  ChartLineIcon,
  ContactIcon,
  GlobeIcon,
  InboxIcon,
  MegaphoneIcon,
  SettingsIcon,
  type LucideIcon,
} from "lucide-react"
import { useLocation } from "react-router"

import { useAnalyticsVisible } from "@/features/analytics/properties"
import { useSettingsPages } from "@/features/settings/pages"
import { useSession } from "@/lib/session"

type PlacePage = { key: string; label: string; to: string; also?: string[] }

export type Place = { key: string; label: string; icon: LucideIcon; to: string; pages: PlacePage[] }

export const within = (pathname: string, root: string) => pathname === root || pathname.startsWith(`${root}/`)

function pageOf(place: Place, pathname: string) {
  return place.pages
    .filter((p) => [p.to, ...(p.also ?? [])].some((root) => within(pathname, root)))
    .sort((a, b) => b.to.length - a.to.length)[0]
}

export function usePlaces() {
  const { t } = useLingui()
  const { pathname } = useLocation()
  const { canManage } = useSession()
  const analytics = useAnalyticsVisible()
  const settings = useSettingsPages()
  const place = (key: string, label: string, icon: LucideIcon, pages: PlacePage[]): Place => ({
    key,
    label,
    icon,
    to: pages[0].to,
    pages,
  })
  const places = [
    place("inbox", t`Inbox`, InboxIcon, [{ key: "inbox", label: t`Inbox`, to: "/inbox", also: ["/mail"] }]),
    place("people", t`People`, ContactIcon, [{ key: "people", label: t`People`, to: "/contacts" }]),
    place("campaigns", t`Campaigns`, MegaphoneIcon, [
      { key: "broadcasts", label: t`Broadcasts`, to: "/broadcasts" },
      {
        key: "triggered",
        label: t({ message: "Triggered", context: "broadcasts place" }),
        to: "/broadcasts/triggered",
      },
      { key: "lists", label: t`Lists`, to: "/broadcasts/lists" },
      ...(canManage ? [{ key: "designs", label: t`Designs`, to: "/broadcasts/designs" }] : []),
    ]),
    place("public", t`Public pages`, GlobeIcon, [
      { key: "knowledge", label: t`Help center`, to: "/knowledge" },
      { key: "updates", label: t`Updates`, to: "/updates" },
      { key: "board", label: t`Roadmap`, to: "/board" },
      { key: "status", label: t`Status`, to: "/status", also: ["/incidents", "/monitors", "/status-pages"] },
      { key: "docs", label: t`Docs`, to: "/docs" },
    ]),
    place("insights", t`Insights`, ChartLineIcon, [
      { key: "insights", label: t`Overview`, to: "/insights" },
      ...(analytics ? [{ key: "analytics", label: t`Visitors`, to: "/analytics" }] : []),
      { key: "reports", label: t`Support`, to: "/reports" },
    ]),
  ]
  const current = [...places, place("settings", t`Settings`, SettingsIcon, settings)].find((p) => pageOf(p, pathname))
  return { places, current, page: current && pageOf(current, pathname) }
}
