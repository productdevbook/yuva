import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useRef, useState } from "react"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"

import { ErrorLine } from "@/components/common"
import { EmptyView } from "@/components/common/EmptyView"
import { GroupHeader } from "@/components/common/GroupHeader"
import { EachBulkBar } from "@/components/common/EachBulk"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { MoreMenu } from "@/components/common/MoreMenu"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { INCIDENT_KEYS, SHORTCUTS } from "@/components/common/ShortcutSheet"
import { formatDuration, formatShort } from "@/components/common/text"
import { FilterButton, FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { ActivityIcon, Trash2Icon, WrenchIcon } from "lucide-react"
import { useClosedGroups } from "@/features/broadcasts/BroadcastsFrame"
import { useListCursor } from "@/features/inbox/listCursor"
import { IncidentDetail, incidentTone } from "@/features/status/IncidentDetail"
import { IncidentForm } from "@/features/status/IncidentForm"
import { Pill } from "@/components/common/ToneChip"
import { incidentLink, useStatusEach } from "@/features/status/queries"
import { useScopeIncidents, useStatusScope } from "@/features/status/scope"
import { StatusDetail, StatusShell, useScopedLink } from "@/features/status/StatusFrame"
import { isClosed, useStatusText } from "@/features/status/text"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useSelection } from "@/hooks/use-selection"
import type { Inbox, StatusIncident, StatusIncidentKind, StatusPage } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const VIEWS = ["active", "scheduled", "past"] as const
type View = (typeof VIEWS)[number]

function viewOf(i: StatusIncident): View {
  if (isClosed(i)) return "past"
  return i.state === "scheduled" ? "scheduled" : "active"
}

const dotTone = { success: "bg-ok", info: "bg-info", warning: "bg-warn" }

function useMeta() {
  const { i18n } = useLingui()
  return (i: StatusIncident) => {
    const parts: string[] = []
    if (i.kind === "maintenance" && i.scheduled_start && i.scheduled_end) {
      const time = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" })
      parts.push(
        `${formatShort(i.scheduled_start, i18n.locale)} · ${time.format(new Date(i.scheduled_start))}–${time.format(new Date(i.scheduled_end))}`
      )
    } else {
      const from = Date.parse(i.started_at ?? i.published_at ?? i.created_at)
      parts.push(formatShort(new Date(from).toISOString(), i18n.locale))
      if (i.resolved_at)
        parts.push(formatDuration(Math.max(60, Math.round((Date.parse(i.resolved_at) - from) / 1000)), i18n.locale))
    }
    return parts.join(" · ")
  }
}

function Row({
  i,
  page,
  inbox,
  meta,
  view,
  cursor,
  check,
}: {
  i: StatusIncident
  check?: RowCheck
  page?: StatusPage
  inbox?: Inbox
  meta: string
  view?: View
  cursor: boolean
}) {
  const text = useStatusText()
  const updates = i.updates.length
  return (
    <ListRow
      to={page ? incidentLink(page.id, i.id, view) : undefined}
      rowId={i.id}
      cursor={cursor}
      check={check}
      testId="status-incident-row"
      icon={<span aria-hidden className={cn("size-2 rounded-full", dotTone[incidentTone(i)])} />}
      title={i.title}
      secondary={
        <>
          {inbox?.name ?? page?.name}
          {" · "}
          <Plural value={updates} one="# update" other="# updates" />
        </>
      }
      labels={
        <>
          {!i.published_at && (
            <Pill tone="muted" data-testid="status-incident-draft-badge">
              <Trans>Draft</Trans>
            </Pill>
          )}
          <Pill tone={incidentTone(i)}>{text.incident[i.state]}</Pill>
        </>
      }
      meta={<span className="tabular-nums">{meta}</span>}
    />
  )
}

export function IncidentsPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { incidentId = "" } = useParams()
  const [params] = useSearchParams()
  const { canManage } = useSession()
  const link = useScopedLink()
  const { items: pages, pages: pagesQuery, inboxOf } = useStatusScope()
  const incidents = useScopeIncidents(pages)
  const meta = useMeta()
  const [creating, setCreating] = useState<{ kind: StatusIncidentKind } | null>(
    params.get("new") === "1" ? { kind: "incident" } : null
  )
  const [kept, setKept] = useState<{ id: string; view: View } | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  const [closed, toggleGroup] = useClosedGroups()
  const byPage = new Map(pages.map((p) => [p.id, p]))
  const all = incidents.data.filter((i) => byPage.has(i.page_id))
  const selected = all.find((i) => i.id === incidentId)
  const raw = params.get("view") as View | null
  const view: View | "" = raw && VIEWS.includes(raw) ? raw : ""
  const groupOf = (i: StatusIncident) => (kept?.id === i.id ? kept.view : viewOf(i))
  const sorted = (v: View, list: StatusIncident[]) =>
    [...list].sort((a, b) =>
      v === "scheduled"
        ? (a.scheduled_start ?? a.created_at).localeCompare(b.scheduled_start ?? b.created_at)
        : (b.started_at ?? b.published_at ?? b.created_at).localeCompare(a.started_at ?? a.published_at ?? a.created_at)
    )
  const groups = VIEWS.filter((v) => !view || v === view)
    .map((v) => ({
      key: v,
      rows: sorted(
        v,
        all.filter((i) => groupOf(i) === v)
      ),
    }))
    .filter((g) => g.rows.length > 0)
  const grouped = !view && groups.length > 1
  const rows = groups.flatMap((g) => (grouped && closed.has(g.key) ? [] : g.rows))
  const drafts = rows.filter((i) => !i.published_at)
  const selection = useSelection(
    canManage ? drafts.map((i) => i.id) : [],
    `${view}|${pages.map((p) => p.id).join(",")}`
  )
  const each = useStatusEach()
  const listRef = useRef<HTMLDivElement>(null)
  const loading = pagesQuery.isPending || (pages.length > 0 && incidents.isPending)
  const canCreate = pages.length > 0
  const to = (v: View | "") => {
    const base = link("/incidents")
    const next = new URLSearchParams(base.search)
    if (v) next.set("view", v)
    const search = next.toString()
    return { pathname: base.pathname, search: search ? `?${search}` : "" }
  }
  const openRow = (id: string) => {
    const i = rows.find((x) => x.id === id)
    if (i) navigate(incidentLink(i.page_id, i.id, view || undefined))
  }
  const listing = !incidentId
  const { cursorId } = useListCursor(rows, null, openRow, listing && !creating, listRef, true, true)
  const checkOf = (i: StatusIncident): RowCheck | undefined =>
    canManage && !i.published_at
      ? {
          checked: selection.has(i.id),
          selecting: selection.selecting || selection.count > 0,
          name: i.title,
          onToggle: (range) => selection.toggle(i.id, range),
        }
      : undefined
  const step = (by: number) => {
    const at = selected ? rows.findIndex((i) => i.id === selected.id) : -1
    const next = rows[Math.min(rows.length - 1, Math.max(0, at + by))]
    if (next) navigate(incidentLink(next.page_id, next.id, view || undefined), { replace: true })
  }
  useHotkeys(
    {
      ...(incidentId
        ? {
            [INCIDENT_KEYS.previous]: () => step(-1),
            [INCIDENT_KEYS.next]: () => step(1),
            Escape: () => navigate(to(view)),
          }
        : {}),
      [INCIDENT_KEYS.active]: () => navigate(to("active")),
      [INCIDENT_KEYS.scheduled]: () => navigate(to("scheduled")),
      [INCIDENT_KEYS.past]: () => navigate(to("past")),
      ...(canManage && listing
        ? {
            [SHORTCUTS.select]: () => {
              const i = rows.find((x) => x.id === cursorId)
              if (i && !i.published_at) selection.toggle(i.id)
            },
          }
        : {}),
      ...(canCreate && listing
        ? {
            [INCIDENT_KEYS.incident]: () => setCreating({ kind: "incident" }),
            [INCIDENT_KEYS.maintenance]: () => setCreating({ kind: "maintenance" }),
          }
        : {}),
    },
    !creating
  )

  const viewNames: Record<View, string> = { active: t`Active`, scheduled: t`Scheduled`, past: t`Past` }

  if (incidentId) {
    const back = { label: t`Incidents`, to: to(view) }
    const page = selected && byPage.get(selected.page_id)
    if (loading || !selected || !page)
      return (
        <StatusDetail back={back} title={t`Incident`} testId="status-incidents">
          {loading ? (
            <div className="flex flex-col gap-4">
              <Skeleton className="h-8 w-60" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <EmptyView
              title={<Trans>This incident no longer exists or you cannot see it.</Trans>}
              text={<ErrorLine error={pagesQuery.error ?? incidents.error} />}
            />
          )}
        </StatusDetail>
      )
    return (
      <IncidentDetail
        key={selected.id}
        page={page}
        i={selected}
        justResolved={kept?.id === selected.id}
        onClosed={(id) => setKept({ id, view: view || viewOf(selected) })}
        onDeleted={() => navigate(to(view), { replace: true })}
        layout={({ actions, body, aside }) => (
          <StatusDetail back={back} title={selected.title} actions={actions} aside={aside} testId="status-incidents">
            <div className="@container">{body}</div>
          </StatusDetail>
        )}
      />
    )
  }

  const chips: ActiveFilter[] = view
    ? [{ key: "view", label: t`Show`, value: viewNames[view], onRemove: () => navigate(to("")) }]
    : []
  return (
    <StatusShell
      view="incidents"
      testId="status-incidents"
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
            <div className="flex flex-col gap-2.5" data-testid="incidents-filters">
              <FilterField label={<Trans>Show</Trans>}>
                {(id) => (
                  <NativeSelect
                    id={id}
                    size="sm"
                    value={view}
                    onChange={(e) => navigate(to(e.target.value as View | ""), { replace: true })}
                    className="w-36"
                    data-testid="incidents-view"
                  >
                    <NativeSelectOption value="">{t`Everything`}</NativeSelectOption>
                    {VIEWS.map((v) => (
                      <NativeSelectOption key={v} value={v}>
                        {viewNames[v]}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                )}
              </FilterField>
            </div>
          </FilterButton>
        )
      }
      actions={
        canCreate && (
          <MoreMenu
            actions={[
              {
                key: "maintenance",
                label: <Trans>Plan maintenance</Trans>,
                icon: <WrenchIcon aria-hidden />,
                shortcut: INCIDENT_KEYS.maintenance,
                onClick: () => setCreating({ kind: "maintenance" }),
                disabled: !!creating,
                testId: "status-new-maintenance",
              },
            ]}
          />
        )
      }
      primary={
        canCreate && !creating
          ? {
              label: t`New incident`,
              onClick: () => setCreating({ kind: "incident" }),
              testId: "incidents-new",
            }
          : undefined
      }
    >
      {creating && (
        <div className="px-4 pt-3 phone:px-3">
          <IncidentForm
            key={creating.kind}
            pages={pages}
            kind={creating.kind}
            onClose={() => setCreating(null)}
            onDone={(i) => {
              setCreating(null)
              navigate(incidentLink(i.page_id, i.id, view || undefined))
            }}
          />
        </div>
      )}
      <ErrorLine error={pagesQuery.error ?? incidents.error} className="px-4 pt-3 phone:px-3" />
      {loading ? (
        <div aria-busy>
          <ListSkeleton rows={4} />
        </div>
      ) : pages.length === 0 ? (
        <EmptyView
          title={<Trans>No status page yet</Trans>}
          text={<Trans>Incidents live on a status page. Create one first.</Trans>}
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
          testId="status-incidents-empty"
          title={
            view === "scheduled" ? (
              <Trans>No maintenance is planned.</Trans>
            ) : view === "past" ? (
              <Trans>Nothing has been resolved yet.</Trans>
            ) : (
              <Trans>Nothing is wrong right now.</Trans>
            )
          }
          text={view !== "past" && view !== "scheduled" && <Trans>Open an incident when something breaks.</Trans>}
        />
      ) : (
        <>
          {drafts.length > 0 && (
            <SelectAllRow selection={selection} total={drafts.length} label={t`Select all drafts`}>
              <Trans>Select all drafts</Trans>
            </SelectAllRow>
          )}
          <ul className="m-0 flex list-none flex-col p-0" aria-label={t`Incidents`} data-testid="status-incident-list">
            {groups.map((g) => (
              <li key={g.key} className="flex flex-col" data-testid="list-group">
                {grouped && (
                  <GroupHeader
                    name={viewNames[g.key]}
                    count={g.rows.length}
                    open={!closed.has(g.key)}
                    onToggle={() => toggleGroup(g.key)}
                    onAdd={
                      g.key !== "past" && !creating
                        ? () => setCreating({ kind: g.key === "scheduled" ? "maintenance" : "incident" })
                        : undefined
                    }
                    addLabel={g.key === "scheduled" ? t`Plan maintenance` : t`New incident`}
                    testId={`group-${g.key}`}
                  />
                )}
                {!(grouped && closed.has(g.key)) && (
                  <ul className="m-0 flex list-none flex-col p-0">
                    {g.rows.map((i) => {
                      const page = byPage.get(i.page_id)
                      return (
                        <Row
                          key={i.id}
                          i={i}
                          page={page}
                          inbox={inboxOf(page)}
                          meta={meta(i)}
                          view={view || undefined}
                          cursor={i.id === cursorId}
                          check={checkOf(i)}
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
      {canManage && (
        <EachBulkBar
          selection={selection}
          name={(id) => all.find((i) => i.id === id)?.title ?? id}
          placement="sticky"
          actions={[
            {
              key: "delete",
              label: <Trans>Delete</Trans>,
              title: t`Delete the selected drafts (Del)`,
              icon: <Trash2Icon aria-hidden />,
              bad: true,
              deletes: true,
              hotkey: "Delete",
              confirm: {
                title: <Trans>Delete the selected drafts ({selection.count})?</Trans>,
                description: <Trans>Only drafts can be deleted. They were never shown on the page.</Trans>,
                confirm: <Trans>Delete drafts</Trans>,
              },
              run: (id) => each.removeIncident(all.find((i) => i.id === id)?.page_id ?? "", id),
              after: each.refresh,
            },
          ]}
        />
      )}
    </StatusShell>
  )
}
