import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { AddressInput } from "@/components/AddressInput"
import { FromInput, FromSelect } from "@/components/FromInput"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import type { MailState } from "@/features/compose/useMail"

const MAX_RECIPIENTS = 50

export function Row({
  label,
  htmlFor,
  action,
  children,
}: {
  label: React.ReactNode
  htmlFor: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex items-start gap-3 border-b px-3 py-1.5 focus-within:bg-muted/30">
      <label htmlFor={htmlFor} className="w-12 shrink-0 pt-2 text-sm text-muted-foreground">
        {label}
      </label>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">{children}</div>
      {action}
    </div>
  )
}

export function FromFields({ state, locked }: { state: MailState; locked: boolean }) {
  const { t } = useLingui()
  const { inboxes, mail, set, sender } = state
  if (inboxes.length < 2 && !sender.offered) return null
  return (
    <Row label={<Trans>From</Trans>} htmlFor="mail-inbox">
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
    </Row>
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
    <Row
      key={key}
      label={label}
      htmlFor={`mail-${key}`}
      action={
        !more && key === "to" ? (
          <Button type="button" variant="ghost" size="xs" className="mt-1.5 text-primary" onClick={() => setMore(true)}>
            <Trans>Add Cc or Bcc</Trans>
          </Button>
        ) : undefined
      }
    >
      <div className="min-w-0 [&_[data-slot=combobox-chips]]:border-0 [&_[data-slot=combobox-chips]]:bg-transparent [&_[data-slot=combobox-chips]]:px-0 [&_[data-slot=combobox-chips]]:focus-within:ring-0">
        <AddressInput
          id={`mail-${key}`}
          label={label}
          value={mail[key]}
          onChange={(next) => set({ [key]: next })}
          max={MAX_RECIPIENTS}
          autoFocus={key === "to" && mail.to.length === 0}
        />
      </div>
    </Row>
  ))
}
