import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { useGo } from "@/features/public/useGo"
import { startOf } from "@/features/status/IncidentState"
import { Notices } from "@/features/status/Notices"
import { useStatusComponents } from "@/features/status/queries"
import { useMonitorSummary } from "@/features/status/monitorQueries"
import { isClosed, useStatusText } from "@/features/status/text"
import type { StatusIncident, StatusMonitor, StatusNotice } from "@/lib/api"
import { formatDateTime, formatMs } from "@/lib/format"

function SeenBy({ m }: { m: StatusMonitor }) {
  const { i18n } = useLingui()
  const { at } = useGo()
  const text = useStatusText()
  const summary = useMonitorSummary(m.page_id, m.id, "24h", m.kind === "http" || m.kind === "tcp").data
  const median = summary?.p50_ms === undefined ? "" : formatMs(summary.p50_ms, i18n.locale)
  return (
    <section className="flex flex-col gap-1 text-sm">
      <h2 className="font-medium">
        <Trans>Seen by the monitor</Trans>
      </h2>
      <Link to={at(`/status-pages/${m.page_id}/monitors/${m.id}`)} className="underline underline-offset-4">
        {m.name}
      </Link>
      <p className="text-muted-foreground">
        {text.monitorState[m.paused ? "paused" : m.state]}
        {median && (
          <>
            {" · "}
            <Trans>median {median}</Trans>
          </>
        )}
      </p>
    </section>
  )
}

export function IncidentAside({
  incident: i,
  monitor,
  notices,
}: {
  incident: StatusIncident
  monitor?: StatusMonitor
  notices: StatusNotice[]
}) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const names = new Map((useStatusComponents(i.page_id).data ?? []).map((c) => [c.id, c.name]))
  const when = (iso: string) => formatDateTime(iso, i18n.locale)
  const rows: [string, React.ReactNode][] = [[t`Started`, when(startOf(i))]]
  if (i.kind === "maintenance" && i.scheduled_end) rows.push([t`Ends`, when(i.scheduled_end)])
  if (i.resolved_at) rows.push([t`Ended`, when(i.resolved_at)])
  if (i.kind === "incident") rows.push([t`Impact`, text.impact[i.impact]])
  return (
    <>
      <Facts rows={rows} />
      {i.components.length > 0 && (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="font-medium">
            <Trans>Components</Trans>
          </h2>
          <Facts
            rows={i.components.map((c) => [
              names.get(c.component_id) ?? t`Deleted component`,
              text.component[isClosed(i) ? "operational" : c.state],
            ])}
          />
        </section>
      )}
      <Notices pageId={i.page_id} notices={notices} />
      {monitor && <SeenBy m={monitor} />}
    </>
  )
}
