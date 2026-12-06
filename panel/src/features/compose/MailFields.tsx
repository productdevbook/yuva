import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { AddressInput } from "@/components/AddressInput"
import { FromInput, FromSelect } from "@/components/FromInput"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import type { MailState } from "@/features/compose/useMail"

const MAX_RECIPIENTS = 50

export function FromFields({ state, locked }: { state: MailState; locked: boolean }) {
  const { t } = useLingui()
  const { inboxes, mail, set, sender } = state
  if (inboxes.length < 2 && !sender.offered) return null
  return (
    <Field>
      <FieldLabel htmlFor="mail-inbox">
        <Trans>From</Trans>
      </FieldLabel>
      <div className="flex flex-col gap-2 sm:flex-row">
        {inboxes.length > 1 && !locked && (
          <PickSelect
            id="mail-inbox"
            label={t`From`}
            value={mail.inboxId}
            options={inboxes.map((i) => [i.id, i.name])}
            onChange={(inboxId) => set({ inboxId, design: undefined })}
          />
        )}
        {sender.domain ? (
          <FromInput
            domain={sender.domain}
            value={state.typedFrom ?? sender.channelFrom}
            onChange={state.setTypedFrom}
            placeholder={sender.channelFrom || undefined}
            suggestions={sender.options}
            problem={sender.problem}
            missing={sender.missing}
          />
        ) : (
          sender.offered && (
            <FromSelect
              channel={sender.channel}
              senders={sender.senders}
              value={state.pickedFrom}
              onChange={state.setPickedFrom}
            />
          )
        )}
      </div>
    </Field>
  )
}

export function ToFields({ state }: { state: MailState }) {
  const { t } = useLingui()
  const { mail, set } = state
  const [more, setMore] = useState(mail.cc.length + mail.bcc.length > 0)
  const rows = [
    { key: "to" as const, label: t`To` },
    ...(more
      ? [
          { key: "cc" as const, label: t`Cc` },
          { key: "bcc" as const, label: t`Bcc` },
        ]
      : []),
  ]
  return rows.map(({ key, label }) => (
    <Field key={key}>
      <div className="flex items-center justify-between">
        <FieldLabel htmlFor={`mail-${key}`}>{label}</FieldLabel>
        {!more && (
          <Button type="button" variant="ghost" size="xs" onClick={() => setMore(true)}>
            <Trans>Add Cc or Bcc</Trans>
          </Button>
        )}
      </div>
      <AddressInput
        id={`mail-${key}`}
        label={label}
        value={mail[key]}
        onChange={(next) => set({ [key]: next })}
        max={MAX_RECIPIENTS}
        autoFocus={key === "to" && mail.to.length === 0}
      />
    </Field>
  ))
}
