import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, PencilLineIcon } from "lucide-react"
import { useRef, useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { LinkedConversations } from "@/features/linked/LinkedConversations"
import { Box } from "@/features/public/Box"
import { Callout } from "@/features/public/Callout"
import { ItemFrame, ItemTitle } from "@/features/public/ItemFrame"
import { useGo } from "@/features/public/useGo"
import { Opening } from "@/features/public/writing/Opening"
import { IncidentAside } from "@/features/status/IncidentAside"
import { IncidentForm } from "@/features/status/IncidentForm"
import { IncidentState } from "@/features/status/IncidentState"
import { NotifyField } from "@/features/status/NotifyField"
import { useIncident, useIncidentMutations, useStatusPage } from "@/features/status/queries"
import { useStatusMonitors, useStatusNotices } from "@/features/status/monitorQueries"
import { isClosed } from "@/features/status/text"
import { UpdateForm, type UpdateDraft } from "@/features/status/UpdateForm"
import { Updates } from "@/features/status/Updates"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { StatusIncident, StatusPage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { toast } from "@/lib/toast"

const KEYS = { update: "r", resolve: "e", edit: "E", publish: "P", view: "w" } as const

function Incident({ page, incident: i, onBack }: { page: StatusPage; incident: StatusIncident; onBack: () => void }) {
  const { t } = useLingui()
  const m = useIncidentMutations(page.id)
  const monitors = useStatusMonitors(page.id).data ?? []
  const notices = useStatusNotices(page.id, i.id, page.email_subscribers.enabled).data ?? []
  const input = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useState<UpdateDraft>({ body: "" })
  const [editing, setEditing] = useState(false)
  const [notify, setNotify] = useState(i.notify ?? true)
  const [confirm, dialog] = useConfirm()
  const { title } = i
  const planned = i.kind === "maintenance"
  const open = !isClosed(i)
  const unseen = !i.published_at
  const mayResolve = open && !unseen && i.state !== "scheduled"
  const touched = i.components.map((c) => c.component_id)
  const monitor =
    monitors.find((x) => x.incident_id === i.id) ??
    monitors.find((x) => (x.kind === "http" || x.kind === "tcp") && touched.includes(x.component_id))
  const recovered = mayResolve && monitor?.incident_id === i.id && monitor.state === "up" && !monitor.paused
  const resolve = () => {
    setDraft((old) => ({
      state: planned ? "completed" : "resolved",
      body:
        old.body.trim() ||
        (planned
          ? t`The maintenance is complete. Everything works as before.`
          : t`The problem is fixed. Sorry for the trouble.`),
    }))
    requestAnimationFrame(() => input.current?.focus())
  }
  const publish = () =>
    m.publish.mutate(
      { id: i.id, notify: page.email_subscribers.enabled ? notify : undefined },
      { onSuccess: () => void toast(t`Published`) }
    )
  const remove = () =>
    confirm({
      title: <Trans>Delete {title}?</Trans>,
      description: <Trans>Only a draft can be deleted. It was never shown on the page.</Trans>,
      confirm: <Trans>Delete draft</Trans>,
      run: () =>
        m.remove.mutate(i.id, {
          onSuccess: () => {
            toast(t`Draft deleted`)
            onBack()
          },
        }),
    })
  const resolveLabel = planned ? t`Complete` : t`Resolve`
  const look: PageAction[] =
    page.published && !unseen
      ? [
          {
            id: "incident-view",
            label: t`View the public page`,
            keys: KEYS.view,
            run: () => void window.open(i.url, "_blank", "noopener,noreferrer"),
          },
        ]
      : []
  const change: PageAction[] = open
    ? [{ id: "incident-edit", label: t`Edit details`, keys: KEYS.edit, run: () => setEditing(true) }]
    : []
  const end: PageAction[] = unseen
    ? [{ id: "incident-delete", label: t`Delete draft`, run: remove, destructive: true }]
    : []
  usePageActions({
    title: planned ? t`Maintenance` : t`Incident`,
    actions: [
      ...(open
        ? [{ id: "incident-update", label: t`Post an update`, keys: KEYS.update, run: () => input.current?.focus() }]
        : []),
      ...(mayResolve ? [{ id: "incident-resolve", label: resolveLabel, keys: KEYS.resolve, run: resolve }] : []),
      ...(unseen ? [{ id: "incident-publish", label: t`Publish`, keys: KEYS.publish, run: publish }] : []),
      ...look,
      ...change,
      ...end,
    ],
  })
  useHotkeys({ Escape: onBack })
  return (
    <ItemFrame
      place={{ to: "/status", label: page.name }}
      title={title}
      badges={<IncidentState incident={i} />}
      aside={<IncidentAside incident={i} monitor={monitor} notices={notices} />}
      actions={
        <>
          {mayResolve && (
            <Button variant="outline" title={`${resolveLabel} (${KEYS.resolve})`} onClick={resolve}>
              {resolveLabel}
            </Button>
          )}
          <ActionMenu keys groups={[look, change, end].filter((g) => g.length > 0)} />
        </>
      }
    >
      <ItemTitle title={title} />
      {unseen && (
        <Callout
          tone="plain"
          icon={<PencilLineIcon />}
          title={<Trans>This is a draft</Trans>}
          actions={
            <>
              <NotifyField page={page} components={touched} checked={notify} onChange={setNotify} />
              <Button size="sm" disabled={m.publish.isPending} title={KEYS.publish} onClick={publish}>
                <Trans>Publish</Trans>
              </Button>
            </>
          }
        >
          <Trans>Only your team sees it, and it changes no component until you publish it.</Trans>
        </Callout>
      )}
      {recovered && (
        <Callout
          tone="good"
          icon={<CircleCheckIcon />}
          title={<Trans>The monitor answers normally again</Trans>}
          actions={
            <Button variant="outline" size="sm" onClick={resolve}>
              {resolveLabel}
            </Button>
          }
        >
          <Trans>Post the all-clear when you are sure.</Trans>
        </Callout>
      )}
      <ErrorAlert error={m.publish.error ?? m.remove.error} />
      {open && (
        <Box title={<Trans>New update</Trans>}>
          <div className="p-4">
            <UpdateForm page={page} incident={i} draft={draft} onDraft={setDraft} input={input} />
          </div>
        </Box>
      )}
      <Box title={<Trans>What happened</Trans>}>
        <div className="p-4">
          <Updates incident={i} />
        </div>
      </Box>
      <LinkedConversations subject={{ kind: "incident", id: i.id, pageId: page.id }} inboxId={page.inbox_id} />
      {editing && (
        <IncidentForm
          page={page}
          kind={i.kind}
          edit={i}
          onClose={() => setEditing(false)}
          onDone={() => setEditing(false)}
        />
      )}
      {dialog}
    </ItemFrame>
  )
}

export function IncidentPage() {
  const { t } = useLingui()
  const { pageId, incidentId } = useRoute("status-pages-pageId-incidents-incidentId").params
  const { go } = useGo()
  const page = useStatusPage(pageId)
  const incident = useIncident(pageId, incidentId)
  const onBack = () => go("/status")
  if (page.data && incident.data)
    return <Incident key={incidentId} page={page.data} incident={incident.data} onBack={onBack} />
  return (
    <Opening
      title={t`Status`}
      onBack={onBack}
      error={page.error ?? incident.error}
      onRetry={() => void (page.error ? page : incident).refetch()}
    />
  )
}
