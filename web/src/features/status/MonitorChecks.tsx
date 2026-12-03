import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { formatDateTime, formatMs } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Overline } from "@/components/common/Overline"
import { useMonitorChecks } from "@/features/status/queries"
import { useStatusText } from "@/features/status/text"
import type { StatusMonitor } from "@/lib/api"
import { cn } from "@/lib/utils"

export function MonitorChecks({ monitor }: { monitor: StatusMonitor }) {
  const { i18n } = useLingui()
  const text = useStatusText()
  const outside = monitor.kind === "http" || monitor.kind === "tcp"
  const list = useMonitorChecks(monitor.page_id, monitor.id)
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <section className="flex flex-col gap-2" data-testid="status-monitor-checks">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Overline>
          <Trans>Recent checks</Trans>
        </Overline>
        <span className="text-caption text-faint">
          {outside ? (
            <Trans>Every check of the last 30 days, newest first.</Trans>
          ) : (
            <Trans>Every beat, missed beat and pushed state of the last 30 days, newest first.</Trans>
          )}
        </span>
      </div>
      <ErrorLine error={list.error} />
      {list.isPending ? (
        <div aria-busy>
          <ListSkeleton rows={4} />
        </div>
      ) : items.length === 0 ? (
        <EmptyView title={<Trans>Nothing has arrived yet.</Trans>} className="rounded-panel border border-hairline" />
      ) : (
        <ul className="m-0 flex list-none flex-col overflow-hidden rounded-panel border border-hairline p-0 [&>li:last-child]:border-b-0">
          {items.map((c) => (
            <ListRow
              key={c.id}
              testId="status-check"
              icon={<span aria-hidden className={cn("size-2 rounded-full", c.ok ? "bg-ok" : "bg-bad")} />}
              title={
                <span>
                  <span className={c.ok ? "text-ok" : "text-bad"}>
                    {c.ok ? <Trans>OK</Trans> : <Trans>Failed</Trans>}
                  </span>
                  <span className="font-normal text-muted-foreground"> · {text.checkSource[c.source]}</span>
                  {c.state && !c.ok && (
                    <span className="font-normal text-muted-foreground"> · {text.component[c.state]}</span>
                  )}
                </span>
              }
              secondary={c.message || c.error}
              meta={
                c.duration_ms !== undefined && (
                  <span className="font-mono tabular-nums">
                    {c.status_code ? `${c.status_code} · ` : ""}
                    {formatMs(c.duration_ms, i18n.locale)}
                  </span>
                )
              }
              date={formatDateTime(c.at, i18n.locale)}
            />
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="plain"
            size="bar"
            disabled={list.isFetchingNextPage}
            onClick={() => void list.fetchNextPage()}
            data-testid="status-checks-more"
          >
            <Trans>Load more</Trans>
          </Button>
        </div>
      )}
    </section>
  )
}
