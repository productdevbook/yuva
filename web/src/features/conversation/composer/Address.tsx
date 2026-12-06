import { Trans, useLingui } from "@lingui/react/macro"

import { AddressChips } from "@/components/common/AddressChips"
import { FromField, FromPicker, sendingAddress } from "@/components/common/FromPicker"
import { useErrorText } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { useSuggestions } from "@/features/conversation/composer/useSuggestions"
import type { Reply } from "@/features/conversation/composer/useReply"

const row = "flex items-start gap-2"
const label = "w-11 shrink-0 pt-1.5 text-caption text-muted-foreground"

export function AddressLine({ to, reply, onOpen }: { to: string; reply: Reply; onOpen: () => void }) {
  const { t } = useLingui()
  const { cc, fields, sender } = reply
  const own = sender.domain ? sender.value : sender.picked
  const parts = [
    `${t`To`} ${to}`,
    cc.length > 0 && `${t`Cc`} ${cc.join(", ")}`,
    fields.bcc.length > 0 && `${t`Bcc`} ${fields.bcc.join(", ")}`,
    own && `${t`From`} ${own}`,
  ].filter(Boolean)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={false}
      className="min-w-0 truncate rounded-sm text-start text-caption text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      data-testid="composer-email-to"
    >
      {parts.join(" · ")}
    </button>
  )
}

export function AddressFields({
  to,
  reply,
  ccRef,
  fromRef,
}: {
  to: string
  reply: Reply
  ccRef: React.Ref<HTMLInputElement>
  fromRef: React.RefObject<HTMLInputElement | HTMLSelectElement | null>
}) {
  const { t } = useLingui()
  const errorText = useErrorText()
  const ccHints = useSuggestions()
  const bccHints = useSuggestions()
  const { cc, unverified, everyone, fields, set, sender, fromFailure } = reply
  return (
    <div className="flex flex-col gap-1.5 px-3 pt-2" data-testid="composer-recipients">
      <div className={row}>
        <span className={label}>
          <Trans>To</Trans>
        </span>
        <span className="min-w-0 flex-1 truncate pt-1 text-small">{to}</span>
        {!everyone && (
          <Button variant="plain" size="bar" onClick={() => reply.copyAll()} data-testid="composer-reply-all">
            <Trans>Reply all</Trans>
          </Button>
        )}
      </div>
      <div className={row}>
        <span className={label}>
          <Trans>Cc</Trans>
        </span>
        <AddressChips
          ref={ccRef}
          label={t`Cc`}
          value={cc}
          onChange={(next) => set({ cc: next })}
          testId="composer-cc"
          className="min-w-0 flex-1"
          {...ccHints}
        />
      </div>
      {unverified.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 ps-13" data-testid="composer-unverified">
          {unverified.map((a, i) => (
            <li key={a} className="flex min-w-0 items-center gap-2 text-caption text-muted-foreground">
              <span className="min-w-0 flex-1">
                <span className="break-all text-foreground">{a}</span>{" "}
                <Trans>Not included: the sender is not verified</Trans>
              </span>
              <Button
                variant="line"
                size="bar"
                onClick={() => set({ cc: [...cc, a] })}
                aria-label={t`Add ${unverified[i]}`}
                data-testid="composer-unverified-add"
              >
                <Trans>Add</Trans>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className={row}>
        <span className={label}>
          <Trans>Bcc</Trans>
        </span>
        <AddressChips
          label={t`Bcc`}
          value={fields.bcc}
          onChange={(bcc) => set({ bcc })}
          testId="composer-bcc"
          className="min-w-0 flex-1"
          {...bccHints}
        />
      </div>
      {fields.bcc.length > 0 && (
        <p className="m-0 ps-13 text-caption text-muted-foreground">
          <Trans>Bcc recipients get the mail but are hidden from everyone else, including the contact.</Trans>
        </p>
      )}
      {sender.offered && (
        <div className={row} data-testid="composer-from">
          <span className={label}>
            <Trans>From</Trans>
          </span>
          {sender.domain ? (
            <FromField
              ref={fromRef as React.RefObject<HTMLInputElement>}
              className="min-w-0 flex-1"
              domain={sender.domain}
              value={sender.value}
              onChange={reply.changeFrom}
              placeholder={sender.fallback || undefined}
              suggestions={sender.options}
              problem={sender.problem}
              missing={sender.missing}
              error={fromFailure && !sender.problem ? errorText(fromFailure) : undefined}
              testId="composer-from-field"
            />
          ) : (
            <FromPicker
              ref={fromRef as React.RefObject<HTMLSelectElement>}
              className="min-w-0"
              channelAddress={sendingAddress(sender.channel)}
              senders={sender.senders}
              value={sender.picked}
              onChange={reply.pickFrom}
              testId="composer-from-picker"
            />
          )}
        </div>
      )}
      {fromFailure && !sender.domain && (
        <p role="alert" className="m-0 ps-13 text-caption text-destructive" data-testid="composer-from-note">
          {errorText(fromFailure)}
        </p>
      )}
    </div>
  )
}
