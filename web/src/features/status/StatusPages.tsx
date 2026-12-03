import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ActivityIcon, ArrowUpRightIcon, EyeIcon, GlobeIcon, TriangleAlertIcon } from "lucide-react"
import { useRef, useState } from "react"
import { Link, useNavigate, useSearchParams } from "react-router"

import { ErrorLine, Notice, useConfirm } from "@/components/common"
import { DetailLayout } from "@/components/common/DetailLayout"
import { EmptyView } from "@/components/common/EmptyView"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { ListRow } from "@/components/common/ListRow"
import { MoreMenu } from "@/components/common/MoreMenu"
import { PropertiesPanel, PropertyGroup, PropertyNote, PropertyRow } from "@/components/common/PropertiesPanel"
import { STATUS_KEYS } from "@/components/common/ShortcutSheet"
import { formatShort } from "@/components/common/text"
import { PageHeader } from "@/components/shell/PageHeader"
import { ToneChip, type Tone } from "@/components/common/ToneChip"
import { ViewTabs } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useListCursor } from "@/features/inbox/listCursor"
import { Overline } from "@/components/common/Overline"
import { ComponentsTab } from "@/features/status/ComponentsTab"
import { CreatePageForm } from "@/features/status/CreatePageForm"
import { PreviewDialog } from "@/features/status/PreviewDialog"
import {
  incidentLink,
  monitorLink,
  statusLink,
  usePagesIncidents,
  usePatchStatusPage,
  usePublicStatus,
  useStatusComponents,
  useStatusGroups,
  useStatusMonitors,
} from "@/features/status/queries"
import { useStatusScope } from "@/features/status/scope"
import { SettingsTab } from "@/features/status/SettingsTab"
import { StatusShell, useScopedLink } from "@/features/status/StatusFrame"
import { SubscribersTab } from "@/features/status/SubscribersTab"
import { isClosed, StateDot, useStatusText } from "@/features/status/text"
import { UptimeBars, usePercent } from "@/features/status/UptimeBars"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { StatusComponentStateValue, StatusIncident, StatusPage } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { isSupport } from "@/lib/workspace"

const TABS = ["overview", "components", "subscribers", "settings"] as const
type Tab = (typeof TABS)[number]

function hostOf(url: string) {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "")
}

const card = "overflow-hidden rounded-panel border border-hairline"
const stateTone: Record<StatusComponentStateValue, Tone> = {
  operational: "ok",
  degraded: "warn",
  partial_outage: "warn",
  major_outage: "bad",
  maintenance: "info",
}

function StatePill({ state, className }: { state: StatusComponentStateValue; className?: string }) {
  const text = useStatusText()
  return (
    <ToneChip tone={stateTone[state]} className={className}>
      {text.component[state]}
    </ToneChip>
  )
}

function ComponentRow({
  p,
  name,
  state,
  uptime,
  flat,
}: {
  p: StatusPage
  name: string
  state: StatusComponentStateValue
  uptime?: { uptime?: number; days?: Parameters<typeof UptimeBars>[0]["days"] }
  flat?: boolean
}) {
  const percent = usePercent()
  return (
    <li
      className={cn(
        "grid grid-cols-status-row items-center gap-x-3.5 gap-y-1.5 border-t py-2.5 text-small @max-3xl:grid-cols-fill-auto",
        flat ? "border-line-soft px-1" : "px-4 first:border-t-0"
      )}
    >
      <span className="truncate font-semibold" title={name}>
        {name}
      </span>
      {uptime?.days && uptime.days.length > 0 ? (
        <UptimeBars
          days={uptime.days}
          count={p.history_days}
          className="h-7 gap-0.5 @max-3xl:order-last @max-3xl:col-span-2 @max-3xl:h-5.5"
        />
      ) : (
        <span className="flex h-7 gap-0.5 @max-3xl:order-last @max-3xl:col-span-2 @max-3xl:h-5.5" aria-hidden>
          {Array.from({ length: 45 }, (_, n) => (
            <span key={n} className="flex-1 rounded-mark bg-muted" />
          ))}
        </span>
      )}
      <span className="text-end font-semibold tabular-nums @max-3xl:hidden">
        {p.show_uptime && uptime?.uptime !== undefined ? percent(uptime.uptime) : ""}
      </span>
      <span className="flex justify-end @max-3xl:order-2">
        <StatePill state={state} />
      </span>
    </li>
  )
}

function ComponentsCard({ p, flat }: { p: StatusPage; flat?: boolean }) {
  const text = useStatusText()
  const components = useStatusComponents(p.id)
  const pub = usePublicStatus(p)
  const uptime = new Map((pub.data?.components ?? []).map((c) => [c.id, c]))
  const groups = useStatusGroups(p.id).data ?? []
  const order = new Map(groups.map((g, n) => [g.id, n]))
  const rank = (c: { group_id?: string }) => (c.group_id ? (order.get(c.group_id) ?? groups.length) : groups.length + 1)
  const items = (components.data ?? [])
    .filter((c) => !c.hidden)
    .sort((a, b) => rank(a) - rank(b) || a.position - b.position)
  const sections: { key: string; name?: string; rows: typeof items }[] = []
  for (const c of items) {
    const key = c.group_id && order.has(c.group_id) ? c.group_id : ""
    const last = sections[sections.length - 1]
    if (last && last.key === key) last.rows.push(c)
    else sections.push({ key, name: groups.find((g) => g.id === key)?.name, rows: [c] })
  }
  const legend: StatusComponentStateValue[] = ["operational", "degraded", "major_outage", "maintenance"]
  const pad = flat ? "px-1" : "px-4"
  return (
    <section className={flat ? "flex flex-col" : card} data-testid="status-components-card">
      <div className={cn("flex flex-wrap items-start gap-x-3 gap-y-1 pt-3.5 pb-2", pad)}>
        <div className="flex min-w-0 flex-1 flex-col leading-snug">
          <Link
            to={statusLink(p.id, "components")}
            className="w-fit rounded-sm font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Trans>Components</Trans>
          </Link>
        </div>
      </div>
      {components.isPending ? (
        <div className="flex flex-col gap-2 p-4" aria-busy="true">
          <Skeleton className="h-12 w-full rounded-panel" />
          <Skeleton className="h-12 w-full rounded-panel" />
          <Skeleton className="h-12 w-full rounded-panel" />
        </div>
      ) : items.length === 0 ? (
        <p className={cn("py-6 text-faint", flat ? "border-t border-line-soft px-1" : "px-4 text-center")}>
          <Trans>
            No components yet. Add the parts of your product that customers depend on, in the Components tab.
          </Trans>
        </p>
      ) : (
        <>
          <div className={cn("flex flex-wrap gap-x-3 gap-y-1 pb-3 text-caption text-faint", pad)} aria-hidden>
            {legend.map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5">
                <StateDot state={s} className="size-2.5 rounded-mark" />
                {text.component[s]}
              </span>
            ))}
          </div>
          {sections.map((s) => (
            <div key={s.key || "none"} className={flat ? undefined : "border-t"}>
              {s.name && <Overline className={cn("pt-2.5 pb-1", pad)}>{s.name}</Overline>}
              <ul>
                {s.rows.map((c) => (
                  <ComponentRow key={c.id} p={p} name={c.name} state={c.state} uptime={uptime.get(c.id)} flat={flat} />
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  )
}

const MONITOR_ROWS = 6

function OpenIncidentRow({ p, i }: { p: StatusPage; i: StatusIncident }) {
  const { i18n } = useLingui()
  const text = useStatusText()
  const draft = !i.published_at
  const maintenance = i.kind === "maintenance"
  const since = formatShort(i.started_at ?? i.published_at ?? i.created_at, i18n.locale)
  const state = text.incident[i.state]
  return (
    <ListRow
      to={incidentLink(p.id, i.id)}
      testId="status-incident-row"
      icon={
        <span
          aria-hidden
          className={cn(
            "size-1.75 rounded-full",
            maintenance ? "bg-info" : i.impact === "minor" ? "bg-warn" : "bg-bad"
          )}
        />
      }
      title={i.title}
      secondary={
        <>
          {maintenance ? text.kind.maintenance : text.impact[i.impact]}
          {" · "}
          <Trans>
            {state} since {since}
          </Trans>
          {draft && (
            <>
              {" · "}
              <Trans>not posted yet</Trans>
            </>
          )}
        </>
      }
      meta={
        <span className="font-medium text-brand">
          {draft ? <Trans>Review and post</Trans> : maintenance ? <Trans>Open</Trans> : <Trans>Post update</Trans>}
        </span>
      }
    />
  )
}

function PageInfo({ p, incidents }: { p: StatusPage; incidents: StatusIncident[] }) {
  const { t, i18n } = useLingui()
  const link = useScopedLink()
  const fmt = new Intl.NumberFormat(i18n.locale)
  const subs = p.email_subscribers
  const past = incidents
    .filter((i) => i.kind === "incident" && !!i.published_at)
    .sort((a, b) => (b.started_at ?? b.created_at).localeCompare(a.started_at ?? a.created_at))
  const last = past[0]
  return (
    <PropertyGroup title={t`Page`} testId="status-facts">
      <PropertyRow label={t`Address`} value={<span dir="ltr">{hostOf(p.url)}</span>} />
      <PropertyRow
        label={t`Visibility`}
        value={<span data-testid="status-published">{p.published ? t`Published` : t`Unpublished`}</span>}
        tone={p.published ? "ok" : undefined}
      />
      <PropertyRow
        label={t`Subscribers`}
        value={subs.enabled ? fmt.format(subs.counts.subscribed) : t`Off`}
        to={statusLink(p.id, "subscribers")}
      />
      <PropertyRow
        label={t`Last incident`}
        value={
          !last
            ? t`None yet`
            : !last.resolved_at
              ? t`Now`
              : formatShort(last.started_at ?? last.created_at, i18n.locale)
        }
        tone={last && !last.resolved_at ? "warn" : undefined}
        to={link("/incidents")}
      />
    </PropertyGroup>
  )
}

function MonitorsInfo({ p }: { p: StatusPage }) {
  const { t } = useLingui()
  const text = useStatusText()
  const link = useScopedLink()
  const monitors = useStatusMonitors(p.id).data ?? []
  const shown = [...monitors]
    .sort((a, b) => Number(b.state === "down" && !b.paused) - Number(a.state === "down" && !a.paused))
    .slice(0, MONITOR_ROWS)
  return (
    <PropertyGroup
      title={t`Monitors`}
      action={
        <Button variant="plain" size="xs" render={<Link to={link("/monitors")} />}>
          <Trans>All</Trans>
        </Button>
      }
      testId="status-monitors-card"
    >
      {shown.length === 0 ? (
        <PropertyNote>
          <Trans>No monitor watches this page yet</Trans>
        </PropertyNote>
      ) : (
        shown.map((m) => (
          <PropertyRow
            key={m.id}
            label={m.name}
            value={text.monitorState[m.paused ? "paused" : m.state]}
            tone={m.paused ? undefined : m.state === "down" ? "bad" : m.state === "up" ? "ok" : undefined}
            to={monitorLink(m.id)}
          />
        ))
      )}
    </PropertyGroup>
  )
}

function ComingUpInfo({ p, planned }: { p: StatusPage; planned: StatusIncident[] }) {
  const { t, i18n } = useLingui()
  return (
    <PropertyGroup title={t`Coming up`} testId="status-coming-up">
      {planned.length === 0 ? (
        <PropertyNote>
          <Trans>No maintenance is planned.</Trans>
        </PropertyNote>
      ) : (
        planned.map((i) => (
          <PropertyRow
            key={i.id}
            label={i.title}
            value={formatShort(i.scheduled_start ?? i.created_at, i18n.locale)}
            to={incidentLink(p.id, i.id)}
          />
        ))
      )}
    </PropertyGroup>
  )
}

function FlatOverview({ p }: { p: StatusPage }) {
  const { t } = useLingui()
  const text = useStatusText()
  const link = useScopedLink()
  const incidents = usePagesIncidents([p.id], false)
  const monitors = useStatusMonitors(p.id).data
  const open = incidents.data.filter((i) => !isClosed(i) && i.state !== "scheduled")
  const headline =
    p.state === "operational"
      ? t`All systems operational`
      : p.state === "degraded" || p.state === "partial_outage"
        ? t`Partly degraded`
        : text.component[p.state]
  const watching = monitors?.length ?? 0
  const unposted = open.some((i) => !i.published_at)
  const monitorText =
    watching > 0 ? (
      <Plural value={watching} one="Watched by # monitor" other="Watched by # monitors" />
    ) : (
      <Trans>No monitor watches this page yet</Trans>
    )
  return (
    <div className="flex flex-col gap-6" data-testid="status-overview">
      {open.length > 0 ? (
        <Notice
          size="sm"
          tone={open.some((i) => i.kind === "incident" && i.impact !== "minor") ? "danger" : "warning"}
          icon={TriangleAlertIcon}
          role="status"
        >
          <span>
            <b className="font-medium text-foreground" data-testid="status-overall">
              {open.length === 1 ? t`Incident in progress` : t`Open incidents`}
            </b>
            <span className="text-muted-foreground">
              {unposted && (
                <>
                  {" · "}
                  <Trans>not posted yet</Trans>
                </>
              )}
              {" · "}
              {monitorText}
            </span>
          </span>
        </Notice>
      ) : (
        <div className="flex items-center gap-3 border-b border-hairline px-1 pb-3" role="status">
          <StateDot state={p.state} className="size-2.5" />
          <span className="min-w-0 flex-1 text-small">
            <b className="font-medium text-foreground" data-testid="status-overall">
              {headline}
            </b>
            <span className="text-muted-foreground">
              {" · "}
              {monitorText}
            </span>
          </span>
        </div>
      )}
      {open.length > 0 && (
        <section className="flex flex-col">
          <div className="flex items-center gap-2 pb-2">
            <h2 className="m-0 min-w-0 flex-1 text-section font-medium">
              <Trans>Open incidents</Trans>
            </h2>
            <Button variant="plain" size="bar" render={<Link to={link("/incidents")} />}>
              <Trans>All incidents</Trans>
            </Button>
          </div>
          <ul className="m-0 flex list-none flex-col border-t border-hairline p-0">
            {open.map((i) => (
              <OpenIncidentRow key={i.id} p={p} i={i} />
            ))}
          </ul>
        </section>
      )}
      <ComponentsCard p={p} flat />
    </div>
  )
}

function OverviewAside({ p }: { p: StatusPage }) {
  const { t } = useLingui()
  const incidents = usePagesIncidents([p.id], false)
  const planned = incidents.data.filter((i) => !isClosed(i) && i.state === "scheduled")
  return (
    <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
      <PageInfo p={p} incidents={incidents.data} />
      <MonitorsInfo p={p} />
      <ComingUpInfo p={p} planned={planned} />
    </PropertiesPanel>
  )
}

function PagesList({
  items,
  active,
  scroller,
}: {
  items: StatusPage[]
  active: boolean
  scroller: React.RefObject<HTMLDivElement | null>
}) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const text = useStatusText()
  const { cursorId } = useListCursor(items, null, (id) => navigate(statusLink(id)), active, scroller, true, true)
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label={t`Status pages`} data-testid="list">
      {items.map((p) => {
        return (
          <ListRow
            key={p.id}
            to={statusLink(p.id)}
            rowId={p.id}
            cursor={p.id === cursorId}
            label={t`Open ${p.name}`}
            testId="status-home-page"
            icon={<ActivityIcon aria-hidden className="size-4 text-muted-foreground" />}
            title={p.name}
            secondary={<span dir="ltr">{hostOf(p.url)}</span>}
            labels={
              <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
                <StateDot state={p.state} />
                {text.component[p.state]}
              </span>
            }
            meta={
              <span className={p.published ? "text-ok" : undefined}>
                {p.published ? <Trans>Published</Trans> : <Trans>Unpublished</Trans>}
              </span>
            }
          />
        )
      })}
    </ul>
  )
}

export function StatusHome() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { canManage } = useSession()
  const link = useScopedLink()
  const { items, pages, inboxes } = useStatusScope()
  const withPage = new Set(items.map((p) => p.inbox_id))
  const missing = canManage ? inboxes.filter((i) => isSupport(i) && !withPage.has(i.id)) : []
  const [creating, setCreating] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [confirm, confirmDialog] = useConfirm()
  const listRef = useRef<HTMLDivElement>(null)
  const pageId = params.get("page")
  const current = pageId ? items.find((p) => p.id === pageId) : undefined
  const raw = params.get("tab") as Tab | null
  const tab: Tab = raw && TABS.includes(raw) && (raw !== "settings" || canManage) ? raw : "overview"
  const at = current ? items.indexOf(current) : -1
  const patch = usePatchStatusPage(current?.id ?? "")
  const go = (id: string, t?: Tab) => navigate(statusLink(id, t && t !== "overview" ? t : undefined), { replace: true })
  const pick = (n: number) => items[n] && go(items[n].id, tab)
  const togglePublish = () => {
    if (!current) return
    if (!current.published) return patch.mutate({ published: true })
    const pageName = current.name
    confirm({
      title: <Trans>Unpublish {pageName}?</Trans>,
      description: <Trans>The page answers not found until you publish it again.</Trans>,
      confirm: <Trans>Unpublish</Trans>,
      run: () => patch.mutate({ published: false }),
    })
  }
  const busy = creating !== null || preview

  useHotkeys(
    {
      ...(missing.length > 0 && !current ? { [STATUS_KEYS.newPage]: () => setCreating("") } : {}),
      ...(current
        ? {
            [STATUS_KEYS.previousPage]: () => pick(at - 1),
            [STATUS_KEYS.nextPage]: () => pick(at + 1),
            [STATUS_KEYS.overview]: () => go(current.id),
            [STATUS_KEYS.components]: () => go(current.id, "components"),
            [STATUS_KEYS.subscribers]: () => go(current.id, "subscribers"),
            ...(canManage ? { [STATUS_KEYS.settings]: () => go(current.id, "settings") } : {}),
            [STATUS_KEYS.preview]: () => setPreview(true),
            ...(current.published
              ? { [STATUS_KEYS.openPage]: () => window.open(current.url, "_blank", "noopener,noreferrer") }
              : {}),
            ...(canManage ? { [STATUS_KEYS.publishPage]: togglePublish } : {}),
            Escape: () => navigate(link("/status")),
          }
        : {}),
    },
    !busy
  )

  const names: Record<Tab, string> = {
    overview: t`Overview`,
    components: t`Components`,
    subscribers: t`Subscribers`,
    settings: t`Settings`,
  }
  const createForm = creating !== null && (
    <div className="px-4 pt-3 phone:px-3">
      <CreatePageForm
        inboxes={missing}
        inboxId={creating || undefined}
        onClose={() => setCreating(null)}
        onCreated={(p) => {
          setCreating(null)
          navigate(statusLink(p.id, "settings"))
        }}
      />
    </div>
  )
  const dialogs = (
    <>
      {preview && current && <PreviewDialog page={current} onClose={() => setPreview(false)} />}
      {confirmDialog}
    </>
  )

  if (current) {
    return (
      <DetailLayout
        testId="status-home"
        wide={tab !== "overview"}
        header={
          <>
            <PageHeader
              crumbs={[
                { label: t`Status`, to: link("/status"), testId: "top-back" },
                { label: current.name, testId: "status-page-name" },
              ]}
              back={{ label: t`Status`, to: link("/status") }}
              actions={
                <MoreMenu
                  actions={[
                    {
                      key: "preview",
                      label: <Trans>Preview</Trans>,
                      icon: <EyeIcon aria-hidden />,
                      shortcut: STATUS_KEYS.preview,
                      onClick: () => setPreview(true),
                      testId: "status-preview",
                    },
                    current.published && {
                      key: "open",
                      label: <Trans>View page</Trans>,
                      icon: <ArrowUpRightIcon aria-hidden className="rtl:-scale-x-100" />,
                      shortcut: STATUS_KEYS.openPage,
                      href: current.url,
                      testId: "status-open-public",
                    },
                    canManage &&
                      current.published && {
                        key: "publish",
                        label: <Trans>Unpublish</Trans>,
                        icon: <GlobeIcon aria-hidden />,
                        shortcut: STATUS_KEYS.publishPage,
                        disabled: patch.isPending,
                        onClick: togglePublish,
                        separated: true,
                        testId: "status-publish",
                      },
                  ]}
                />
              }
              primary={
                canManage && !current.published
                  ? { label: t`Publish`, icon: GlobeIcon, onClick: togglePublish, testId: "status-publish" }
                  : undefined
              }
              testId="status-head"
            />
            <ViewTabs
              current={tab}
              label={t`Status page`}
              tabs={TABS.filter((v) => v !== "settings" || canManage).map((v) => ({
                key: v,
                label: names[v],
                to: statusLink(current.id, v === "overview" ? undefined : v),
                testId: `status-tab-${v}`,
              }))}
            />
          </>
        }
        panel={tab === "overview" ? <OverviewAside p={current} /> : undefined}
      >
        <section key={current.id} className="@container flex min-w-0 flex-col gap-4" data-testid="status-page">
          <ErrorLine error={patch.error} />
          {tab === "overview" && <FlatOverview p={current} />}
          {tab === "components" && <ComponentsTab page={current} />}
          {tab === "subscribers" && <SubscribersTab page={current} />}
          {tab === "settings" && canManage && <SettingsTab page={current} />}
        </section>
        {dialogs}
      </DetailLayout>
    )
  }

  return (
    <StatusShell
      view="pages"
      testId="status-home"
      scrollRef={listRef}
      primary={
        missing.length > 0 && creating === null
          ? { label: t`New status page`, onClick: () => setCreating(""), testId: "status-home-create" }
          : undefined
      }
    >
      {createForm}
      {pageId && !pages.isPending && (
        <p className="m-0 px-4 pt-3 text-small text-muted-foreground phone:px-3" data-testid="status-missing">
          <Trans>This status page no longer exists or you cannot see it.</Trans>
        </p>
      )}
      {pages.isPending ? (
        <div aria-busy>
          <ListSkeleton rows={3} />
        </div>
      ) : pages.error ? (
        <EmptyView
          testId="status-error"
          title={<ErrorLine error={pages.error} />}
          action={
            <Button variant="line" size="bar" onClick={() => void pages.refetch()}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyView
          look="hero"
          icon={<ActivityIcon aria-hidden className="size-6.5 text-faint" />}
          testId="status-home-empty"
          title={<Trans>No status page yet</Trans>}
          text={
            <Trans>
              Tell your customers whether your product works. Each product gets one page, where you open incidents, plan
              maintenance and set the state of each component.
            </Trans>
          }
          action={
            missing.length === 0 &&
            !canManage && (
              <span className="text-small text-muted-foreground" data-testid="status-none">
                <Trans>No status page yet. Owners and admins create it.</Trans>
              </span>
            )
          }
        />
      ) : (
        <PagesList items={items} active={!busy} scroller={listRef} />
      )}
      {dialogs}
    </StatusShell>
  )
}
