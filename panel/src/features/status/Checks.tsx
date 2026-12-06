import { useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"

import { DataTable } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Badge } from "@/components/ui/badge"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useMonitorChecks } from "@/features/status/monitorQueries"
import { useStatusText } from "@/features/status/text"
import type { StatusMonitor } from "@/lib/api"
import { formatDateTime, formatMs } from "@/lib/format"

export function Checks({ monitor }: { monitor: StatusMonitor }) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const list = useMonitorChecks(monitor.page_id, monitor.id)
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-semibold">{t`Recent checks`}</h2>
      <ErrorAlert error={list.error} />
      <DataTable
        label={t`Recent checks`}
        rows={list.data?.pages.flatMap((p) => p.items) ?? []}
        rowKey={(c) => c.id}
        loading={list.isPending}
        empty={t`Nothing has arrived yet.`}
        columns={[
          {
            key: "result",
            head: t`Result`,
            text: true,
            cell: (c) => (
              <Badge variant="outline">
                {c.ok ? <CircleCheckIcon className="text-good" /> : <TriangleAlertIcon className="text-late" />}
                {c.ok ? t`OK` : t`Failed`}
              </Badge>
            ),
          },
          {
            key: "why",
            head: t`Details`,
            text: true,
            from: "sm",
            cell: (c) => {
              const said = c.message || c.error || text.checkSource[c.source]
              return <span title={said}>{[c.status_code, said].filter(Boolean).join(" · ")}</span>
            },
          },
          {
            key: "took",
            head: t`Took`,
            from: "md",
            cell: (c) => (c.duration_ms === undefined ? null : formatMs(c.duration_ms, i18n.locale)),
          },
          { key: "at", head: t`Time`, cell: (c) => formatDateTime(c.at, i18n.locale) },
        ]}
      />
      <MoreButton query={list} />
    </section>
  )
}
