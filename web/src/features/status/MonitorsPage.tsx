import { Trans, useLingui } from "@lingui/react/macro"
import {
  ActivityIcon,
  KeyRoundIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PlayIcon,
  Trash2Icon,
  TriangleAlertIcon,
} from "lucide-react"
import { useRef, useState } from "react"
import { Link, useNavigate, useParams } from "react-router"

import { ErrorLine, Notice, toast, useConfirm } from "@/components/common"
import { DetailHead } from "@/components/common/DetailLayout"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { EachBulkBar } from "@/components/common/EachBulk"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { PropertiesPanel, PropertyGroup, PropertyRow } from "@/components/common/PropertiesPanel"
import { keyLabel, MONITOR_KEYS, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatDate, formatDuration, formatRelative, formatShort } from "@/components/common/text"
import { FilterButton, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { Overline } from "@/components/common/Overline"
import { useClosedGroups } from "@/features/broadcasts/BroadcastsFrame"
import { useListCursor } from "@/features/inbox/listCursor"
import { IncidentForm, type IncidentPrefill } from "@/features/status/IncidentForm"
import { MonitorChecks } from "@/features/status/MonitorChecks"
import { MonitorForm } from "@/features/status/MonitorForm"
import { MonitorTokenDialog } from "@/features/status/MonitorToken"
import { Pill } from "@/components/common/ToneChip"
import {
  incidentLink,
  monitorLink,
  statusLink,
  useMonitorMutations,
  useMonitorSummary,
  usePagesComponents,
  usePagesIncidents,
  usePagesMonitors,
  useStatusEach,
} from "@/features/status/queries"
import { ResponseChart } from "@/features/status/ResponseChart"
import { useStatusScope } from "@/features/status/scope"
import { StatusDetail, StatusShell, useScopedLink } from "@/features/status/StatusFrame"
import { isClosed, useStatusText } from "@/features/status/text"
import { usePercent } from "@/features/status/UptimeBars"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useNow } from "@/hooks/use-now"
import { useSelection } from "@/hooks/use-selection"
import type {
  Inbox,
  StatusComponent,
  StatusIncident,
  StatusIncidentImpact,
  StatusMonitor,
  StatusMonitorWithToken,
  StatusPage,
} from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const FILTERS = ["all", "down", "up", "paused"] as const
type Filter = (typeof FILTERS)[number]

function filterOf(m: StatusMonitor): Filter[] {
  if (m.paused) return ["all", "paused"]
  if (m.state === "down") return ["all", "down"]
  if (m.state === "up") return ["all", "up"]
  return ["all"]
}

function target(m: StatusMonitor) {
  if (m.kind === "http") return m.http?.url
  if (m.kind === "tcp" && m.tcp) return `${m.tcp.host.includes(":") ? `[${m.tcp.host}]` : m.tcp.host}:${m.tcp.port}`
}

function certDays(m: StatusMonitor) {
  if (!m.cert_expires_at) return null
  return Math.floor((Date.parse(m.cert_expires_at) - Date.now()) / 86400000)
}

function useSpark(m: StatusMonitor) {
  const summary = useMonitorSummary(m.page_id, m.id, "24h").data
  const buckets = summary?.buckets ?? []
  const size = Math.max(1, Math.ceil(buckets.length / 24))
  const groups = Array.from({ length: Math.ceil(buckets.length / size) }, (_, i) =>
    buckets.slice(i * size, i * size + size)
  ).map((g) => ({
    ms: Math.max(0, ...g.map((b) => b.p50_ms ?? 0)),
    failed: g.some((b) => b.failures > 0),
    checks: g.reduce((n, b) => n + b.checks, 0),
  }))
  return { summary, groups }
}

function Spark({ m, groups }: { m: StatusMonitor; groups: ReturnType<typeof useSpark>["groups"] }) {
  const { t } = useLingui()
  const timed = m.kind === "http" || m.kind === "tcp"
  const top = Math.max(1, ...groups.map((g) => g.ms))
  const bars = groups.length > 0 ? groups : Array.from({ length: 24 }, () => ({ ms: 0, failed: false, checks: 0 }))
  return (
    <span
      className="flex h-6 items-end gap-px"
      title={timed ? t`Response time, last 24 hours` : t`Results, last 24 hours`}
      data-testid="status-monitor-metrics"
      aria-hidden
    >
      {bars.map((g, i) => (
        <span
          key={i}
          className={cn(
            "min-w-px flex-1 rounded-t-xs",
            g.checks === 0 ? "bg-muted" : g.failed ? "bg-bad/70" : timed ? "bg-ok/70" : "bg-ok/30",
            timed && g.checks > 0 && i !== bars.length - 1 && "opacity-70"
          )}
          style={{ height: g.checks === 0 ? 2 : timed ? Math.max(3, Math.round((24 * g.ms) / top)) : 24 }}
        />
      ))}
    </span>
  )
}

function useStateLabel() {
  const { t } = useLingui()
  const text = useStatusText()
  return (m: StatusMonitor) => {
    const key = m.paused ? "paused" : m.state
    return {
      key,
      tone: key === "up" ? ("success" as const) : key === "down" ? ("danger" as const) : ("muted" as const),
      label: key === "pending" ? t`Waiting` : text.monitorState[key],
    }
  }
}

function IncidentLine({ page, i }: { page: string; i: StatusIncident }) {
  const { t } = useLingui()
  const text = useStatusText()
  const title = i.title
  const state = i.published_at ? text.incident[i.state] : t`Draft`
  return (
    <Link
      to={incidentLink(page, i.id)}
      className="w-fit max-w-full truncate text-caption text-brand underline-offset-4 hover:underline"
      data-testid="status-monitor-incident"
    >
      <Trans>
        Incident: {title} · {state}
      </Trans>
    </Link>
  )
}

function Rules({ m, onEdit, canManage }: { m: StatusMonitor; onEdit: () => void; canManage: boolean }) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const goal = target(m)
  const http = m.http
  return (
    <section className="flex flex-col gap-2" data-testid="status-monitor-rules">
      <div className="flex items-center justify-between">
        <Overline>
          <Trans>Rules</Trans>
        </Overline>
        {canManage && (
          <Button variant="plain" size="bar" onClick={onEdit}>
            <Trans>Edit</Trans>
          </Button>
        )}
      </div>
      <PropertiesPanel label={t`Rules`} look="ruled" docked={false} className="w-full rounded-panel border">
        {goal && (
          <PropertyRow
            label={m.kind === "tcp" ? <Trans>Host</Trans> : <Trans>Address</Trans>}
            value={
              <span className="font-mono text-small" dir="ltr">
                {goal}
              </span>
            }
          />
        )}
        {m.kind === "heartbeat" && m.interval && (
          <PropertyRow label={<Trans>Expected every</Trans>} value={formatDuration(m.interval, i18n.locale)} />
        )}
        {m.kind === "heartbeat" && m.grace !== undefined && (
          <PropertyRow
            label={<Trans>Grace</Trans>}
            value={m.grace === 0 ? <Trans>None</Trans> : formatDuration(m.grace, i18n.locale)}
          />
        )}
        {(m.kind === "http" || m.kind === "tcp") && m.interval && (
          <PropertyRow label={<Trans>Check every</Trans>} value={formatDuration(m.interval, i18n.locale)} />
        )}
        {http && (
          <PropertyRow
            label={<Trans>Expected status</Trans>}
            value={`${http.expected_status_min}–${http.expected_status_max}`}
          />
        )}
        {m.timeout !== undefined && (m.kind === "http" || m.kind === "tcp") && (
          <PropertyRow label={<Trans>Timeout</Trans>} value={formatDuration(m.timeout, i18n.locale)} />
        )}
        <PropertyRow label={<Trans>Failures to go down</Trans>} value={m.failure_threshold} />
        <PropertyRow label={<Trans>Successes to recover</Trans>} value={m.recovery_threshold} />
        <PropertyRow label={<Trans>State while down</Trans>} value={text.component[m.failure_state]} />
        <PropertyRow label={<Trans>When it goes down</Trans>} value={text.onFailure[m.on_failure]} />
      </PropertiesPanel>
    </section>
  )
}

function Address({ m, onRotate, canManage }: { m: StatusMonitor; onRotate: () => void; canManage: boolean }) {
  const { i18n } = useLingui()
  const last = m.last_result_at ? formatRelative(m.last_result_at, i18n.locale) : null
  return (
    <section className="flex flex-col gap-2" data-testid="status-monitor-address">
      <Overline>{m.kind === "heartbeat" ? <Trans>Heartbeat address</Trans> : <Trans>Push address</Trans>}</Overline>
      <div className="flex flex-col gap-2 rounded-panel border border-hairline p-3.5">
        <code className="font-mono text-small break-all">{m.token_prefix ?? ""}••••••••••••</code>
        <p className="text-small text-faint">
          <Trans>
            The full address is shown only once, when you make it. Anyone who has it can report for this monitor.
          </Trans>
        </p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-caption text-faint">
            {last ? <Trans>Last result {last}</Trans> : <Trans>Nothing has arrived yet.</Trans>}
          </span>
          {canManage && (
            <Button variant="line" size="bar" onClick={onRotate}>
              <KeyRoundIcon />
              <Trans>Make new address</Trans>
            </Button>
          )}
        </div>
      </div>
    </section>
  )
}

function Pane({
  m,
  page,
  inbox,
  component,
  incident,
  onEdit,
  onIncident,
  onToken,
  layout,
}: {
  m: StatusMonitor
  page?: StatusPage
  inbox?: Inbox
  component?: StatusComponent
  incident?: StatusIncident
  onEdit: () => void
  onIncident: () => void
  onToken: (m: StatusMonitorWithToken, rotated: boolean) => void
  layout: (parts: { actions: React.ReactNode; body: React.ReactNode; aside: React.ReactNode }) => React.ReactNode
}) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const text = useStatusText()
  const stateOf = useStateLabel()
  const mut = useMonitorMutations(m.page_id)
  const navigate = useNavigate()
  const [confirm, dialog] = useConfirm()
  const s = stateOf(m)
  const name = m.name
  const every = m.interval ? formatDuration(m.interval, i18n.locale) : ""
  const down = m.state === "down" && !m.paused
  const since = formatShort(m.state_since, i18n.locale)
  const cname = component?.name ?? ""
  const downState = text.component[m.down_state ?? m.failure_state]
  const hasAddress = m.kind === "heartbeat" || m.kind === "push"
  const closed = !!incident && isClosed(incident)
  const pauseKey = keyLabel(MONITOR_KEYS.pause).join("")
  const editKey = keyLabel(MONITOR_KEYS.edit).join("")
  const incidentKey = keyLabel(MONITOR_KEYS.incident).join("")
  const removeKey = keyLabel(MONITOR_KEYS.remove).join("")

  const rotate = () =>
    confirm({
      title: <Trans>Make a new address for {name}?</Trans>,
      description: <Trans>The current address stops working at once. Update whatever calls it.</Trans>,
      confirm: <Trans>Make new address</Trans>,
      run: () => mut.rotate.mutate(m.id, { onSuccess: (r) => onToken(r, true) }),
    })
  const remove = () =>
    confirm({
      title: <Trans>Delete {name}?</Trans>,
      description: <Trans>Its checks are deleted. An incident it opened is resolved.</Trans>,
      confirm: <Trans>Delete monitor</Trans>,
      run: () =>
        mut.remove.mutate(m.id, {
          onSuccess: () => {
            toast(t`Monitor deleted`)
            navigate("/monitors", { replace: true })
          },
        }),
    })
  const pause = () => mut.update.mutate({ id: m.id, paused: !m.paused })
  useHotkeys(
    canManage
      ? {
          [MONITOR_KEYS.edit]: onEdit,
          [MONITOR_KEYS.pause]: pause,
          ...(!incident ? { [MONITOR_KEYS.incident]: onIncident } : {}),
          [MONITOR_KEYS.remove]: remove,
        }
      : {}
  )

  const actions = canManage && (
    <>
      <Button
        variant="plain"
        size="bar"
        onClick={onEdit}
        title={t`Edit (${editKey})`}
        data-testid="status-monitor-edit"
      >
        <Trans>Edit</Trans>
      </Button>
      <Button
        variant="plain"
        size="bar"
        disabled={mut.update.isPending}
        onClick={pause}
        title={(m.paused ? t`Resume` : t`Pause`) + ` (${pauseKey})`}
        data-testid="status-monitor-pause"
      >
        {m.paused ? <PlayIcon /> : <PauseIcon />}
        {m.paused ? <Trans>Resume</Trans> : <Trans>Pause</Trans>}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="plain" size="icon-bar" aria-label={t`More for ${name}`} />}
          data-testid="status-monitor-menu"
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {!incident && (
            <DropdownMenuItem onClick={onIncident} title={t`Open an incident (${incidentKey})`}>
              <TriangleAlertIcon />
              <Trans>Open an incident</Trans>
            </DropdownMenuItem>
          )}
          {hasAddress && (
            <DropdownMenuItem onClick={rotate}>
              <KeyRoundIcon />
              <Trans>Make new address</Trans>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={remove} title={t`Delete (${removeKey})`}>
            <Trash2Icon />
            <Trans>Delete</Trans>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
  const heading = (
    <DetailHead
      product={page && { name: inbox?.name ?? page.name, color: inbox?.branding.color }}
      title={name}
      meta={
        <>
          {page && <span aria-hidden>·</span>}
          <span>{cname}</span>
          <span aria-hidden>·</span>
          <span>{text.monitorKind[m.kind]}</span>
          {every && m.kind !== "push" && (
            <>
              <span aria-hidden>·</span>
              <span>{every}</span>
            </>
          )}
          <Pill tone={s.tone}>{s.label}</Pill>
        </>
      }
    />
  )
  const body = (
    <>
      <ErrorLine error={mut.update.error ?? mut.remove.error ?? mut.rotate.error} />
      {down && (
        <Notice tone="danger" data-testid="status-monitor-down">
          <div className="flex flex-col">
            <span className="font-medium text-bad">
              <Trans>Down since {since}</Trans>
            </span>
            {m.last_message && <span>{m.last_message}</span>}
            <span className="text-small text-muted-foreground">
              <Trans>
                Sets {cname} to {downState} while it is down
              </Trans>
            </span>
          </div>
          {incident ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
              <IncidentLine page={m.page_id} i={incident} />
              <Button variant="line" size="bar" render={<Link to={incidentLink(m.page_id, incident.id)} />}>
                <Trans>Open incident</Trans>
              </Button>
            </div>
          ) : (
            canManage && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3">
                <span className="min-w-48 flex-1 text-small text-muted-foreground">
                  <Trans>Customers cannot see this yet. Tell them with an incident.</Trans>
                </span>
                <Button variant="ink" size="bar" onClick={onIncident}>
                  <Trans>Open an incident</Trans>
                </Button>
              </div>
            )
          )}
        </Notice>
      )}
      {!down && !m.paused && m.state === "up" && incident && !closed && (
        <Notice tone="ok">
          <span className="flex flex-wrap items-center gap-3">
            <span className="flex min-w-48 flex-1 flex-col">
              <span className="font-medium text-ok">
                <Trans>Up again</Trans>
              </span>
              <span className="text-small text-muted-foreground">
                <Trans>An incident is still open. Post the all-clear.</Trans>
              </span>
            </span>
            <Button variant="line" size="bar" render={<Link to={incidentLink(m.page_id, incident.id)} />}>
              <Trans>Open incident</Trans>
            </Button>
          </span>
        </Notice>
      )}
      {m.paused && (
        <Notice>
          <Trans>Paused. Results are ignored and the component goes back to how you set it.</Trans>
        </Notice>
      )}
      <ResponseChart pageId={m.page_id} monitorId={m.id} kind={m.kind} />
      {hasAddress && <Address m={m} onRotate={rotate} canManage={canManage} />}
      <Rules m={m} onEdit={onEdit} canManage={canManage} />
      <MonitorChecks monitor={m} />
    </>
  )
  return (
    <>
      {layout({
        actions,
        body: (
          <div className="flex flex-col gap-4" data-testid="status-monitor-pane">
            {heading}
            {body}
          </div>
        ),
        aside: <MonitorInfo m={m} page={page} component={component} incident={incident} />,
      })}
      {dialog}
    </>
  )
}

function MonitorInfo({
  m,
  page,
  component,
  incident,
}: {
  m: StatusMonitor
  page?: StatusPage
  component?: StatusComponent
  incident?: StatusIncident
}) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const stateOf = useStateLabel()
  const percent = usePercent()
  const summary = useMonitorSummary(m.page_id, m.id, "24h").data
  const s = stateOf(m)
  const tone = { success: "ok", danger: "bad", muted: undefined } as const
  return (
    <>
      <PropertyGroup title={t`Monitor`}>
        <PropertyRow label={t`State`} value={s.label} tone={tone[s.tone]} />
        <PropertyRow label={t`Since`} value={formatShort(m.state_since, i18n.locale)} />
        <PropertyRow label={t`Kind`} value={text.monitorKind[m.kind]} />
        {summary?.uptime !== undefined && <PropertyRow label={t`Uptime, 24 hours`} value={percent(summary.uptime)} />}
        {m.last_result_at && (
          <PropertyRow label={t`Last result`} value={formatRelative(m.last_result_at, i18n.locale)} />
        )}
      </PropertyGroup>
      <PropertyGroup title={t`Status page`}>
        {page && <PropertyRow label={t`Page`} value={page.name} to={statusLink(page.id)} />}
        <PropertyRow label={t`Component`} value={component?.name ?? "–"} />
        <PropertyRow label={t`State while down`} value={text.component[m.failure_state]} />
        {incident && (
          <PropertyRow label={t`Incident`} value={incident.title} to={incidentLink(m.page_id, incident.id)} />
        )}
      </PropertyGroup>
    </>
  )
}

const STATE_DOT = { success: "bg-ok", danger: "bg-bad", muted: "bg-muted-foreground" }

function MonitorRow({
  m,
  check,
  page,
  inbox,
  component,
  incident,
  cursor,
  canManage,
  onIncident,
}: {
  m: StatusMonitor
  check?: RowCheck
  page?: StatusPage
  inbox?: Inbox
  component?: StatusComponent
  incident?: StatusIncident
  cursor: boolean
  canManage: boolean
  onIncident: () => void
}) {
  const { t, i18n } = useLingui()
  const percent = usePercent()
  const stateOf = useStateLabel()
  const text = useStatusText()
  const { summary, groups } = useSpark(m)
  const s = stateOf(m)
  const days = certDays(m)
  const warnDays = Math.max(m.http?.cert_warn_days ?? 0, 14)
  const expires = m.cert_expires_at ? formatDate(m.cert_expires_at, i18n.locale) : null
  const every = m.interval ? formatDuration(m.interval, i18n.locale) : ""
  const down = m.state === "down" && !m.paused
  const cert = expires && days !== null && days <= warnDays
  return (
    <ListRow
      to={monitorLink(m.id)}
      rowId={m.id}
      cursor={cursor}
      check={check}
      testId="status-monitor"
      icon={<span aria-hidden className={cn("size-2 rounded-full", STATE_DOT[s.tone])} />}
      title={
        <span data-testid="status-monitor-open" title={m.name}>
          {m.name}
        </span>
      }
      secondary={
        down && m.last_message ? (
          <span className="text-bad">{m.last_message}</span>
        ) : cert ? (
          <span className={days < 0 ? "text-bad" : "text-warn"} data-testid="status-monitor-cert">
            {days < 0 ? <Trans>Certificate expired {expires}</Trans> : <Trans>Certificate expires {expires}</Trans>}
          </span>
        ) : (
          <>
            {inbox?.name ?? page?.name}
            {" · "}
            {component?.name ?? "–"}
            {" · "}
            {text.monitorKind[m.kind]}
            {every && m.kind !== "push" ? ` · ${every}` : ""}
          </>
        )
      }
      labels={
        <>
          {incident && (
            <span className="max-w-48 truncate text-caption text-warn" data-testid="status-monitor-incident">
              {incident.title}
            </span>
          )}
          <span className="w-28 shrink-0">
            <Spark m={m} groups={groups} />
          </span>
          <span className="w-12 shrink-0 text-end text-caption text-muted-foreground tabular-nums">
            {summary?.uptime === undefined ? "–" : percent(summary.uptime)}
          </span>
        </>
      }
      meta={
        <Pill tone={s.tone} data-testid="status-monitor-state">
          {s.label}
        </Pill>
      }
      action={
        down &&
        !incident &&
        canManage && (
          <Button
            variant="plain"
            size="icon-bar"
            onClick={onIncident}
            aria-label={t`Open an incident`}
            title={t`Open an incident`}
            data-testid="status-monitor-open-incident"
          >
            <TriangleAlertIcon aria-hidden />
          </Button>
        )
      }
    />
  )
}

type Group = "down" | "up" | "paused" | "pending"
const GROUPS: Group[] = ["down", "up", "paused", "pending"]

function groupOf(m: StatusMonitor): Group {
  if (m.paused) return "paused"
  if (m.state === "down") return "down"
  if (m.state === "up") return "up"
  return "pending"
}

export function MonitorsPage() {
  const { t, i18n } = useLingui()
  const navigate = useNavigate()
  const { monitorId = "" } = useParams()
  const { canManage } = useSession()
  const link = useScopedLink()
  const { items: pages, pages: pagesQuery, inboxOf } = useStatusScope()
  const ids = pages.map((p) => p.id)
  const monitors = usePagesMonitors(ids)
  const components = usePagesComponents(ids)
  const open = usePagesIncidents(ids, true)
  const byComponent = new Map(components.map((c) => [c.id, c]))
  const byPage = new Map(pages.map((p) => [p.id, p]))
  const now = useNow(60_000)
  const [filter, setFilter] = useState<Filter>("all")
  const [filterOpen, setFilterOpen] = useState(false)
  const [closed, toggleGroup] = useClosedGroups()
  const [form, setForm] = useState<{ edit?: StatusMonitor } | null>(null)
  const [token, setToken] = useState<{ monitor: StatusMonitorWithToken; rotated: boolean } | null>(null)
  const [incidentFor, setIncidentFor] = useState<{ monitor: StatusMonitor; prefill: IncidentPrefill } | null>(null)
  const items = [...monitors.data]
    .filter((m) => byPage.has(m.page_id))
    .sort(
      (a, b) =>
        Number(b.state === "down" && !b.paused) - Number(a.state === "down" && !a.paused) ||
        ids.indexOf(a.page_id) - ids.indexOf(b.page_id) ||
        a.created_at.localeCompare(b.created_at)
    )
  const counts = Object.fromEntries(
    FILTERS.map((f) => [f, items.filter((m) => filterOf(m).includes(f)).length])
  ) as Record<Filter, number>
  const matching = items.filter((m) => filterOf(m).includes(filter))
  const groups = GROUPS.map((g) => ({ key: g, rows: matching.filter((m) => groupOf(m) === g) })).filter(
    (g) => g.rows.length > 0
  )
  const grouped = groups.length > 1
  const rows = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const selected = monitors.data.find((m) => m.id === monitorId)
  const selection = useSelection(canManage ? rows.map((m) => m.id) : [], `${filter}|${ids.join(",")}`)
  const each = useStatusEach()
  const pageOf = (id: string) => items.find((m) => m.id === id)?.page_id ?? ""
  const listRef = useRef<HTMLDivElement>(null)
  const openIncidents = open.data.filter((i) => !isClosed(i))
  const incidentOf = (m: StatusMonitor) =>
    openIncidents.find((i) => i.id === m.incident_id) ??
    openIncidents.find((i) => i.kind === "incident" && i.components.some((c) => c.component_id === m.component_id))
  const loading = pagesQuery.isPending || (pages.length > 0 && (monitors.isPending || open.isPending))
  const busy = !!form || !!incidentFor
  const listing = !monitorId
  const { cursorId } = useListCursor(
    rows,
    null,
    (id) => navigate(monitorLink(id)),
    listing && !busy,
    listRef,
    true,
    true
  )
  const step = (by: number) => {
    const at = selected ? rows.findIndex((m) => m.id === selected.id) : -1
    const next = rows[Math.min(rows.length - 1, Math.max(0, at + by))]
    if (next) navigate(monitorLink(next.id), { replace: true })
  }
  useHotkeys(
    monitorId
      ? {
          [MONITOR_KEYS.previous]: () => step(-1),
          [MONITOR_KEYS.next]: () => step(1),
          Escape: () => navigate(link("/monitors")),
        }
      : {
          [MONITOR_KEYS.all]: () => setFilter("all"),
          [MONITOR_KEYS.down]: () => setFilter("down"),
          [MONITOR_KEYS.up]: () => setFilter("up"),
          [MONITOR_KEYS.paused]: () => setFilter("paused"),
          ...(canManage && pages.length > 0 ? { [MONITOR_KEYS.add]: () => setForm({}) } : {}),
          ...(canManage ? { [SHORTCUTS.select]: () => cursorId && selection.toggle(cursorId) } : {}),
        },
    !busy
  )

  const prefill = (m: StatusMonitor): IncidentPrefill => {
    const comp = byComponent.get(m.component_id)?.name ?? m.name
    const state = m.down_state ?? m.failure_state
    const impact: StatusIncidentImpact =
      state === "degraded" ? "minor" : state === "partial_outage" ? "major" : "critical"
    const monitor = m.name
    const at = formatShort(m.state === "down" ? m.state_since : new Date(now).toISOString(), i18n.locale)
    return {
      title: t`${comp} is not working`,
      impact,
      components: { [m.component_id]: state },
      message: t`Our monitor ${monitor} has seen a problem since ${at}. We are looking into it.`,
    }
  }
  const startIncident = (m: StatusMonitor) => {
    setForm(null)
    setIncidentFor({ monitor: m, prefill: prefill(m) })
  }

  const names: Record<Filter, string> = { all: t`All`, down: t`Down`, up: t`Up`, paused: t`Paused` }
  const groupNames: Record<Group, string> = { ...names, pending: t`Waiting` }
  const fmt = new Intl.NumberFormat(i18n.locale)

  const forms = (
    <>
      {form && (
        <MonitorForm
          key={form.edit?.id ?? "new"}
          pages={pages}
          pageId={selected?.page_id}
          edit={form.edit}
          className="mt-0"
          onClose={() => setForm(null)}
          onCreated={(monitor) => {
            setForm(null)
            if (monitor.url) setToken({ monitor, rotated: false })
          }}
        />
      )}
      {incidentFor && (
        <IncidentForm
          pages={pages}
          pageId={incidentFor.monitor.page_id}
          kind="incident"
          prefill={incidentFor.prefill}
          className="mt-0"
          onClose={() => setIncidentFor(null)}
          onDone={() => {
            setIncidentFor(null)
            toast(t`Incident opened`)
          }}
        />
      )}
    </>
  )
  const tokenDialog = token && (
    <MonitorTokenDialog monitor={token.monitor} rotated={token.rotated} onClose={() => setToken(null)} />
  )

  if (monitorId) {
    const back = { label: t`Monitors`, to: link("/monitors") }
    if (!selected)
      return (
        <StatusDetail back={back} title={t`Monitor`} testId="status-monitors">
          {loading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-8 w-60" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <EmptyView
              title={<Trans>This monitor no longer exists or you cannot see it.</Trans>}
              text={<ErrorLine error={pagesQuery.error ?? monitors.error} />}
            />
          )}
        </StatusDetail>
      )
    return (
      <>
        <Pane
          key={selected.id}
          m={selected}
          page={byPage.get(selected.page_id)}
          inbox={inboxOf(byPage.get(selected.page_id))}
          component={byComponent.get(selected.component_id)}
          incident={incidentOf(selected)}
          onEdit={() => {
            setIncidentFor(null)
            setForm({ edit: selected })
          }}
          onIncident={() => startIncident(selected)}
          onToken={(monitor, rotated) => setToken({ monitor, rotated })}
          layout={({ actions, body, aside }) => (
            <StatusDetail back={back} title={selected.name} actions={actions} aside={aside} testId="status-monitors">
              <div className="@container flex flex-col gap-4">
                {forms}
                {body}
              </div>
            </StatusDetail>
          )}
        />
        {tokenDialog}
      </>
    )
  }

  const chips: ActiveFilter[] =
    filter === "all" ? [] : [{ key: "state", label: t`State`, value: names[filter], onRemove: () => setFilter("all") }]
  return (
    <StatusShell
      view="monitors"
      testId="status-monitors"
      scrollRef={listRef}
      chips={chips}
      filter={
        pages.length > 0 && (
          <FilterButton
            look="icon"
            panel="form"
            open={filterOpen}
            onOpenChange={setFilterOpen}
            active={chips.length}
            shortcut="F"
          >
            <div className="flex flex-col gap-2.5" data-testid="monitors-filters">
              <FilterField label={<Trans>State</Trans>}>
                {(id) => (
                  <NativeSelect
                    id={id}
                    size="sm"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value as Filter)}
                    className="w-36"
                    data-testid="monitors-state"
                  >
                    {FILTERS.map((f) => (
                      <NativeSelectOption key={f} value={f}>
                        {`${names[f]} · ${fmt.format(counts[f])}`}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FilterField>
            </div>
          </FilterButton>
        )
      }
      primary={
        canManage && pages.length > 0 && !form
          ? {
              label: t`New monitor`,
              onClick: () => {
                setIncidentFor(null)
                setForm({})
              },
              testId: "status-add-monitor",
            }
          : undefined
      }
    >
      {(form || incidentFor) && <div className="flex flex-col gap-3 px-4 pt-3 phone:px-3">{forms}</div>}
      <ErrorLine error={pagesQuery.error ?? monitors.error} className="px-4 pt-3 phone:px-3" />
      {loading ? (
        <div aria-busy>
          <ListSkeleton rows={4} />
        </div>
      ) : pages.length === 0 ? (
        <EmptyView
          title={<Trans>No status page yet</Trans>}
          text={<Trans>Monitors set the state of a status page component. Create a status page first.</Trans>}
          action={
            canManage && (
              <Button variant="line" size="bar" render={<Link to={link("/status")} />}>
                <Trans>Status pages</Trans>
              </Button>
            )
          }
        />
      ) : groups.length === 0 ? (
        <EmptyView
          look="hero"
          icon={<ActivityIcon aria-hidden className="size-6.5 text-faint" />}
          testId="status-monitors-empty"
          title={items.length === 0 ? <Trans>No monitors yet</Trans> : <Trans>No monitor matches this filter.</Trans>}
          text={
            items.length === 0 && (
              <Trans>Add one to let a check, a job or your monitoring set a component’s state.</Trans>
            )
          }
        />
      ) : (
        <>
          {canManage && (
            <SelectAllRow selection={selection} total={rows.length} label={t`Select all`}>
              <Trans>Select all</Trans>
            </SelectAllRow>
          )}
          <ul className="m-0 flex list-none flex-col p-0" aria-label={t`Monitors`} data-testid="status-monitor-list">
            {groups.map((g) => (
              <li key={g.key} className="flex flex-col" data-testid="list-group">
                {grouped && (
                  <GroupHeader
                    name={groupNames[g.key]}
                    count={g.rows.length}
                    icon={
                      <span
                        aria-hidden
                        className={cn(
                          "size-2 rounded-full",
                          g.key === "down" ? STATE_DOT.danger : g.key === "up" ? STATE_DOT.success : STATE_DOT.muted
                        )}
                      />
                    }
                    open={!closed.has(g.key)}
                    onToggle={() => toggleGroup(g.key)}
                    testId={`group-${g.key}`}
                  />
                )}
                {!(grouped && closed.has(g.key)) && (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {g.rows.map((m) => {
                      const page = byPage.get(m.page_id)
                      return (
                        <MonitorRow
                          key={m.id}
                          m={m}
                          page={page}
                          inbox={inboxOf(page)}
                          component={byComponent.get(m.component_id)}
                          incident={incidentOf(m)}
                          cursor={m.id === cursorId}
                          check={
                            canManage
                              ? {
                                  checked: selection.has(m.id),
                                  selecting: selection.selecting || selection.count > 0,
                                  name: m.name,
                                  onToggle: (range) => selection.toggle(m.id, range),
                                }
                              : undefined
                          }
                          canManage={canManage}
                          onIncident={() => startIncident(m)}
                        />
                      )
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {tokenDialog}
      {canManage && (
        <EachBulkBar
          selection={selection}
          name={(id) => items.find((m) => m.id === id)?.name ?? id}
          placement="sticky"
          actions={[
            {
              key: "pause",
              label: <Trans>Pause</Trans>,
              title: t`Pause the selected monitors`,
              icon: <PauseIcon aria-hidden />,
              run: (id) => each.setPaused(pageOf(id), id, true),
              after: each.refresh,
            },
            {
              key: "resume",
              label: <Trans>Resume</Trans>,
              title: t`Resume the selected monitors`,
              icon: <PlayIcon aria-hidden />,
              run: (id) => each.setPaused(pageOf(id), id, false),
              after: each.refresh,
            },
            {
              key: "delete",
              label: <Trans>Delete</Trans>,
              title: t`Delete the selected monitors (Del)`,
              icon: <Trash2Icon aria-hidden />,
              bad: true,
              deletes: true,
              hotkey: "Delete",
              confirm: {
                title: <Trans>Delete the selected monitors ({selection.count})?</Trans>,
                description: <Trans>Their checks are deleted. An incident a monitor opened is resolved.</Trans>,
                confirm: <Trans>Delete monitors</Trans>,
              },
              run: (id) => each.removeMonitor(pageOf(id), id),
              after: each.refresh,
            },
          ]}
        />
      )}
    </StatusShell>
  )
}
