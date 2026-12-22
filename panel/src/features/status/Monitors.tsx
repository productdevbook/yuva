import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { PauseIcon, PlayIcon, PlusIcon, Trash2Icon } from "lucide-react"

import { ListError } from "@/components/ListError"
import { ListBulk, ListEmpty, ListFoot, ListFrame, ListTable, ListTabs, type ListColumn } from "@/components/List"
import { Spark } from "@/components/Spark"
import { Button } from "@/components/ui/button"
import { useGo } from "@/features/public/useGo"
import { usePercent } from "@/features/status/DayBars"
import { certExpiring } from "@/features/status/certificate"
import { MonitorDayBars } from "@/features/status/MonitorDays"
import { MonitorState, monitorState } from "@/features/status/MonitorState"
import { useStatusComponents, useStatusEach } from "@/features/status/queries"
import { useMonitorMutations, useMonitorSummary, useStatusMonitors } from "@/features/status/monitorQueries"
import { useStatusText } from "@/features/status/text"
import { useAddress } from "@/hooks/use-address"
import { useRows } from "@/hooks/use-rows"
import type { StatusMonitor, StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { formatDate } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

const STATES = ["all", "down", "up", "paused"] as const

function Response({ m }: { m: StatusMonitor }) {
  const { data } = useMonitorSummary(m.page_id, m.id, "24h")
  return <Spark data={data?.buckets.flatMap((b) => b.p50_ms ?? []) ?? []} className="ms-auto" />
}

function Uptime({ m }: { m: StatusMonitor }) {
  const percent = usePercent()
  const { data } = useMonitorSummary(m.page_id, m.id, "24h")
  return data?.uptime === undefined ? null : percent(data.uptime)
}

export function Monitors({ page, onAdd }: { page: StatusPage; onAdd: () => void }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const { at } = useGo()
  const text = useStatusText()
  const errorText = useErrorText()
  const query = useStatusMonitors(page.id)
  const names = new Map((useStatusComponents(page.id).data ?? []).map((c) => [c.id, c.name]))
  const m = useMonitorMutations(page.id)
  const each = useStatusEach()
  const [confirm, dialog] = useConfirm()
  const state = STATES.find((s) => s === params.get("state")) ?? "all"
  const all = query.data ?? []
  const rows = all
    .filter((x) => state === "all" || monitorState(x) === state)
    .toSorted((a, b) => Number(monitorState(b) === "down") - Number(monitorState(a) === "down"))
  const list = useRows({
    title: t`Monitors`,
    rows,
    to: (x) => at(`/status-pages/${page.id}/monitors/${x.id}`),
    scope: state,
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
  const about = (x: StatusMonitor) => {
    if (monitorState(x) === "down" && x.last_message) return x.last_message
    const expiring = certExpiring(x)
    if (expiring) {
      const date = formatDate(expiring, i18n.locale)
      return <span className="text-warn">{t`Certificate expires ${date}`}</span>
    }
    return [names.get(x.component_id), text.monitorKind[x.kind]].filter(Boolean).join(" · ")
  }
  const count = (v: (typeof STATES)[number]) =>
    v === "all" ? all.length : all.filter((x) => monitorState(x) === v).length
  const views: (readonly [(typeof STATES)[number], string, number])[] = [
    ["all", t`All`, count("all")],
    ["down", t`Down`, count("down")],
    ["up", t`Up`, count("up")],
    ["paused", t`Paused`, count("paused")],
  ]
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
      width: "minmax(220px,2fr)",
      main: true,
      cell: (x) => (
        <span className="flex min-w-0 flex-col">
          <span dir="auto" className="truncate font-medium">
            {x.name}
          </span>
          <span className="truncate text-[13px] text-ink-quiet">{about(x)}</span>
        </span>
      ),
    },
    { key: "state", head: t`State`, width: "minmax(96px,0.6fr)", end: true, cell: (x) => <MonitorState monitor={x} /> },
    {
      key: "response",
      head: t`Response, 24 hours`,
      width: "minmax(120px,0.8fr)",
      from: "md",
      phone: false,
      cell: (x) => <Response m={x} />,
    },
    {
      key: "days",
      head: t`30 days`,
      width: "minmax(160px,1fr)",
      from: "lg",
      phone: false,
      cell: (x) => <MonitorDayBars monitor={x} className="w-40" />,
    },
    {
      key: "uptime",
      head: t`Uptime`,
      width: "minmax(72px,0.5fr)",
      num: true,
      from: "md",
      phone: false,
      cell: (x) => <Uptime m={x} />,
    },
  ]
  return (
    <>
      <ListFrame>
        <div className="flex items-center border-b pe-2">
          <div className="min-w-0 flex-1 [&>nav]:border-b-0">
            <ListTabs
              label={t`State`}
              current={state}
              tabs={views.map(([key, label, count]) => ({
                key,
                label,
                count,
                onPick: () => set({ state: key === "all" ? "" : key }),
              }))}
            />
          </div>
          {canManage && (
            <Button variant="outline" size="sm" onClick={onAdd}>
              <PlusIcon data-icon="inline-start" />
              <Trans>Add monitor</Trans>
            </Button>
          )}
        </div>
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
        ) : rows.length === 0 ? (
          <ListEmpty title={<Trans>No monitor matches this filter.</Trans>} />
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
