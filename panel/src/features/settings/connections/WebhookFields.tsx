import { Trans, useLingui } from "@lingui/react/macro"

import { useState } from "react"

import { urlProblem, validUrl } from "@/features/settings/connections/webhookQueries"
import { TextField } from "@/features/settings/inputs"
import { Optional } from "@/components/SettingsBlocks"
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

export function UrlFields({
  draft,
  error,
  autoFocus,
  onChange,
}: {
  draft: WebhookDraft
  error: unknown
  autoFocus?: boolean
  onChange: (draft: WebhookDraft) => void
}) {
  const { t } = useLingui()
  const [touched, setTouched] = useState(false)
  const problem = urlProblem(error) ?? (touched && draft.url && !validUrl(draft.url) ? "invalid" : null)
  return (
    <>
      <TextField
        id="webhook-url"
        label={<Trans>Address</Trans>}
        hint={<Trans>Any public http or https address, without a user name or password.</Trans>}
        error={
          problem === "private" ? (
            <Trans>This address is private, loopback or link-local. Webhooks only reach public servers.</Trans>
          ) : (
            problem && <Trans>Enter an http or https URL without a user name or password.</Trans>
          )
        }
        type="url"
        required
        autoFocus={autoFocus}
        maxLength={2000}
        placeholder="https://api.example.com/yuva/webhook"
        value={draft.url}
        onBlur={() => setTouched(true)}
        onChange={(url) => onChange({ ...draft, url })}
      />
      <TextField
        id="webhook-description"
        label={
          <>
            <Trans>Description</Trans> <Optional />
          </>
        }
        maxLength={200}
        placeholder={t`Push notifications`}
        className="max-w-[400px]"
        value={draft.description}
        onChange={(description) => onChange({ ...draft, description })}
      />
    </>
  )
}
