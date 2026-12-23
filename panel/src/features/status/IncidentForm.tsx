import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Segments } from "@/components/SettingsBlocks"
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { NotifyField } from "@/features/status/NotifyField"
import { useIncidentMutations } from "@/features/status/queries"
import { IMPACTS, INCIDENT_STATES, useStatusText } from "@/features/status/text"
import { TouchedComponents, type Touched } from "@/features/status/TouchedComponents"
import type {
  StatusIncident,
  StatusIncidentImpact,
  StatusIncidentKind,
  StatusIncidentState,
  StatusPage,
} from "@/lib/api"

function localInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function nextHour(hours: number) {
  const at = new Date()
  at.setHours(at.getHours() + hours, 0, 0, 0)
  return localInput(at)
}

const time = (value?: string) => (value ? Date.parse(value) : NaN)

export type IncidentPrefill = { title: string; impact: StatusIncidentImpact; components: Touched; message: string }

export function IncidentForm({
  page,
  kind,
  edit,
  prefill,
  onClose,
  onDone,
}: {
  page: StatusPage
  kind: StatusIncidentKind
  edit?: StatusIncident
  prefill?: IncidentPrefill
  onClose: () => void
  onDone: (incident: StatusIncident) => void
}) {
  const { t } = useLingui()
  const text = useStatusText()
  const m = useIncidentMutations(page.id)
  const planned = kind === "maintenance"
  const [title, setTitle] = useState(edit?.title ?? prefill?.title ?? "")
  const [impact, setImpact] = useState(edit?.impact ?? prefill?.impact ?? (planned ? "none" : "minor"))
  const [state, setState] = useState<StatusIncidentState>("investigating")
  const [message, setMessage] = useState(prefill?.message ?? "")
  const [start, setStart] = useState(() =>
    edit?.scheduled_start ? localInput(new Date(edit.scheduled_start)) : nextHour(1)
  )
  const [end, setEnd] = useState(() => (edit?.scheduled_end ? localInput(new Date(edit.scheduled_end)) : nextHour(2)))
  const [touched, setTouched] = useState<Touched>(
    () => prefill?.components ?? Object.fromEntries((edit?.components ?? []).map((c) => [c.component_id, c.state]))
  )
  const [publish, setPublish] = useState(true)
  const [notify, setNotify] = useState(true)
  const moved =
    !!edit && planned && (time(start) !== time(edit.scheduled_start) || time(end) !== time(edit.scheduled_end))
  const asksNotify = edit ? moved : publish
  const reachable = page.published && page.email_subscribers.enabled
  const subscribers = page.email_subscribers.counts.subscribed
  const reporting = !edit && !planned
  const ordered = !planned || time(end) > time(start)
  const body = {
    title: title.trim(),
    impact,
    components: Object.entries(touched).map(([component_id, s]) => ({ component_id, state: s })),
    ...(planned && ordered
      ? { scheduled_start: new Date(start).toISOString(), scheduled_end: new Date(end).toISOString() }
      : {}),
    ...(reachable && (!edit || moved) ? { notify } : {}),
  }
  const submit = () =>
    edit
      ? m.patch.mutate({ id: edit.id, ...body }, { onSuccess: onDone })
      : m.create.mutate(
          { kind, ...body, message: message.trim(), publish, ...(planned ? {} : { state }) },
          { onSuccess: onDone }
        )
  return (
    <LinkForm
      title={
        edit ? <Trans>Edit details</Trans> : planned ? <Trans>Plan maintenance</Trans> : <Trans>Report a problem</Trans>
      }
      description={
        !edit &&
        !page.published && (
          <Trans>This page is not public yet, so visitors see nothing until you publish the page.</Trans>
        )
      }
      submit={
        edit ? (
          <Trans>Save</Trans>
        ) : !publish ? (
          <Trans>Save as draft</Trans>
        ) : planned ? (
          <Trans>Publish now</Trans>
        ) : (
          <Trans>Publish an incident</Trans>
        )
      }
      className="sm:max-w-[560px]"
      busy={m.create.isPending || m.patch.isPending}
      ready={!!title.trim() && (!!edit || !!message.trim()) && ordered}
      error={m.create.error ?? m.patch.error}
      onSubmit={submit}
      onClose={onClose}
    >
      <LinkField id="incident-title" label={<Trans>Title</Trans>}>
        <Input
          id="incident-title"
          maxLength={200}
          value={title}
          placeholder={planned ? t`Database upgrade` : t`Elevated API errors`}
          onChange={(e) => setTitle(e.target.value)}
        />
      </LinkField>
      {planned && (
        <div className="grid gap-4 sm:grid-cols-2">
          <LinkField id="incident-start" label={<Trans>Starts</Trans>}>
            <Input id="incident-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
          </LinkField>
          <Field data-invalid={!ordered || undefined}>
            <FieldLabel htmlFor="incident-end">
              <Trans>Ends</Trans>
            </FieldLabel>
            <Input
              id="incident-end"
              type="datetime-local"
              value={end}
              aria-invalid={!ordered || undefined}
              onChange={(e) => setEnd(e.target.value)}
            />
            {!ordered && (
              <FieldError>
                <Trans>The end must be after the start.</Trans>
              </FieldError>
            )}
          </Field>
        </div>
      )}
      <TouchedComponents
        pageId={page.id}
        value={touched}
        fallback={planned ? "maintenance" : "major_outage"}
        onChange={setTouched}
      />
      {reporting && (
        <Field>
          <FieldTitle>
            <Trans>State</Trans>
          </FieldTitle>
          <Segments<StatusIncidentState>
            label={t`State`}
            value={state}
            options={INCIDENT_STATES.filter((x) => x !== "resolved").map((x) => [x, text.incident[x]] as const)}
            onChange={setState}
          />
        </Field>
      )}
      {!edit && (
        <LinkField
          id="incident-message"
          label={planned ? <Trans>What will happen?</Trans> : <Trans>What do you tell visitors?</Trans>}
          hint={
            publish && notify && reachable && subscribers > 0 ? (
              <Plural
                value={subscribers}
                one="It shows on the status page and goes by e-mail to # subscriber."
                other="It shows on the status page and goes by e-mail to # subscribers."
              />
            ) : (
              <Trans>Plain text. Links work.</Trans>
            )
          }
        >
          <Textarea
            id="incident-message"
            maxLength={5000}
            className="min-h-24 max-h-64"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </LinkField>
      )}
      {!planned && (
        <LinkField id="incident-impact" label={<Trans>Impact</Trans>}>
          <PickSelect
            id="incident-impact"
            value={impact}
            options={IMPACTS.map((i) => [i, text.impact[i]])}
            onChange={(i) => setImpact(i as StatusIncidentImpact)}
          />
        </LinkField>
      )}
      {!edit && (
        <Field orientation="horizontal">
          <FieldContent>
            <FieldLabel htmlFor="incident-publish">
              <Trans>Publish now</Trans>
            </FieldLabel>
            <FieldDescription>
              <Trans>Off, it is a draft only your team sees, and no component changes.</Trans>
            </FieldDescription>
          </FieldContent>
          <Switch id="incident-publish" checked={publish} onCheckedChange={setPublish} />
        </Field>
      )}
      {asksNotify && (
        <NotifyField page={page} components={Object.keys(touched)} checked={notify} onChange={setNotify} />
      )}
    </LinkForm>
  )
}
