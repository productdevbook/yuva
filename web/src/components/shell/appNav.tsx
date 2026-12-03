import { useLingui } from "@lingui/react/macro"
import {
  ActivityIcon,
  AtSignIcon,
  BookOpenIcon,
  BotIcon,
  ChartColumnIcon,
  ChartLineIcon,
  CompassIcon,
  ContactIcon,
  InboxIcon,
  LightbulbIcon,
  ListChecksIcon,
  MailIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  PaletteIcon,
  Trash2Icon,
  UsersIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react"
import { useLocation, useMatch, type To } from "react-router"

import { usePage, usePageGroups, type PageKey } from "@/app/nav"
import { inboxRoot } from "@/app/shell"
import { useAnalyticsProperties } from "@/features/analytics/properties"
import { useBroadcast } from "@/features/broadcasts/broadcastQueries"
import {
  rememberChip,
  rememberInbox,
  useRememberedChip,
  useRememberedInbox,
  type Chip,
} from "@/features/inbox/ChatList"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { useCounts, useDrafts, useMentions } from "@/features/inbox/queries"
import { useSetupProgress } from "@/features/setup/progress"
import { setRailView } from "@/features/inbox/railView"
import { useSession } from "@/lib/session"
import { isSupport, useInboxes } from "@/lib/workspace"

export type AppItem = {
  key: string
  label: string
  short?: string
  icon?: LucideIcon
  color?: string
  title?: string
  to: To
  state?: unknown
  onSelect?: () => void
  count?: number
  countLabel?: string
  meta?: string
  onHide?: () => void
  hot?: boolean
  testId: string
}

type AppSection = { key: string; title: string; items: AppItem[] }

export type AppProduct = { id: string; name: string; color: string; items: AppItem[] }

type AppNav = {
  personal: AppItem[]
  sections: AppSection[]
  products: AppProduct[]
  tabs: AppItem[]
  active: string
}

function useActiveKey(products: AppProduct[]): string {
  const { pathname } = useLocation()
  const page = usePage()
  const chip = useRememberedChip()
  const listInbox = useRememberedInbox()
  const [scope] = useInboxFilter()
  const propertyId = useMatch("/analytics/:propertyId/*")?.params.propertyId
  const property = useAnalyticsProperties().data?.items.find((p) => p.id === propertyId)
  const broadcastId = useMatch("/broadcasts/:broadcastId")?.params.broadcastId
  const triggered =
    useBroadcast(broadcastId && !["lists", "designs", "triggered"].includes(broadcastId) ? broadcastId : undefined).data
      ?.kind === "triggered"
  if (pathname === "/mentions") return "mentions"
  if (pathname === "/assistants") return "assistants"
  switch (page) {
    case "inbox":
      if (chip === "spam" || chip === "trash") return "spam"
      if (chip === "unassigned") return "new"
      if (listInbox && !scope && products.some((p) => p.id === listInbox)) return `conversations:${listInbox}`
      return "mine"
    case "people":
      return "people"
    case "mail":
      return "mail"
    case "broadcasts":
      if (pathname.startsWith("/broadcasts/triggered") || triggered) return "triggered"
      if (pathname.startsWith("/broadcasts/designs")) return "designs"
      if (pathname.startsWith("/broadcasts/lists")) return "lists"
      return "broadcasts"
    case "analytics":
      return property?.inbox_id && products.some((p) => p.id === property.inbox_id)
        ? `analytics:${property.inbox_id}`
        : "analytics"
    case "feedback":
    case "help":
    case "status":
    case "reports":
    case "team":
      return page
    default:
      return ""
  }
}

export function useAppNav(): AppNav {
  const { t, i18n } = useLingui()
  const { apart, canManage } = useSession()
  const groups = usePageGroups()
  const entries = new Map(groups.flatMap((g) => g.entries).map((e) => [e.key, e]))
  const has = (k: PageKey) => entries.has(k)
  const counts = useCounts().data
  const unseen = Number(useMentions().data?.pages[0]?.unseen ?? 0)
  const drafts =
    Number(useDrafts({ author: "bot" }).data?.pages[0]?.total ?? 0) +
    Number(useDrafts({ author: "assistant" }).data?.pages[0]?.total ?? 0)
  const setup = useSetupProgress()
  const [scope] = useInboxFilter()
  const inboxes = (useInboxes().data ?? []).filter(isSupport)
  const properties = useAnalyticsProperties().data?.items ?? []
  const root = inboxRoot(apart)
  const chip =
    (c: Chip, inbox = "") =>
    () => {
      setRailView("conversations")
      rememberInbox(inbox)
      rememberChip(c)
    }
  const mine = Number(counts?.mine ?? 0)
  const fresh = Number(counts?.unassigned ?? 0)
  const spam = Number(counts?.spam ?? 0)
  const items: Record<string, AppItem> = {
    setup: {
      key: "setup",
      label: t`Setup`,
      icon: CompassIcon,
      to: "/setup",
      meta: setup
        ? `${new Intl.NumberFormat(i18n.locale).format(setup.done)}/${new Intl.NumberFormat(i18n.locale).format(setup.total)}`
        : undefined,
      onHide: setup?.hide,
      testId: "nav-setup",
    },
    mine: {
      key: "mine",
      label: t`My conversations`,
      short: t({ message: "Inbox", context: "tab" }),
      icon: MessageSquareIcon,
      to: root,
      onSelect: chip("mine"),
      count: mine,
      testId: "nav-mine",
    },
    new: {
      key: "new",
      label: t`New`,
      icon: InboxIcon,
      to: root,
      onSelect: chip("unassigned"),
      count: fresh,
      hot: true,
      testId: "nav-new",
    },
    mentions: {
      key: "mentions",
      label: t`Mentions`,
      icon: AtSignIcon,
      to: "/mentions",
      onSelect: () => setRailView("mentions"),
      count: unseen,
      countLabel: unseen ? t`Mentions, ${unseen} unseen` : undefined,
      hot: true,
      testId: "nav-mentions",
    },
    assistants: {
      key: "assistants",
      label: t`Assistants`,
      icon: BotIcon,
      to: "/assistants",
      onSelect: () => setRailView("assistants"),
      count: drafts,
      testId: "nav-assistants",
    },
    people: { key: "people", label: t`People`, icon: ContactIcon, to: "/contacts", testId: "nav-people" },
    broadcasts: {
      key: "broadcasts",
      label: t`Broadcasts`,
      icon: MegaphoneIcon,
      to: "/broadcasts",
      testId: "nav-broadcasts",
    },
    triggered: {
      key: "triggered",
      label: t({ message: "Triggered", context: "broadcasts place" }),
      icon: ZapIcon,
      to: "/broadcasts/triggered",
      testId: "nav-triggered",
    },
    designs: { key: "designs", label: t`Designs`, icon: PaletteIcon, to: "/broadcasts/designs", testId: "nav-designs" },
    lists: {
      key: "lists",
      label: t`Subscribers and lists`,
      icon: ListChecksIcon,
      to: "/broadcasts/lists",
      testId: "nav-lists",
    },
    help: { key: "help", label: t`Help center`, icon: BookOpenIcon, to: "/knowledge", testId: "nav-help" },
    status: { key: "status", label: t`Status`, icon: ActivityIcon, to: "/status", testId: "nav-status" },
    feedback: {
      key: "feedback",
      label: t`Feedback`,
      icon: LightbulbIcon,
      to: "/feedback",
      count: entries.get("feedback")?.count,
      countLabel: entries.get("feedback")?.countLabel,
      testId: "nav-feedback",
    },
    mail: {
      key: "mail",
      label: t`Team mail`,
      icon: MailIcon,
      to: "/mail",
      count: entries.get("mail")?.count,
      countLabel: entries.get("mail")?.countLabel,
      testId: "nav-mail",
    },
    analytics: {
      key: "analytics",
      label: t`Analytics`,
      icon: ChartLineIcon,
      to: "/analytics",
      testId: "nav-analytics",
    },
    reports: { key: "reports", label: t`Reports`, icon: ChartColumnIcon, to: "/reports", testId: "nav-reports" },
    team: { key: "team", label: t`Team`, icon: UsersIcon, to: "/team", testId: "nav-team" },
    spam: {
      key: "spam",
      label: t`Spam and trash`,
      icon: Trash2Icon,
      to: `${root}?box=spam`,
      onSelect: () => setRailView("conversations"),
      count: spam,
      testId: "nav-spam",
    },
  }
  const pick = (keys: (string | false)[]) => keys.filter((k): k is string => !!k).map((k) => items[k])
  const personal = pick(["mine", "new", "mentions", "assistants", has("people") && "people", !!setup && "setup"])
  const sections: AppSection[] = [
    {
      key: "broadcasts",
      title: t`Broadcasts`,
      items: pick(has("broadcasts") ? ["broadcasts", "triggered", canManage && "designs", "lists"] : []),
    },
    {
      key: "customer",
      title: t`Customer-facing`,
      items: pick([has("help") && "help", has("status") && "status", has("feedback") && "feedback"]),
    },
    {
      key: "workspace",
      title: t`Workspace`,
      items: pick([
        has("mail") && "mail",
        has("analytics") && "analytics",
        has("reports") && "reports",
        has("team") && "team",
        "spam",
      ]),
    },
  ].filter((s) => s.items.length > 0)
  const open = new Map((counts?.inboxes ?? []).map((c) => [c.id, c.count]))
  const products: AppProduct[] =
    !scope && inboxes.length > 1
      ? inboxes.map((i) => {
          const property = has("analytics") ? properties.find((p) => p.inbox_id === i.id) : undefined
          return {
            id: i.id,
            name: i.name,
            color: i.branding.color ?? "",
            items: [
              {
                key: `conversations:${i.id}`,
                label: t`Conversations`,
                to: root,
                onSelect: chip("waiting", i.id),
                count: open.get(i.id),
                testId: "nav-product-conversations",
              },
              ...(property
                ? [
                    {
                      key: `analytics:${i.id}`,
                      label: t`Analytics`,
                      to: `/analytics/${property.id}`,
                      testId: "nav-product-analytics",
                    },
                  ]
                : []),
            ],
          }
        })
      : []
  const tabs = pick(["mine", "new", has("mail") && "mail", has("people") && "people"])
  return { personal, sections, products, tabs, active: useActiveKey(products) }
}
