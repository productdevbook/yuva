import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { FieldGroup } from "@/components/ui/field"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { HttpFields } from "@/features/status/HttpFields"
import { useMonitorFieldErrors } from "@/features/status/monitorErrors"
import { MonitorField } from "@/features/status/MonitorField"
import {
  defaultThresholds,
  isOutside,
  monitorBody,
  monitorFields,
  monitorReady,
  type MonitorFields,
} from "@/features/status/monitorDraft"
import { useStatusComponents } from "@/features/status/queries"
import { useMonitorMutations } from "@/features/status/monitorQueries"
import { FAILURE_STATES, MONITOR_KINDS, ON_FAILURE, useStatusText } from "@/features/status/text"
import type { StatusMonitor, StatusMonitorWithToken } from "@/lib/api"
import { formatDuration } from "@/lib/format"

const INTERVALS = [60, 120, 300, 600, 900, 1800, 3600, 21600, 43200, 86400]
const BEATS = [30, ...INTERVALS, 604800]
const GRACES = [0, 30, 60, 300, 900, 1800, 3600, 21600, 86400]

const including = (list: number[], now: number) =>
  now === 0 || list.includes(now) ? list : [...list, now].toSorted((a, b) => a - b)

export function MonitorForm({
  pageId,
  edit,
  onClose,
  onToken,
}: {
  pageId: string
  edit?: StatusMonitor
  onClose: () => void
  onToken: (m: StatusMonitorWithToken) => void
}) {
  const { t, i18n } = useLingui()
  const text = useStatusText()
  const components = useStatusComponents(pageId).data ?? []
  const m = useMonitorMutations(pageId)
  const [typed, setFields] = useState<MonitorFields>(() => monitorFields(edit, ""))
  const f = { ...typed, componentId: typed.componentId || components[0]?.id || "" }
  const set = (patch: Partial<MonitorFields>) => setFields((old) => ({ ...old, ...patch }))
  const { fields, rest } = useMonitorFieldErrors()(m.create.error ?? m.update.error, f.kind)
  const outside = isOutside(f.kind)
  const defaults = defaultThresholds(f.kind)
  const span = (s: number): [string, string] => [String(s), formatDuration(s, i18n.locale)]
  const kinds = {
    http: t`Yuva requests an address on a schedule and checks the answer.`,
    tcp: t`Yuva opens a connection to a host and port on a schedule.`,
    heartbeat: t`Your job calls Yuva on a schedule. A missing call fails the monitor.`,
    push: t`Your own monitoring sends its state, including Alertmanager and Grafana alerts.`,
  }
  const then = {
    none: t`Nothing opens by itself.`,
    draft: t`Your team reviews the draft. Customers see nothing until a member publishes it.`,
    publish: t`Customers see it on the page at once.`,
  }
  const submit = () => {
    const body = monitorBody(f)
    if (edit) m.update.mutate({ id: edit.id, ...body }, { onSuccess: onClose })
    else
      m.create.mutate(
        { kind: f.kind, ...body },
        {
          onSuccess: (created) => {
            onClose()
            if (created.url) onToken(created)
          },
        }
      )
  }
  return (
    <LinkForm
      title={edit ? <Trans>Edit monitor</Trans> : <Trans>Add monitor</Trans>}
      description={
        components.length === 0 && (
          <Trans>A monitor sets the state of a component. Add a component to the status page first.</Trans>
        )
      }
      submit={edit ? <Trans>Save</Trans> : <Trans>Add monitor</Trans>}
      busy={m.create.isPending || m.update.isPending}
      ready={monitorReady(f)}
      error={rest}
      onSubmit={submit}
      onClose={onClose}
    >
      {!edit && (
        <LinkField id="monitor-kind" label={<Trans>Kind</Trans>} hint={kinds[f.kind]}>
          <PickSelect
            id="monitor-kind"
            value={f.kind}
            options={MONITOR_KINDS.map((k) => [k, text.monitorKind[k]])}
            onChange={(kind) => set({ kind: kind as MonitorFields["kind"], interval: 0 })}
          />
        </LinkField>
      )}
      <MonitorField
        id="monitor-name"
        maxLength={100}
        label={<Trans>Name</Trans>}
        value={f.name}
        onChange={(name) => set({ name })}
      />
      {f.kind === "http" && (
        <MonitorField
          id="monitor-url"
          type="url"
          dir="ltr"
          maxLength={2000}
          placeholder="https://example.com/health"
          label={<Trans>Address</Trans>}
          value={f.url}
          error={fields.url}
          onChange={(url) => set({ url })}
        />
      )}
      {f.kind === "tcp" && (
        <div className="grid grid-cols-[1fr_7rem] gap-4">
          <MonitorField
            id="monitor-host"
            dir="ltr"
            maxLength={253}
            placeholder="db.example.com"
            label={<Trans>Host</Trans>}
            value={f.host}
            error={fields.host}
            onChange={(host) => set({ host })}
          />
          <MonitorField
            id="monitor-port"
            type="number"
            placeholder="5432"
            label={<Trans>Port</Trans>}
            value={f.port}
            error={fields.port}
            onChange={(port) => set({ port })}
          />
        </div>
      )}
      <LinkField
        id="monitor-component"
        label={<Trans>Component</Trans>}
        hint={<Trans>The component whose state this monitor sets.</Trans>}
      >
        <PickSelect
          id="monitor-component"
          value={f.componentId}
          options={components.map((c) => [c.id, c.name])}
          onChange={(componentId) => set({ componentId })}
        />
      </LinkField>
      {outside && (
        <LinkField id="monitor-interval" label={<Trans>Check every</Trans>} hint={fields.interval}>
          <PickSelect
            id="monitor-interval"
            value={String(f.interval)}
            options={[["0", t`As often as allowed`], ...including(INTERVALS, f.interval).map(span)]}
            onChange={(v) => set({ interval: Number(v) })}
          />
        </LinkField>
      )}
      {f.kind === "heartbeat" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <LinkField id="monitor-beat" label={<Trans>Expected every</Trans>}>
            <PickSelect
              id="monitor-beat"
              value={String(f.interval || 300)}
              options={including(BEATS, f.interval).map(span)}
              onChange={(v) => set({ interval: Number(v) })}
            />
          </LinkField>
          <LinkField id="monitor-grace" label={<Trans>How late it may be</Trans>}>
            <PickSelect
              id="monitor-grace"
              value={String(f.grace)}
              options={including(GRACES, f.grace).map((s) => (s === 0 ? ["0", t`Not at all`] : span(s)))}
              onChange={(v) => set({ grace: Number(v) })}
            />
          </LinkField>
        </div>
      )}
      <LinkField id="monitor-then" label={<Trans>When it goes down</Trans>} hint={then[f.onFailure]}>
        <PickSelect
          id="monitor-then"
          value={f.onFailure}
          options={ON_FAILURE.map((s) => [s, text.onFailure[s]])}
          onChange={(v) => set({ onFailure: v as MonitorFields["onFailure"] })}
        />
      </LinkField>
      <Collapsible>
        <CollapsibleTrigger render={<Button type="button" variant="ghost" size="sm" className="group -ms-2.5" />}>
          <ChevronDownIcon data-icon="inline-start" className="group-data-panel-open:rotate-180" />
          <Trans>More settings</Trans>
        </CollapsibleTrigger>
        <CollapsibleContent className="pt-4">
          <FieldGroup>
            <LinkField id="monitor-down" label={<Trans>State while down</Trans>}>
              <PickSelect
                id="monitor-down"
                value={f.failureState}
                options={FAILURE_STATES.map((s) => [s, text.component[s]])}
                onChange={(v) => set({ failureState: v as MonitorFields["failureState"] })}
              />
            </LinkField>
            <div className="grid gap-4 sm:grid-cols-2">
              <MonitorField
                id="monitor-failures"
                type="number"
                label={<Trans>Failures to go down</Trans>}
                hint={<Trans>In a row, 1 to 10.</Trans>}
                value={f.failures || String(defaults.failures)}
                onChange={(failures) => set({ failures })}
              />
              <MonitorField
                id="monitor-recoveries"
                type="number"
                label={<Trans>Successes to recover</Trans>}
                hint={<Trans>In a row, 1 to 10.</Trans>}
                value={f.recoveries || String(defaults.recoveries)}
                onChange={(recoveries) => set({ recoveries })}
              />
            </div>
            {outside && (
              <MonitorField
                id="monitor-timeout"
                type="number"
                label={<Trans>Timeout</Trans>}
                hint={<Trans>Seconds, 1 to 30.</Trans>}
                value={f.timeout}
                error={fields.timeout}
                onChange={(timeout) => set({ timeout })}
              />
            )}
            {f.kind === "http" && <HttpFields value={f} errors={fields} onChange={set} />}
          </FieldGroup>
        </CollapsibleContent>
      </Collapsible>
    </LinkForm>
  )
}
