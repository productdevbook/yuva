import { Trans, useLingui } from "@lingui/react/macro"

import { RadioCards } from "@/components/RadioCards"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { PickField, TextField } from "@/features/settings/inputs"
import { SettingsJson } from "@/features/settings/products/ChannelBasics"
import { AnonymousField, AppFields, OriginsField } from "@/features/settings/products/ChatFields"
import { chatChannelInput, chatErrorField } from "@/features/settings/products/chatForm"
import { emailErrorField, useEmailFieldErrors, type EmailField } from "@/features/settings/products/emailForm"
import { AddressField, SenderFields } from "@/features/settings/products/ReplyFields"
import { SES_REGIONS } from "@/features/settings/products/sesRegions"
import { SmtpFields, SmtpLogin } from "@/features/settings/products/SmtpFields"
import type { ChannelDraft, ReplyMethod } from "@/features/setup/channelDraft"
import type { Kind } from "@/features/setup/kinds"
import { ApiError } from "@/lib/api"

type Props = { d: ChannelDraft; set: (p: Partial<ChannelDraft>) => void; error: unknown }

function EmailFields({ d, set, error: failed }: Props) {
  const { t } = useLingui()
  const fieldErrors = useEmailFieldErrors()
  const bad = emailErrorField(failed)
  const taken = failed instanceof ApiError && failed.code === "email_address_taken"
  const error = (field: EmailField) =>
    bad !== field ? undefined : taken ? (
      <Trans>Another channel already receives mail at this address.</Trans>
    ) : (
      fieldErrors[field]
    )
  const p = { f: d.email, error, set: (next: Partial<typeof d.email>) => set({ email: { ...d.email, ...next } }) }
  const smtp = {
    id: "smtp",
    smtp: d.email,
    set: p.set,
    error: (field: "host" | "port" | "tls" | "username" | "password") => error(`smtp.${field}`),
  }
  return (
    <>
      <AddressField {...p} />
      <FieldSet>
        <FieldLegend variant="label">
          <Trans>How should replies go out?</Trans>
        </FieldLegend>
        <RadioCards<ReplyMethod>
          id="replies"
          label={t`Reply account`}
          value={d.method}
          options={[
            {
              value: "smtp",
              title: <Trans>Another SMTP server</Trans>,
              hint: <Trans>Your mail provider's or your own SMTP server</Trans>,
            },
            {
              value: "ses",
              title: <Trans>Amazon SES</Trans>,
              hint: <Trans>Send through your Amazon SES account with its SMTP credentials</Trans>,
            },
            {
              value: "none",
              title: <Trans>Only receive for now</Trans>,
              hint: <Trans>Mail arrives here; add a reply account when you are ready</Trans>,
            },
          ]}
          onChange={(method) => set({ method })}
        />
      </FieldSet>
      {d.method === "ses" && (
        <>
          <PickField
            id="ses-region"
            label={<Trans>Region</Trans>}
            hint={<Trans>The region of your SES account.</Trans>}
            placeholder={t`Choose a region`}
            value={d.region}
            options={SES_REGIONS.map((r) => [r, r] as const)}
            onChange={(region) => set({ region })}
          />
          <SmtpLogin {...smtp} />
        </>
      )}
      {d.method === "smtp" && <SmtpFields required {...smtp} />}
      {d.method !== "none" && <SenderFields {...p} />}
    </>
  )
}

export function ChannelFields({ kind, ...p }: Props & { kind: Kind }) {
  const { t } = useLingui()
  const { d, set, error } = p
  if (kind === "email") return <EmailFields {...p} />
  if (kind === "app") return <AppFields f={d.app} set={(next) => set({ app: { ...d.app, ...next } })} />
  if (kind === "api")
    return (
      <>
        <TextField
          id="api-name"
          label={<Trans>Name</Trans>}
          required
          maxLength={200}
          placeholder={t`Billing events`}
          value={d.name}
          onChange={(name) => set({ name })}
        />
        <SettingsJson value={d.settings} onChange={(settings) => set({ settings })} />
      </>
    )
  const chat = { f: d.chat, set: (next: Partial<typeof d.chat>) => set({ chat: { ...d.chat, ...next } }) }
  return (
    <>
      {kind === "docs" && (
        <TextField
          id="docs-name"
          label={<Trans>Site name</Trans>}
          hint={<Trans>Shown in the panel.</Trans>}
          required
          maxLength={200}
          placeholder={t`Acme docs`}
          value={d.name}
          onChange={(name) => set({ name })}
        />
      )}
      <OriginsField {...chat} input={chatChannelInput(d.chat)} refused={chatErrorField(error) === "allowed_origins"} />
      <AnonymousField {...chat} />
    </>
  )
}
