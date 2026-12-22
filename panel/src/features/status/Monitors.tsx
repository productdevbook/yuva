import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon, PauseIcon, PlayIcon, PlusIcon, Trash2Icon } from "lucide-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { RowTable } from "@/components/RowTable"
import { SelectionBar } from "@/components/SelectionBar"
import { Spark } from "@/components/Spark"
import { Button } from "@/components/ui/button"
import { Box, Count } from "@/features/public/Box"
import { ViewTabs } from "@/features/public/ViewTabs"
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
  const side = (
    <>
      {canManage && (
        <Button variant="outline" size="sm" onClick={onAdd}>
          <PlusIcon data-icon="inline-start" />
          <Trans>Add monitor</Trans>
        </Button>
      )}
    </>
  )
  const bar = (
    <>
      <h2 className="font-medium">
        <Trans>Monitors</Trans>
      </h2>
      <Count n={all.length} />
      <ViewTabs label={t`State`} value={state} views={views} onChange={(v) => set({ state: v === "all" ? "" : v })} />
    </>
  )
  if (query.isPending) return <RowSkeletons />
  if (query.error) return <ListError error={query.error} onRetry={() => void query.refetch()} />
  if (all.length === 0)
    return (
      <Box bar={bar} side={side} label={t`Monitors`}>
        <EmptyPage
          icon={<ActivityIcon />}
          title={<Trans>Nothing is watched yet</Trans>}
          text={<Trans>A monitor notices a problem before your customers do and changes the page for you.</Trans>}
        />
      </Box>
    )
  return (
    <>
      <Box
        bar={bar}
        side={side}
        label={t`Monitors`}
        foot={<Trans>When a monitor fails it sets its component's state; inbox members hear by push and e-mail.</Trans>}
      >
        {n > 0 && (
          <div className="border-b px-4 py-2">
            <SelectionBar selection={list.selection}>
              <Button
                variant="outline"
                onClick={() => run((id) => m.update.mutateAsync({ id, paused: true }), t`Paused`)}
              >
                <PauseIcon data-icon="inline-start" />
                <Trans>Pause</Trans>
              </Button>
              <Button
                variant="outline"
                onClick={() => run((id) => m.update.mutateAsync({ id, paused: false }), t`Resumed`)}
              >
                <PlayIcon data-icon="inline-start" />
                <Trans>Resume</Trans>
              </Button>
              <Button
                variant="outline"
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
            </SelectionBar>
          </div>
        )}
        {rows.length === 0 ? (
          <EmptyPage title={<Trans>No monitor matches this filter.</Trans>} />
        ) : (
          <RowTable
            bare
            list={list}
            head={t`Monitor`}
            name={(x) => x.name}
            about={about}
            columns={[
              { key: "state", head: t`State`, text: true, cell: (x) => <MonitorState monitor={x} /> },
              { key: "response", head: t`Response, 24 hours`, from: "md", cell: (x) => <Response m={x} /> },
              {
                key: "days",
                head: t`30 days`,
                from: "lg",
                cell: (x) => <MonitorDayBars monitor={x} className="w-40" />,
              },
              { key: "uptime", head: t`Uptime`, from: "sm", cell: (x) => <Uptime m={x} /> },
            ]}
          />
        )}
      </Box>
      {dialog}
    </>
  )
}
