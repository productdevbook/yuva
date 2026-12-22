import { Trans, useLingui } from "@lingui/react/macro"
import { CirclePauseIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { LinkButton } from "@/components/LinkButton"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { Box } from "@/features/public/Box"
import { Callout } from "@/features/public/Callout"
import { ItemFrame, ItemTitle } from "@/features/public/ItemFrame"
import { useGo } from "@/features/public/useGo"
import { Opening } from "@/features/public/writing/Opening"
import { Checks } from "@/features/status/Checks"
import { MonitorDays } from "@/features/status/MonitorDays"
import { MonitorForm } from "@/features/status/MonitorForm"
import { MonitorState } from "@/features/status/MonitorState"
import { MonitorToken } from "@/features/status/MonitorToken"
import { useOpenIncidents, useStatusComponents, useStatusPage } from "@/features/status/queries"
import { useMonitorMutations, useStatusMonitors } from "@/features/status/monitorQueries"
import { Responses } from "@/features/status/Responses"
import { isClosed, useStatusText } from "@/features/status/text"
import { useReport } from "@/features/status/useReport"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { ApiError, type StatusMonitor, type StatusMonitorWithToken, type StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDuration, formatShort } from "@/lib/format"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Monitor({ page, monitor: m, onBack }: { page: StatusPage; monitor: StatusMonitor; onBack: () => void }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const { at } = useGo()
  const text = useStatusText()
  const { update, remove, rotate } = useMonitorMutations(page.id)
  const components = useStatusComponents(page.id).data ?? []
  const open = (useOpenIncidents(page.id).data?.items ?? []).filter((i) => !isClosed(i))
  const report = useReport(page)
  const [confirm, dialog] = useConfirm()
  const [editing, setEditing] = useState(false)
  const [token, setToken] = useState<StatusMonitorWithToken>()
  const { name } = m
  const part = components.find((c) => c.id === m.component_id)?.name
  const incident =
    open.find((i) => i.id === m.incident_id) ??
    open.find((i) => i.kind === "incident" && i.components.some((c) => c.component_id === m.component_id))
  const down = m.state === "down" && !m.paused
  const called = m.kind === "heartbeat" || m.kind === "push"
  const since = formatShort(m.state_since, i18n.locale)
  const change: PageAction[] = canManage
    ? [
        { id: "monitor-edit", label: t`Edit`, keys: "e", run: () => setEditing(true) },
        {
          id: "monitor-pause",
          label: m.paused ? t`Resume` : t`Pause`,
          keys: "p",
          run: () => update.mutate({ id: m.id, paused: !m.paused }),
        },
        ...(called
          ? [
              {
                id: "monitor-address",
                label: t`Make new address`,
                run: () =>
                  confirm({
                    title: <Trans>Make a new address for {name}?</Trans>,
                    description: <Trans>The current address stops working at once. Update whatever calls it.</Trans>,
                    confirm: <Trans>Make new address</Trans>,
                    run: () => rotate.mutate(m.id, { onSuccess: setToken }),
                  }),
              },
            ]
          : []),
        ...(incident
          ? []
          : [{ id: "monitor-report", label: t`Report a problem`, keys: "c", run: () => report.report(m) }]),
      ]
    : []
  const end: PageAction[] = canManage
    ? [
        {
          id: "monitor-delete",
          label: t`Delete`,
          destructive: true,
          run: () =>
            confirm({
              title: <Trans>Delete {name}?</Trans>,
              description: <Trans>Its checks are deleted. An incident it opened is resolved.</Trans>,
              confirm: <Trans>Delete monitor</Trans>,
              run: () =>
                remove.mutate(m.id, {
                  onSuccess: () => {
                    toast(t`Monitor deleted`)
                    onBack()
                  },
                }),
            }),
        },
      ]
    : []
  usePageActions({ title: t`Monitor`, actions: [...change, ...end] })
  useHotkeys({ Escape: onBack })
  const goal = m.http?.url ?? (m.tcp && `${m.tcp.host}:${m.tcp.port}`)
  const facts: [string, React.ReactNode][] = []
  if (goal)
    facts.push([
      t`Address`,
      <span key="goal" dir="ltr">
        {goal}
      </span>,
    ])
  if (m.token_prefix) facts.push([t`Address`, <code key="prefix">{m.token_prefix}…</code>])
  facts.push([t`Kind`, text.monitorKind[m.kind]])
  if (part) facts.push([t`Component`, part])
  if (m.interval) facts.push([t`Every`, formatDuration(m.interval, i18n.locale)])
  if (m.grace) facts.push([t`How late it may be`, formatDuration(m.grace, i18n.locale)])
  if (m.http) facts.push([t`Expected status`, `${m.http.expected_status_min}–${m.http.expected_status_max}`])
  facts.push([t`Failures to go down`, m.failure_threshold], [t`Successes to recover`, m.recovery_threshold])
  facts.push([t`State while down`, text.component[m.failure_state]])
  facts.push([t`When it goes down`, text.onFailure[m.on_failure]])
  return (
    <ItemFrame
      place={{ to: "/status?tab=monitors", label: t`Monitors` }}
      title={name}
      badges={<MonitorState monitor={m} />}
      actions={canManage && <ActionMenu keys groups={[change, end]} />}
      aside={
        <Side title={<Trans>Check</Trans>}>
          <Facts rows={facts} />
        </Side>
      }
    >
      <ItemTitle title={name} />
      <ErrorAlert error={update.error ?? remove.error ?? rotate.error} />
      {(down || (incident && m.state === "up")) && (
        <Callout
          tone={down ? "late" : "warn"}
          icon={<TriangleAlertIcon />}
          title={down ? <Trans>Down since {since}</Trans> : <Trans>It answers normally again</Trans>}
          actions={
            incident ? (
              <LinkButton variant="outline" size="sm" to={at(`/status-pages/${page.id}/incidents/${incident.id}`)}>
                <Trans>Open incident</Trans>
              </LinkButton>
            ) : (
              canManage && (
                <Button size="sm" title="c" onClick={() => report.report(m)}>
                  <Trans>Report a problem</Trans>
                </Button>
              )
            )
          }
        >
          {down ? (
            <>
              {m.last_message && `${m.last_message} `}
              {!incident && <Trans>Customers cannot see this yet.</Trans>}
            </>
          ) : (
            <Trans>An incident is still open.</Trans>
          )}
        </Callout>
      )}
      {m.paused && (
        <Callout tone="plain" icon={<CirclePauseIcon />} title={<Trans>Paused</Trans>}>
          <Trans>Results are ignored and the component goes back to how you set it.</Trans>
        </Callout>
      )}
      <Box title={<Trans>Response time</Trans>}>
        <div className="p-4">
          <Responses monitor={m} />
        </div>
      </Box>
      <MonitorDays monitor={m} />
      <Checks monitor={m} />
      {editing && <MonitorForm pageId={page.id} edit={m} onClose={() => setEditing(false)} onToken={setToken} />}
      {token && <MonitorToken monitor={token} onClose={() => setToken(undefined)} />}
      {report.dialog}
      {dialog}
    </ItemFrame>
  )
}

export function MonitorPage() {
  const { t } = useLingui()
  const { pageId, monitorId } = useRoute("status-pages-pageId-monitors-monitorId").params
  const { go } = useGo()
  const page = useStatusPage(pageId)
  const monitors = useStatusMonitors(pageId)
  const monitor = monitors.data?.find((m) => m.id === monitorId)
  const onBack = () => go("/status", { tab: "monitors" })
  if (page.data && monitor) return <Monitor key={monitorId} page={page.data} monitor={monitor} onBack={onBack} />
  return (
    <Opening
      title={t`Monitors`}
      onBack={onBack}
      error={page.error ?? monitors.error ?? (monitors.data ? new ApiError(404) : undefined)}
      onRetry={() => void (page.error ? page : monitors).refetch()}
    />
  )
}
