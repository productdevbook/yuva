import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { useGo } from "@/features/public/useGo"
import { IncidentState, startOf } from "@/features/status/IncidentState"
import { useIncidents, useStatusComponents } from "@/features/status/queries"
import { useStatusText } from "@/features/status/text"
import { useRows } from "@/hooks/use-rows"
import type { StatusIncident, StatusPage } from "@/lib/api"
import { formatShort, formatSpan } from "@/lib/format"
import { cn } from "@/lib/utils"

export function Incidents({ page }: { page: StatusPage }) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const text = useStatusText()
  const query = useIncidents(page.id)
  const names = new Map((useStatusComponents(page.id).data ?? []).map((c) => [c.id, c.name]))
  const rows = query.data?.pages.flatMap((p) => p.items) ?? []
  const to = (i: StatusIncident) => at(`/status-pages/${page.id}/incidents/${i.id}`)
  const list = useRows({ title: t`History`, rows, to })
  const lasted = (i: StatusIncident) => {
    if (!i.resolved_at) return undefined
    const span = formatSpan(
      Math.max(60, Math.round((Date.parse(i.resolved_at) - Date.parse(startOf(i))) / 1000)),
      i18n.locale
    )
    return t`lasted ${span}`
  }
  if (query.isPending) return <RowSkeletons count={4} />
  if (query.error && rows.length === 0) return <ListError error={query.error} onRetry={() => void query.refetch()} />
  if (rows.length === 0) return <EmptyPage title={<Trans>No incidents and no maintenance so far.</Trans>} />
  return (
    <section className="y-cd" aria-label={t`History`}>
      <div role="list">
        {rows.map((i) => {
          const line = [
            i.kind === "maintenance" ? text.kind.maintenance : undefined,
            formatShort(startOf(i), i18n.locale),
            lasted(i),
            i.components
              .map((c) => names.get(c.component_id))
              .filter(Boolean)
              .join(", "),
          ].filter(Boolean)
          return (
            <div
              key={i.id}
              role="listitem"
              data-row-id={i.id}
              className={cn("y-li relative", list.cursorId === i.id && "bg-(--noz)")}
            >
              <span className="y-grow">
                <Link to={to(i)} dir="auto" className="y-t after:absolute after:inset-0">
                  {i.title}
                </Link>
                <br />
                <span className="y-sub">{line.join(" · ")}</span>
              </span>
              <IncidentState incident={i} />
            </div>
          )
        })}
      </div>
      {query.hasNextPage && (
        <div className="y-cf">
          <Button
            variant="outline"
            size="sm"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            <Trans>Show more</Trans>
          </Button>
        </div>
      )}
    </section>
  )
}
