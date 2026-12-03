import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, PencilIcon, SendIcon, Trash2Icon } from "lucide-react"
import { useRef, useState } from "react"
import { Link, useSearchParams } from "react-router"

import { ErrorLine, Notice, toast, useConfirm } from "@/components/common"
import { DetailHead } from "@/components/common/DetailLayout"
import { PropertyRow, PropertyGroup } from "@/components/common/PropertiesPanel"
import { INCIDENT_KEYS, keyLabel } from "@/components/common/ShortcutSheet"
import { Timeline, TimelineItem } from "@/components/common/Timeline"
import { formatDateTime, formatDuration, formatMs, formatShort } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Overline } from "@/components/common/Overline"
import { IncidentForm } from "@/features/status/IncidentForm"
import { LinkedConversations } from "@/features/status/LinkedSection"
import { NotifyCheck } from "@/features/status/NotifyCheck"
import { NoticesSection } from "@/features/status/Notices"
import { Pill } from "@/components/common/ToneChip"
import {
  statusLink,
  useCancelNotice,
  useIncidentMutations,
  useMonitorSummary,
  useStatusComponents,
  useStatusMonitors,
  useStatusNotices,
} from "@/features/status/queries"
import {
  INCIDENT_STATES,
  isClosed,
  MAINTENANCE_STATES,
  nextStates,
  PlainText,
  useStatusText,
} from "@/features/status/text"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useNow } from "@/hooks/use-now"
import type {
  StatusComponentStateValue,
  StatusIncident,
  StatusIncidentState,
  StatusIncidentUpdate,
  StatusMonitor,
  StatusPage,
} from "@/lib/api"
import { cn } from "@/lib/utils"
import { useInboxes, useMemberMap } from "@/lib/workspace"

export function incidentTone(i: Pick<StatusIncident, "state">) {
  if (isClosed(i)) return "success" as const
  if (i.state === "scheduled") return "info" as const
  return "warning" as const
}

function componentTone(c: StatusComponentStateValue) {
  return c === "operational" ? "success" : c === "major_outage" ? "danger" : c === "maintenance" ? "info" : "warning"
}

function updateDot(state: StatusIncidentState) {
  if (state === "resolved" || state === "completed") return "bg-ok"
  if (state === "scheduled") return "bg-brand"
  return "bg-warn"
}

function useStageHints(): Record<StatusIncidentState, string> {
  const { t } = useLingui()
  return {
    investigating: t`Looking into it`,
    identified: t`Cause found`,
    monitoring: t`Fix is out`,
    resolved: t`All good`,
    scheduled: t`Planned`,
    in_progress: t`Work is going on`,
    completed: t`Done`,
  }
}

function Stage({
  i,
  value,
  onPick,
}: {
  i: StatusIncident
  value: StatusIncidentState
  onPick: (s: StatusIncidentState) => void
}) {
  const { t } = useLingui()
  const text = useStatusText()
  const hint = useStageHints()
  const stages = i.kind === "incident" ? INCIDENT_STATES : MAINTENANCE_STATES
  const allowed = nextStates(i)
  const at = stages.indexOf(value)
  return (
    <div
      role="radiogroup"
      aria-label={t`Stage`}
      className="grid grid-cols-2 gap-1.5 @5xl:grid-flow-col @5xl:auto-cols-fr"
      data-testid="status-stepper"
    >
      {stages.map((s, n) => {
        const done = n < at
        const here = n === at
        const can = allowed.includes(s)
        return (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={here}
            disabled={!can}
            onClick={() => onPick(s)}
            className={cn(
              "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-start outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              here ? "border-foreground bg-background" : done ? "text-foreground" : "text-faint",
              can && !here && "hover:border-faint",
              !can && "cursor-default opacity-60"
            )}
            data-testid={`status-stage-${s}`}
          >
            <span
              className={cn(
                "grid size-5 shrink-0 place-items-center rounded-full text-tiny font-semibold",
                here ? "bg-foreground text-background" : done ? "bg-ok text-background" : "border"
              )}
              aria-hidden
            >
              {done ? <CheckIcon className="size-3" /> : n + 1}
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-body font-medium">{text.incident[s]}</span>
              <span className="truncate text-caption opacity-75">{hint[s]}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

function UpdateItem({ i, u, pageId }: { i: StatusIncident; u: StatusIncidentUpdate; pageId: string }) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const members = useMemberMap()
  const m = useIncidentMutations(pageId)
  const [editing, setEditing] = useState(false)
  const [body, setBody] = useState(u.body)
  const author = u.author_member_id
    ? members.get(u.author_member_id)?.name
    : u.author_api_key_id
      ? t`API key`
      : undefined
  return (
    <TimelineItem
      testId="status-update"
      marker={<span className={cn("size-2.5 rounded-full", updateDot(u.state))} />}
      meta={
        <>
          <span className="font-medium text-foreground">{text.incident[u.state]}</span>
          <time dateTime={u.created_at} title={formatDateTime(u.created_at, i18n.locale)}>
            {formatShort(u.created_at, i18n.locale)}
          </time>
          {author ? (
            <span>· {author}</span>
          ) : (
            <Pill tone="warning">
              <Trans>automatic</Trans>
            </Pill>
          )}
          {!i.published_at && (
            <Pill tone="muted">
              <Trans>not public</Trans>
            </Pill>
          )}
          {u.edited_at && (
            <span title={formatDateTime(u.edited_at, i18n.locale)} data-testid="status-update-edited">
              · <Trans>edited</Trans>
            </span>
          )}
        </>
      }
      action={
        !editing &&
        u.body && (
          <Button
            variant="plain"
            size="icon-bar"
            className="opacity-0 group-hover/item:opacity-100 focus-visible:opacity-100 phone:opacity-100"
            aria-label={t`Edit this update`}
            onClick={() => {
              setBody(u.body)
              setEditing(true)
            }}
            data-testid="status-update-edit"
          >
            <PencilIcon />
          </Button>
        )
      }
    >
      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (body.trim())
              m.editUpdate.mutate(
                { id: i.id, updateId: u.id, body: body.trim() },
                { onSuccess: () => setEditing(false) }
              )
          }}
        >
          <Textarea
            value={body}
            maxLength={5000}
            rows={3}
            autoFocus
            onChange={(e) => setBody(e.target.value)}
            aria-label={t`Update text`}
            data-testid="status-update-text"
          />
          <ErrorLine error={m.editUpdate.error} className="text-caption" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="plain" size="bar" onClick={() => setEditing(false)}>
              <Trans>Cancel</Trans>
            </Button>
            <Button
              variant="ink"
              type="submit"
              size="bar"
              disabled={!body.trim() || m.editUpdate.isPending}
              data-testid="status-update-save"
            >
              <Trans>Save</Trans>
            </Button>
          </div>
        </form>
      ) : (
        u.body && <PlainText text={u.body} className="text-small text-fg2" />
      )}
    </TimelineItem>
  )
}

function useIncidentMonitor(pageId: string, incident: StatusIncident): StatusMonitor | undefined {
  const monitors = useStatusMonitors(pageId).data ?? []
  const touched = new Set(incident.components.map((c) => c.component_id))
  return (
    monitors.find((x) => x.incident_id === incident.id) ??
    monitors.find((x) => (x.kind === "http" || x.kind === "tcp") && touched.has(x.component_id))
  )
}

function MonitorSeen({ pageId, m }: { pageId: string; m: StatusMonitor }) {
  const { t, i18n } = useLingui()
  const summary = useMonitorSummary(pageId, m.id, "24h", m.kind === "http" || m.kind === "tcp").data
  const buckets = summary?.buckets ?? []
  const size = Math.max(1, Math.ceil(buckets.length / 24))
  const groups = Array.from({ length: Math.ceil(buckets.length / size) }, (_, n) =>
    buckets.slice(n * size, n * size + size)
  ).map((g) => ({
    ms: Math.max(0, ...g.map((b) => b.p50_ms ?? 0)),
    failed: g.some((b) => b.failures > 0),
    checks: g.reduce((n, b) => n + b.checks, 0),
  }))
  const top = Math.max(1, ...groups.map((g) => g.ms))
  const goal = m.kind === "http" ? m.http?.url : m.tcp ? `${m.tcp.host}:${m.tcp.port}` : m.name
  const median = summary?.p50_ms === undefined ? undefined : formatMs(summary.p50_ms, i18n.locale)
  const name = m.name
  return (
    <section className="flex flex-col gap-3">
      <Overline>
        <Trans>Seen by the monitor</Trans>
      </Overline>
      <div
        className="flex flex-col gap-3 rounded-panel border border-hairline p-3.5"
        data-testid="status-incident-monitor"
      >
        {groups.length > 0 && (
          <span className="flex h-15 items-end gap-0.5" title={t`Response time, last 24 hours`} aria-hidden>
            {groups.map((g, n) => (
              <span
                key={n}
                className={cn(
                  "min-w-px flex-1 rounded-t-mark",
                  g.checks === 0 ? "bg-muted" : g.failed ? "bg-warn" : "bg-ok/70",
                  n !== groups.length - 1 && "opacity-70"
                )}
                style={{ height: g.checks === 0 ? 2 : Math.max(3, Math.round((60 * g.ms) / top)) }}
              />
            ))}
          </span>
        )}
        <span className="-mt-2 text-caption break-all text-faint">
          {goal}
          {median && (
            <>
              {" · "}
              <Trans>median {median}</Trans>
            </>
          )}
        </span>
        <Link to={`/monitors/${m.id}`} className="-mt-2 w-fit text-small text-brand underline-offset-4 hover:underline">
          <Trans>Open {name} in Monitors</Trans>
        </Link>
      </div>
    </section>
  )
}

function IncidentInfo({
  page,
  i,
  names,
  open,
}: {
  page: StatusPage
  i: StatusIncident
  names: Map<string, string>
  open: boolean
}) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const startedAt = i.started_at ?? i.published_at ?? i.created_at
  const tone = { success: "ok", info: undefined, warning: "warn" } as const
  const stateTone = (s: StatusComponentStateValue) =>
    s === "operational" ? "ok" : s === "major_outage" ? "bad" : s === "maintenance" ? undefined : "warn"
  return (
    <>
      <PropertyGroup title={text.kind[i.kind]} testId="status-incident-info">
        <PropertyRow label={t`Page`} value={page.name} to={statusLink(page.id)} />
        <PropertyRow label={t`State`} value={text.incident[i.state]} tone={tone[incidentTone(i)]} />
        {i.kind === "incident" && <PropertyRow label={t`Impact`} value={text.impact[i.impact]} />}
        <PropertyRow
          label={t`Visibility`}
          value={i.published_at ? t`Public` : t`Draft`}
          tone={i.published_at ? undefined : "warn"}
        />
        {i.kind === "maintenance" && i.scheduled_start ? (
          <PropertyRow label={t`Starts`} value={formatDateTime(i.scheduled_start, i18n.locale)} />
        ) : (
          <PropertyRow label={t`Started`} value={formatDateTime(startedAt, i18n.locale)} />
        )}
        {i.resolved_at && <PropertyRow label={t`Ended`} value={formatDateTime(i.resolved_at, i18n.locale)} />}
        <PropertyRow label={t`Updates`} value={i.updates.length} />
      </PropertyGroup>
      {i.components.length > 0 && (
        <PropertyGroup title={t`Components`}>
          {i.components.map((c) => {
            const state = open ? c.state : "operational"
            const name = names.get(c.component_id) ?? t`Deleted component`
            return (
              <PropertyRow
                key={c.component_id}
                label={<span title={name}>{name}</span>}
                value={text.component[state]}
                tone={stateTone(state)}
              />
            )
          })}
        </PropertyGroup>
      )}
    </>
  )
}

export function IncidentDetail({
  page,
  i,
  justResolved,
  onClosed,
  onDeleted,
  layout,
}: {
  page: StatusPage
  i: StatusIncident
  justResolved: boolean
  onClosed: (id: string) => void
  onDeleted: () => void
  layout: (parts: { actions: React.ReactNode; body: React.ReactNode; aside: React.ReactNode }) => React.ReactNode
}) {
  const { t, i18n } = useLingui()
  const pageId = page.id
  const inbox = (useInboxes().data ?? []).find((x) => x.id === page.inbox_id)
  const components = useStatusComponents(pageId).data ?? []
  const text = useStatusText()
  const m = useIncidentMutations(pageId)
  const [confirm, confirmDialog] = useConfirm()
  const [params, setParams] = useSearchParams()
  const replyId = params.get("reply") ?? ""
  const [editing, setEditing] = useState(false)
  const [state, setState] = useState<StatusIncidentState | null>(null)
  const [body, setBody] = useState("")
  const box = useRef<HTMLTextAreaElement>(null)
  const [notifyChoice, setNotifyChoice] = useState<boolean | null>(null)
  const [publishNotify, setPublishNotify] = useState<boolean | null>(null)
  const subscribers = !!page.email_subscribers.enabled
  const notices = useStatusNotices(pageId, i.id, subscribers).data ?? []
  const cancelNotice = useCancelNotice(pageId)
  const waiting = notices.find((n) => n.state === "pending")
  const monitor = useIncidentMonitor(pageId, i)
  const now = useNow(60_000)

  const maintenance = i.kind === "maintenance"
  const closing: StatusIncidentState = maintenance ? "completed" : "resolved"
  const open = !isClosed(i)
  const draft = !i.published_at
  const names = new Map(components.map((c) => [c.id, c.name]))
  const canResolve = open && !draft && !(maintenance && i.state === "scheduled")
  const recovered = open && !!monitor && monitor.incident_id === i.id && monitor.state === "up" && !monitor.paused

  const remove = () =>
    confirm({
      title: <Trans>Delete {i.title}?</Trans>,
      description: <Trans>Only a draft can be deleted. It was never shown on the page.</Trans>,
      confirm: <Trans>Delete draft</Trans>,
      run: () =>
        m.remove.mutate(i.id, {
          onSuccess: () => {
            toast(t`Draft deleted`)
            onDeleted()
          },
        }),
    })
  const focus = () => {
    box.current?.focus()
  }
  const startResolve = () => {
    setState(closing)
    setBody((b) =>
      b.trim()
        ? b
        : maintenance
          ? t`The maintenance is complete. Everything works as before.`
          : t`The problem is fixed. Sorry for the trouble.`
    )
    focus()
  }
  const notifyOnPublish = publishNotify ?? i.notify ?? true
  const publish = () => m.publish.mutate({ id: i.id, notify: subscribers ? notifyOnPublish : undefined })

  useHotkeys(
    {
      ...(open ? { [INCIDENT_KEYS.update]: focus } : {}),
      ...(canResolve ? { [INCIDENT_KEYS.resolve]: startResolve } : {}),
      ...(open ? { [INCIDENT_KEYS.edit]: () => setEditing(true) } : {}),
      ...(draft ? { [INCIDENT_KEYS.publish]: publish } : {}),
      ...(waiting ? { [INCIDENT_KEYS.undoNotice]: () => cancelNotice.mutate(waiting.id) } : {}),
      ...(draft ? { [INCIDENT_KEYS.remove]: remove } : {}),
    },
    !editing
  )

  const touchedIds = i.components.map((c) => c.component_id)
  const current = state && nextStates(i).includes(state) ? state : i.state
  const notifyUpdate = !draft && (notifyChoice ?? current !== i.state)
  const touched = i.components.map((c) => ({ ...c, name: names.get(c.component_id) }))
  const updateKey = keyLabel(INCIDENT_KEYS.update).join("")
  const resolveKey = keyLabel(INCIDENT_KEYS.resolve).join("")
  const publishKey = keyLabel(INCIDENT_KEYS.publish).join("")
  const editKey = keyLabel(INCIDENT_KEYS.edit).join("")
  const removeKey = keyLabel(INCIDENT_KEYS.remove).join("")
  const startedAt = i.started_at ?? i.published_at ?? i.created_at
  const started = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" }).format(new Date(startedAt))
  const lasted = formatDuration(
    Math.max(60, Math.round(((i.resolved_at ? Date.parse(i.resolved_at) : now) - Date.parse(startedAt)) / 1000)),
    i18n.locale
  )
  const stage = text.incident[current]
  const closingNow = current === closing && open
  const endedAt = new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" }).format(
    new Date(i.resolved_at ?? i.updated_at)
  )
  const upSince = monitor
    ? new Intl.DateTimeFormat(i18n.locale, { timeStyle: "short" }).format(new Date(monitor.state_since))
    : ""
  const monitorName = monitor?.name ?? ""
  const updates = [...i.updates].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const resolveLabel = maintenance ? t`Complete` : t`Resolve`
  const actions = (
    <>
      {open && (
        <Button
          variant="plain"
          size="bar"
          onClick={() => setEditing(true)}
          title={t`Edit details (${editKey})`}
          data-testid="status-incident-edit"
        >
          <Trans>Edit details</Trans>
        </Button>
      )}
      {draft && (
        <Button
          variant="plain-bad"
          size="bar"
          disabled={m.remove.isPending}
          onClick={remove}
          title={t`Delete draft (${removeKey})`}
          data-testid="status-incident-delete"
        >
          <Trash2Icon />
          <Trans>Delete draft</Trans>
        </Button>
      )}
      {canResolve && (
        <Button
          variant="ink"
          size="bar"
          onClick={startResolve}
          title={`${resolveLabel} (${resolveKey})`}
          data-testid="status-incident-resolve"
        >
          {resolveLabel}
        </Button>
      )}
    </>
  )
  const heading = (
    <DetailHead
      product={{ name: inbox?.name ?? page.name, color: inbox?.branding.color }}
      title={i.title}
      testId="status-incident-title-heading"
      meta={
        <>
          <span aria-hidden>·</span>
          <span>{text.kind[i.kind]}</span>
          <Pill tone={incidentTone(i)} data-testid="status-incident-state">
            {text.incident[i.state]}
          </Pill>
          {!maintenance && i.impact !== "none" && (
            <Pill tone={i.impact === "minor" ? "warning" : "danger"}>{text.impact[i.impact]}</Pill>
          )}
          {draft && (
            <Pill tone="muted" data-testid="status-incident-draft-badge">
              <Trans>Draft</Trans>
            </Pill>
          )}
        </>
      }
    >
      <p className="m-0 text-caption text-muted-foreground">
        {maintenance && i.scheduled_start && i.scheduled_end ? (
          `${formatDateTime(i.scheduled_start, i18n.locale)} – ${formatDateTime(i.scheduled_end, i18n.locale)}`
        ) : (
          <Trans>
            started {started} · {lasted}
          </Trans>
        )}
      </p>
    </DetailHead>
  )
  const main = (
    <>
      {editing && (
        <IncidentForm
          pages={[page]}
          pageId={pageId}
          kind={i.kind}
          edit={i}
          className="mt-0"
          onClose={() => setEditing(false)}
          onDone={() => setEditing(false)}
        />
      )}
      {justResolved && !open && (
        <Notice tone="ok" role="status" data-testid="status-incident-resolved-note">
          <span className="font-medium text-ok">
            {maintenance ? <Trans>Completed at {endedAt}</Trans> : <Trans>Resolved at {endedAt}</Trans>}
          </span>
          <span className="text-muted-foreground">
            <Trans>The components are back to operational. It moved to Past.</Trans>
          </span>
        </Notice>
      )}
      {recovered && monitor && (
        <Notice tone="ok" data-testid="status-incident-recovered">
          <span className="flex flex-wrap items-center gap-3">
            <span className="flex min-w-48 flex-1 flex-col">
              <span className="font-medium">
                <Trans>{monitorName} answers normally again</Trans>
              </span>
              <span className="text-muted-foreground">
                <Trans>Up since {upSince}. Post the all-clear when you are sure.</Trans>
              </span>
            </span>
            {canResolve && (
              <Button variant="line" size="bar" onClick={startResolve}>
                {resolveLabel}
              </Button>
            )}
          </span>
        </Notice>
      )}
      {draft && (
        <Notice className="flex-wrap items-center gap-x-4 gap-y-2">
          <p className="m-0 min-w-60 flex-1" data-testid="status-draft-note">
            <Trans>This is a draft. Only your team sees it, and it changes no component until you publish it.</Trans>
          </p>
          <NotifyCheck
            page={page}
            components={touchedIds}
            checked={notifyOnPublish}
            onChange={setPublishNotify}
            testId="status-incident-publish-notify"
          />
          <Button
            variant="ink"
            size="bar"
            disabled={m.publish.isPending}
            onClick={publish}
            title={t`Publish (${publishKey})`}
            data-testid="status-incident-publish-draft"
          >
            <SendIcon />
            <Trans>Publish</Trans>
          </Button>
        </Notice>
      )}
      <ErrorLine error={m.publish.error ?? m.remove.error} />
      {open && (
        <form
          className="flex flex-col gap-3 rounded-panel border border-hairline p-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!body.trim()) return
            m.postUpdate.mutate(
              {
                id: i.id,
                body: body.trim(),
                state: current,
                ...(subscribers && !draft ? { notify: notifyUpdate } : {}),
              },
              {
                onSuccess: () => {
                  setBody("")
                  setState(null)
                  setNotifyChoice(null)
                  if (closingNow) onClosed(i.id)
                },
              }
            )
          }}
        >
          <h3 className="font-semibold">
            <Trans>New update · {stage}</Trans>
          </h3>
          <Stage i={i} value={current} onPick={setState} />
          <Textarea
            ref={box}
            value={body}
            maxLength={5000}
            rows={3}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t`What do customers need to know?`}
            aria-label={t`Update text`}
            data-testid="status-update-body"
          />
          {touched.length > 0 && (
            <p className="flex flex-wrap items-center gap-1.5">
              <span className="text-caption text-faint">
                <Trans>Affects</Trans>
              </span>
              {touched.map((c) => {
                const shown = closingNow ? "operational" : c.state
                return (
                  <Pill key={c.component_id} tone={componentTone(shown)}>
                    {c.name ?? <Trans>Deleted component</Trans>} · {text.component[shown]}
                  </Pill>
                )
              })}
              {closingNow && (
                <span className="text-caption text-faint">
                  <Trans>go back to operational when you post this</Trans>
                </span>
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-4 border-t pt-2.5">
            {!draft && (
              <NotifyCheck
                page={page}
                components={touchedIds}
                checked={notifyUpdate}
                onChange={setNotifyChoice}
                testId="status-update-notify"
              />
            )}
            <ErrorLine error={m.postUpdate.error} className="min-w-0 flex-1 text-caption" />
            <Button
              variant="ink"
              type="submit"
              className="ms-auto"
              disabled={!body.trim() || m.postUpdate.isPending}
              title={t`Post an update (${updateKey})`}
              data-testid="status-update-post"
            >
              {closingNow ? (
                maintenance ? (
                  <Trans>Complete maintenance</Trans>
                ) : (
                  <Trans>Resolve incident</Trans>
                )
              ) : (
                <Trans>Publish update</Trans>
              )}
            </Button>
          </div>
        </form>
      )}
      <section className="flex flex-col gap-3">
        <Overline>
          <Trans>Updates</Trans>
        </Overline>
        <Timeline label={t`Updates`} testId="status-updates">
          {updates.map((u) => (
            <UpdateItem key={u.id} i={i} u={u} pageId={pageId} />
          ))}
        </Timeline>
      </section>
    </>
  )
  const blocks = (
    <>
      <LinkedConversations
        pageId={pageId}
        incident={i}
        replyId={replyId}
        onReply={(id) => setParams({ reply: id }, { replace: true })}
        onDismissReply={() => setParams({}, { replace: true })}
      />
      {notices.length > 0 && <NoticesSection notices={notices} pageId={pageId} />}
      {monitor && <MonitorSeen pageId={pageId} m={monitor} />}
    </>
  )
  const dialogs = confirmDialog
  return (
    <>
      {layout({
        actions,
        body: (
          <div className="flex flex-col gap-4" data-testid="status-incident" key={i.id}>
            {heading}
            {main}
            {blocks}
          </div>
        ),
        aside: <IncidentInfo page={page} i={i} names={names} open={open} />,
      })}
      {dialogs}
    </>
  )
}
