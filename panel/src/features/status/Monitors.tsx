import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PauseIcon, PlayIcon, Trash2Icon } from "lucide-react"

import { ListError } from "@/components/ListError"
import { ListBulk, ListEmpty, ListFoot, ListFrame, ListTable, type ListColumn } from "@/components/List"
import { Button } from "@/components/ui/button"
import { useGo } from "@/features/public/useGo"
import { usePercent } from "@/features/status/DayBars"
import { MonitorState, monitorState } from "@/features/status/MonitorState"
import { useStatusEach } from "@/features/status/queries"
import { useMonitorMutations, useMonitorSummary, useStatusMonitors } from "@/features/status/monitorQueries"
import { useStatusText } from "@/features/status/text"
import { useRows } from "@/hooks/use-rows"
import type { StatusMonitor, StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatShort, formatSpan } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

function Uptime({ m }: { m: StatusMonitor }) {
  const percent = usePercent()
  const { data } = useMonitorSummary(m.page_id, m.id, "30d")
  return data?.uptime === undefined ? null : percent(data.uptime)
}

export function Monitors({ page }: { page: StatusPage }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const { at } = useGo()
  const text = useStatusText()
  const errorText = useErrorText()
  const query = useStatusMonitors(page.id)
  const m = useMonitorMutations(page.id)
  const each = useStatusEach()
  const [confirm, dialog] = useConfirm()
  const all = query.data ?? []
  const rows = all.toSorted((a, b) => Number(monitorState(b) === "down") - Number(monitorState(a) === "down"))
  const list = useRows({
    title: t`Monitors`,
    rows,
    to: (x) => at(`/status-pages/${page.id}/monitors/${x.id}`),
    selectable: canManage ? () => true : undefined,
  })
  const run = (one: (id: string) => Promise<unknown>, done: string) =>
    void each(list.selection.chosen, one).then(
      () => {
        list.selection.stop()
        toast(done)
      },
      (e: unknown) => void toast(errorText(e))
    )
  const n = list.selection.count
  const bulk = (
    <ListBulk selection={list.selection}>
      <Button
        variant="outline"
        size="sm"
        onClick={() => run((id) => m.update.mutateAsync({ id, paused: true }), t`Paused`)}
      >
        <PauseIcon data-icon="inline-start" />
        <Trans>Pause</Trans>
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => run((id) => m.update.mutateAsync({ id, paused: false }), t`Resumed`)}
      >
        <PlayIcon data-icon="inline-start" />
        <Trans>Resume</Trans>
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          confirm({
            title: <Plural value={n} one="Delete # monitor?" other="Delete # monitors?" />,
            description: <Trans>Their checks are deleted. An incident a monitor opened is resolved.</Trans>,
            confirm: <Trans>Delete</Trans>,
            run: () => run(m.remove.mutateAsync, t`Deleted`),
          })
        }
      >
        <Trash2Icon data-icon="inline-start" />
        <Trans>Delete</Trans>
      </Button>
    </ListBulk>
  )
  const columns: ListColumn<StatusMonitor>[] = [
    {
      key: "monitor",
      head: t`Monitor`,
      width: "minmax(0,2fr)",
      main: true,
      cell: (x) => {
        const now = monitorState(x)
        return (
          <span className="y-row min-w-0">
            <span aria-hidden className={cn("y-dot", now === "down" ? "y-ba" : now !== "up" && "bg-(--m2)")} />
            <b dir="auto" className="y-b5 y-el">
              {x.name}
            </b>
          </span>
        )
      },
    },
    { key: "kind", head: t`Type`, width: "90px", cell: (x) => text.monitorKind[x.kind] },
    {
      key: "interval",
      head: t`Frequency`,
      width: "140px",
      phone: false,
      cell: (x) => {
        const span = x.interval && x.kind !== "push" ? formatSpan(x.interval, i18n.locale) : undefined
        return span ? t`Every ${span}` : "—"
      },
    },
    {
      key: "last",
      head: t`Last result`,
      width: "160px",
      end: true,
      cell: (x) => (
        <span className="flex min-w-0 items-center justify-end gap-2 md:justify-start">
          <MonitorState monitor={x} />
          {x.last_result_at && (
            <span className="truncate text-[13px] text-ink-quiet max-sm:hidden">
              {formatShort(x.last_result_at, i18n.locale)}
            </span>
          )}
        </span>
      ),
    },
    {
      key: "uptime",
      head: t`30 days`,
      width: "110px",
      num: true,
      phone: false,
      cell: (x) => <Uptime m={x} />,
    },
  ]
  return (
    <>
      <ListFrame>
        {query.isPending ? (
          <ListTable label={t`Monitors`} columns={[]} rows={[]} rowKey={String} loading />
        ) : query.error ? (
          <div className="p-4">
            <ListError error={query.error} onRetry={() => void query.refetch()} />
          </div>
        ) : all.length === 0 ? (
          <ListEmpty
            title={<Trans>Nothing is watched yet</Trans>}
            text={<Trans>A monitor notices a problem before your customers do and changes the page for you.</Trans>}
          />
        ) : (
          <ListTable
            label={t`Monitors`}
            columns={columns}
            rows={rows}
            rowKey={(x) => x.id}
            to={list.to}
            name={(x) => x.name}
            selection={canManage ? list.selection : undefined}
            cursorId={list.cursorId}
            bulk={bulk}
          />
        )}
        {all.length > 0 && (
          <ListFoot
            range={
              <Trans>When a monitor fails it sets its component's state; inbox members hear by push and e-mail.</Trans>
            }
          />
        )}
      </ListFrame>
      {dialog}
    </>
  )
}
