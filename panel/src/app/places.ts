import { useLingui } from "@lingui/react/macro"
import {
  ActivityIcon,
  BookOpenIcon,
  ChartLineIcon,
  ChartNoAxesColumnIcon,
  ClockIcon,
  FileTextIcon,
  HeadsetIcon,
  LayoutTemplateIcon,
  MapIcon,
  SparklesIcon,
  ZapIcon,
  GlobeIcon,
  InboxIcon,
  LayoutGridIcon,
  LayoutDashboardIcon,
  MailIcon,
  MegaphoneIcon,
  SettingsIcon,
  ShieldCheckIcon,
  ThumbsUpIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react"

import { useAiOff } from "@/features/settings/ai/useAi"
import { SHORTCUTS } from "@/lib/shortcuts"

type Page = {
  to: string
  label: string
  keys?: string
  icon?: LucideIcon
  records?: string
  side?: boolean | "here"
}

export type Place = {
  key: string
  to: string
  label: string
  icon: LucideIcon
  pages: Page[]
  also?: string[]
  group?: boolean
  head?: string
}

export function usePlaces(): Place[] {
  const { t } = useLingui()
  const noAi = useAiOff(false)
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
      group: true,
      pages: [
        { to: "/broadcasts", label: t`Broadcasts`, keys: SHORTCUTS.broadcasts, icon: MegaphoneIcon },
        { to: "/broadcasts/triggered", label: t`Triggered`, icon: ZapIcon },
        { to: "/broadcasts/lists", label: t`Lists`, icon: UsersIcon },
        { to: "/broadcasts/designs", label: t`Designs`, icon: LayoutTemplateIcon },
        { to: "/broadcasts/deliverability", label: t`Deliverability`, icon: ShieldCheckIcon, side: "here" },
        { to: "/broadcasts/senders", label: t`Senders`, icon: MailIcon, side: "here" },
      ],
    },
    {
      key: "public",
      to: "/knowledge",
      label: t`Public pages`,
      icon: GlobeIcon,
      group: true,
      head: "/public",
      pages: [
        { to: "/public", label: t`Summary`, icon: LayoutGridIcon, side: false },
        { to: "/knowledge", label: t`Help center`, keys: SHORTCUTS.helpCenter, icon: BookOpenIcon },
        { to: "/updates", label: t`Updates`, keys: SHORTCUTS.updates, icon: SparklesIcon },
        { to: "/board", label: t`Roadmap`, keys: SHORTCUTS.roadmap, icon: MapIcon },
        {
          to: "/status",
          label: t`Status`,
          keys: SHORTCUTS.status,
          icon: ActivityIcon,
          records: "/status-pages",
        },
        { to: "/docs", label: t`Docs`, keys: SHORTCUTS.docs, icon: FileTextIcon },
      ],
    },
    {
      key: "insights",
      to: "/insights",
      label: t`Reports`,
      icon: ChartNoAxesColumnIcon,
      group: true,
      pages: [
        { to: "/insights", label: t`Summary`, icon: LayoutDashboardIcon },
        { to: "/analytics", label: t`Visitors`, keys: SHORTCUTS.analytics, icon: ChartLineIcon },
        { to: "/reports", label: t`Support`, keys: SHORTCUTS.reports, icon: HeadsetIcon },
        { to: "/reports/sla", label: t`Response times`, icon: ClockIcon, side: false },
        { to: "/reports/team", label: t`Team performance`, icon: UsersIcon, side: false },
        { to: "/reports/ratings", label: t`Satisfaction`, icon: ThumbsUpIcon, side: false },
        { to: "/reports/ai", label: t`AI agent`, icon: SparklesIcon, side: false },
      ].filter((p) => !noAi || p.to !== "/reports/ai"),
    },
    {
      key: "settings",
      to: "/settings",
      label: t`Settings`,
      icon: SettingsIcon,
      pages: [{ to: "/settings", label: t`Settings` }],
      also: ["/team", "/setup", "/migrations"],
    },
  ]
}

export function useWorkspacePages(): Page[] {
  const { t } = useLingui()
  return [
    { to: "/team", label: t`Team`, keys: SHORTCUTS.team },
    { to: "/setup", label: t`Setup` },
  ]
}

export function within(pathname: string, root: string) {
  return pathname === root || pathname.startsWith(`${root}/`)
}

function holds(page: Page, pathname: string) {
  return within(pathname, page.to) || (!!page.records && within(pathname, page.records))
}

export function placeAt(places: Place[], pathname: string) {
  return places.find(
    (p) => p.pages.some((page) => holds(page, pathname)) || p.also?.some((root) => within(pathname, root))
  )
}

export function pageAt(pages: Page[], pathname: string) {
  return pages.filter((p) => holds(p, pathname)).toSorted((a, b) => b.to.length - a.to.length)[0]
}

export function scoped(to: string, product: string) {
  return product && to !== "/" ? `${to}${to.includes("?") ? "&" : "?"}product=${encodeURIComponent(product)}` : to
}
