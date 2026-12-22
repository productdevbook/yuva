import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"

import { Box } from "@/features/public/Box"
import { useGo } from "@/features/public/useGo"
import { useIncidents } from "@/features/status/queries"
import { api, unwrap, type StatusNotice, type StatusPage } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { Link } from "@hamur/adapter-react"

export function RecentNotices({ page }: { page: StatusPage }) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const { at } = useGo()
  const notices = useQuery({
    queryKey: keys.statusNotices(ws, page.id, ""),
    queryFn: () =>
      unwrap(
        api.GET("/v1/status-pages/{pageId}/notices", { params: { path: { pageId: page.id }, query: { limit: 10 } } })
      ),
  })
  const titles = new Map((useIncidents(page.id).data?.pages.flatMap((p) => p.items) ?? []).map((i) => [i.id, i.title]))
  const items = notices.data?.items ?? []
  const n = new Intl.NumberFormat(i18n.locale)
  const states: Record<StatusNotice["state"], string> = {
    pending: t`Scheduled`,
    sending: t`Sending`,
    sent: t`Sent`,
    cancelled: t`Cancelled`,
    skipped: t`Not sent`,
  }
  return (
    <Box title={t`Recent notices`} label={t`Recent notices`}>
      {notices.isPending ? null : items.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">
          <Trans>No notice has gone out to subscribers yet.</Trans>
        </p>
      ) : (
        <ul className="flex flex-col divide-y text-sm">
          {items.map((x) => {
            const { recipients, sent, failed, bounced } = x.counts
            return (
              <li key={x.id} className="flex items-start gap-3 px-4 py-3">
                <span className="w-20 shrink-0 text-xs text-muted-foreground">
                  {formatShort(x.started_at ?? x.due_at, i18n.locale)}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <Link
                    to={at(`/status-pages/${page.id}/incidents/${x.incident_id}`)}
                    dir="auto"
                    className="truncate font-medium hover:underline"
                  >
                    {titles.get(x.incident_id) ?? t`Incident`}
                    <span className="font-normal text-muted-foreground"> · {states[x.state]}</span>
                  </Link>
                  {(x.state === "sent" || x.state === "sending") && (
                    <span className="text-muted-foreground">
                      <Trans>{n.format(recipients)} recipients</Trans>
                      {" · "}
                      <Trans>Sent: {n.format(sent)}</Trans>
                      {failed + bounced > 0 && (
                        <span className="text-late">
                          {" · "}
                          <Trans>Failed: {n.format(failed + bounced)}</Trans>
                        </span>
                      )}
                    </span>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Box>
  )
}
