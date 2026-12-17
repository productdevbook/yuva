import { Plural, Trans, useLingui } from "@lingui/react/macro"
import {
  ActivityIcon,
  BookOpenIcon,
  ChartLineIcon,
  ChevronRightIcon,
  MailIcon,
  MegaphoneIcon,
  PlusIcon,
  type LucideIcon,
} from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { MenuButton } from "@/components/MenuButton"
import { StatusBadge } from "@/components/StatusBadge"
import { Button } from "@/components/ui/button"
import {
  useHelpCenterOf,
  useLastUpdateOf,
  useNewsletterOf,
  useStatusPageOf,
  type useVisitorsOf,
} from "@/features/product/queries"
import type { Home } from "@/features/overview/data"
import { formatRelative } from "@/lib/format"
import { lazy } from "@/lib/lazy"
import { useSession } from "@/lib/session"
import { useMinute } from "@/lib/sla"

const ActionItems = lazy(() =>
  import("@/features/conversation/header/ActionItems").then((m) => ({ default: m.ActionItems }))
)

type Part = { key: string; icon: LucideIcon; title: string; to: string; state: React.ReactNode }

function useParts(id: string, home: Home | undefined, visitors: ReturnType<typeof useVisitorsOf>) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const page = useStatusPageOf(id).data
  const center = useHelpCenterOf(id).data
  const newsletter = useNewsletterOf(id).data
  const { changelog, entry } = useLastUpdateOf(id)
  const state = home?.status_pages.find((s) => s.inbox_id === id)
  const draft = t`Not published yet`
  const parts: Part[] = []
  const missing: { key: string; title: string; to: string }[] = []

  if (visitors.missing) missing.push({ key: "visitors", title: t`Visitors`, to: "/analytics/new" })
  else if (visitors.property && !visitors.property.first_event_at)
    parts.push({
      key: "visitors",
      icon: ChartLineIcon,
      title: t`Visitors`,
      to: `/analytics/${visitors.property.id}/settings?tab=install`,
      state: t`Waiting for the first visit`,
    })

  if (page)
    parts.push({
      key: "status",
      icon: ActivityIcon,
      title: t`Status`,
      to: "/status",
      state: page.published && state ? <StatusBadge state={state.state} /> : draft,
    })
  else if (page === null) missing.push({ key: "status", title: t`Status`, to: "/status" })

  if (changelog)
    parts.push({
      key: "updates",
      icon: MegaphoneIcon,
      title: t`Last update`,
      to: "/updates",
      state: entry ? (
        <>
          {entry.translations[0]?.title}
          {entry.published_at && (
            <span className="text-muted-foreground"> · {formatRelative(entry.published_at, i18n.locale, now)}</span>
          )}
        </>
      ) : (
        t`Nothing published yet`
      ),
    })
  else if (changelog === null) missing.push({ key: "updates", title: t`Updates`, to: "/updates" })

  if (center)
    parts.push({
      key: "help",
      icon: BookOpenIcon,
      title: t`Help center`,
      to: "/knowledge",
      state: (
        <Plural value={center.counts.published_articles} _0="No articles yet" one="# article" other="# articles" />
      ),
    })
  else if (center === null) missing.push({ key: "help", title: t`Help center`, to: "/knowledge" })

  if (newsletter)
    parts.push({
      key: "newsletter",
      icon: MailIcon,
      title: t`Newsletter`,
      to: `/broadcasts/lists/${newsletter.id}`,
      state: (
        <Plural value={newsletter.counts.subscribed} _0="No subscribers yet" one="# subscriber" other="# subscribers" />
      ),
    })
  else if (newsletter === null) missing.push({ key: "newsletter", title: t`Newsletter`, to: "/setup/newsletter" })

  return { parts, missing }
}

export function ProductParts({
  id,
  home,
  visitors,
}: {
  id: string
  home: Home | undefined
  visitors: ReturnType<typeof useVisitorsOf>
}) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { navigate } = useRouter()
  const { parts, missing } = useParts(id, home, visitors)
  return (
    <nav aria-label={t`Parts of this product`} className="flex min-w-0 flex-col text-sm">
      {parts.map((p) => (
        <Link
          key={p.key}
          to={scoped(p.to, id)}
          className="flex items-center gap-3 border-b py-3.5 outline-none last:border-b-0 hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <p.icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-muted-foreground">{p.title}</span>
            <span className="truncate font-medium">{p.state}</span>
          </span>
          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        </Link>
      ))}
      {canManage && missing.length > 0 && (
        <MenuButton
          align="start"
          button={
            <Button variant="ghost" size="sm" className="mt-2 -ml-2 self-start">
              <PlusIcon data-icon="inline-start" />
              <Trans>Add to this product</Trans>
            </Button>
          }
        >
          <ActionItems
            groups={[missing.map((m) => ({ id: m.key, label: m.title, run: () => void navigate(scoped(m.to, id)) }))]}
          />
        </MenuButton>
      )}
    </nav>
  )
}
