import { Trans, useLingui } from "@lingui/react/macro"

import { AddressInput } from "@/components/AddressInput"
import { FromInput, FromSelect } from "@/components/FromInput"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { CC_ID, FROM_ID } from "@/features/conversation/composer/RecipientLine"
import type { Reply } from "@/features/conversation/composer/useReply"
import { useErrorText } from "@/lib/errors"

function Row({ id, label, children }: { id?: string; label: React.ReactNode; children: React.ReactNode }) {
  return (
    <Field orientation="horizontal">
      <FieldLabel htmlFor={id} className="w-12 flex-none">
        {label}
      </FieldLabel>
      {children}
    </Field>
  )
}

export function RecipientFields({ to, reply }: { to: string; reply: Reply }) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const { cc, unverified, everyone, fields, set, sender, fromFailure } = reply
  return (
    <FieldGroup className="gap-2">
      <Row label={<Trans>To</Trans>}>
        <span className="min-w-0 flex-1 truncate">{to}</span>
        {!everyone && (
          <Button type="button" variant="outline" size="xs" onClick={() => set({ cc: undefined })}>
            <Trans>Reply all</Trans>
          </Button>
        )}
      </Row>
      <Row id={CC_ID} label={<Trans>Cc</Trans>}>
        <AddressInput id={CC_ID} label={t`Cc`} value={cc} onChange={(next) => set({ cc: next })} />
      </Row>
      {unverified.map((address) => (
        <Field key={address} orientation="horizontal">
          <FieldDescription className="min-w-0 flex-1 ps-15">
            <span className="break-all text-foreground">{address}</span>{" "}
            <Trans>Not included: the sender is not verified</Trans>
          </FieldDescription>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => set({ cc: [...cc, address] })}
            aria-label={t`Add ${address}`}
          >
            <Trans>Add</Trans>
          </Button>
        </Field>
      ))}
      <Row id="reply-bcc" label={<Trans>Bcc</Trans>}>
        <AddressInput id="reply-bcc" label={t`Bcc`} value={fields.bcc} onChange={(bcc) => set({ bcc })} />
      </Row>
      {sender.offered && (
        <Row id={FROM_ID} label={<Trans>From</Trans>}>
          {sender.domain ? (
            <FromInput
              id={FROM_ID}
              domain={sender.domain}
              value={sender.value}
              onChange={reply.changeFrom}
              placeholder={sender.fallback || undefined}
              suggestions={sender.options}
              problem={sender.problem}
              missing={sender.missing}
              error={fromFailure && !sender.problem ? errorText(fromFailure) : undefined}
            />
          ) : (
            <FromSelect
              id={FROM_ID}
              channel={sender.channel}
              senders={sender.senders}
              value={sender.picked}
              onChange={reply.pickFrom}
            />
          )}
        </Row>
      )}
      {fromFailure && !sender.domain && <FieldError>{errorText(fromFailure)}</FieldError>}
    </FieldGroup>
  )
}
