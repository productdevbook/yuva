import { Trans, useLingui } from "@lingui/react/macro"

import { useApiText, WEBHOOK_EVENTS } from "@/features/settings/connections/apiText"
import { urlProblem, validUrl } from "@/features/settings/connections/webhookQueries"
import { ManyField, SwitchField, TextField } from "@/features/settings/inputs"
import type { WebhookEndpoint, WebhookEventType } from "@/lib/api"

export type WebhookDraft = { url: string; description: string; events: WebhookEventType[]; notes: boolean }

export function webhookDraft(e?: WebhookEndpoint): WebhookDraft {
  return {
    url: e?.url ?? "",
    description: e?.description ?? "",
    events: e?.events ?? ["conversation.created", "message.created", "feedback.created"],
    notes: e?.include_notes ?? false,
  }
}

export function webhookBody(d: WebhookDraft) {
  return {
    url: d.url.trim(),
    description: d.description.trim(),
    events: d.events,
    include_notes: d.notes && d.events.includes("message.created"),
  }
}

export function webhookReady(d: WebhookDraft) {
  return validUrl(d.url) && d.events.length > 0
}

export function WebhookFields({
  draft,
  error,
  onChange,
}: {
  draft: WebhookDraft
  error: unknown
  onChange: (draft: WebhookDraft) => void
}) {
  const { t } = useLingui()
  const text = useApiText()
  const problem = urlProblem(error) ?? (draft.url && !validUrl(draft.url) ? "invalid" : null)
  const messages = draft.events.includes("message.created")
  return (
    <>
      <TextField
        id="webhook-url"
        label={<Trans>URL</Trans>}
        error={
          problem === "private" ? (
            <Trans>This address is private, loopback or link-local. Webhooks only reach public servers.</Trans>
          ) : (
            problem && <Trans>Enter an http or https URL without a user name or password.</Trans>
          )
        }
        type="url"
        required
        maxLength={2000}
        placeholder="https://api.example.com/yuva/webhook"
        value={draft.url}
        onChange={(url) => onChange({ ...draft, url })}
      />
      <TextField
        id="webhook-description"
        label={<Trans>Description (optional)</Trans>}
        maxLength={200}
        placeholder={t`Push notifications`}
        value={draft.description}
        onChange={(description) => onChange({ ...draft, description })}
      />
      <ManyField
        id="webhook-events"
        list
        label={<Trans>Events</Trans>}
        error={draft.events.length === 0 && <Trans>Pick at least one event.</Trans>}
        value={draft.events}
        options={WEBHOOK_EVENTS.map((e) => [e, text.event[e]])}
        onChange={(events) => onChange({ ...draft, events })}
      />
      {messages && (
        <SwitchField
          id="webhook-notes"
          label={<Trans>Include notes</Trans>}
          hint={<Trans>Also send message.created for members' internal notes. Internal events are never sent.</Trans>}
          checked={draft.notes}
          onChange={(notes) => onChange({ ...draft, notes })}
        />
      )}
    </>
  )
}
