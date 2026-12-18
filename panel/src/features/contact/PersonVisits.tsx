import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { useContactVisits } from "@/features/contact/queries"
import { Side } from "@/features/contact/Side"
import { MoreButton } from "@/features/inbox/MoreButton"
import type { AnalyticsContactVisit } from "@/lib/api"
import { formatDuration, formatRelative } from "@/lib/format"
import { useMinute } from "@/lib/sla"

function Visit({ visit }: { visit: AnalyticsContactVisit }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const seconds = (Date.parse(visit.ended_at) - Date.parse(visit.started_at)) / 1000
  const pages = visit.pages.slice(0, 3)
  const rest = visit.pages.length - pages.length
  return (
    <li className="flex flex-col gap-0.5">
      <span className="flex justify-between gap-3">
        <Link to={`/analytics/${visit.property_id}`} className="truncate font-medium hover:underline">
          {visit.property_name}
        </Link>
        <time dateTime={visit.started_at} className="shrink-0 text-muted-foreground">
          {formatRelative(visit.started_at, i18n.locale, now)}
        </time>
      </span>
      {pages.map((p) => (
        <span key={p.path} className="truncate" dir="ltr" title={p.path}>
          {p.path}
          {p.views > 1 && <span className="ms-1.5 text-muted-foreground tabular-nums">×{p.views}</span>}
        </span>
      ))}
      <span className="text-muted-foreground">
        {rest > 0 && (
          <>
            <Plural value={rest} one="and # more page" other="and # more pages" />
            {" · "}
          </>
        )}
        {visit.source || visit.utm_campaign || t`Direct`} ·{" "}
        <Plural value={visit.pageviews} one="# view" other="# views" />
        {seconds >= 1 && ` · ${formatDuration(seconds, i18n.locale)}`}
      </span>
    </li>
  )
}

export function PersonVisits({ contactId }: { contactId: string }) {
  const visits = useContactVisits(contactId)
  const items = visits.data?.pages.flatMap((p) => p.items) ?? []
  if (items.length === 0) return null
  return (
    <Side title={<Trans>Recent visits</Trans>}>
      <ul className="flex flex-col gap-3">
        {items.map((v) => (
          <Visit key={`${v.property_id}${v.started_at}`} visit={v} />
        ))}
      </ul>
      <MoreButton query={visits} />
    </Side>
  )
}
