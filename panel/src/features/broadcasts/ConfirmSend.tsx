import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { useNumber } from "@/features/broadcasts/numbers"
import { usePaceSummary } from "@/features/broadcasts/pace"
import type { SendAt } from "@/features/broadcasts/sendAt"
import { useTriggerSentence } from "@/features/broadcasts/trigger"
import type { Broadcast } from "@/lib/api"

export function ConfirmTitle({ b, send }: { b: Broadcast; send: SendAt }) {
  const { name } = b
  const { when } = send
  if (b.kind === "triggered")
    return send.at ? (
      <Trans>
        Start “{name}” on {when}?
      </Trans>
    ) : (
      <Trans>Start “{name}” now?</Trans>
    )
  return send.at ? (
    <Trans>
      Send “{name}” on {when}?
    </Trans>
  ) : (
    <Trans>Send “{name}” now?</Trans>
  )
}

export function ConfirmSend({
  b,
  send,
  from,
  count,
  changed,
  error,
  pending,
  onBack,
  onConfirm,
}: {
  b: Broadcast
  send: SendAt
  from?: string
  count: number
  changed: boolean
  error: unknown
  pending: boolean
  onBack: () => void
  onConfirm: () => void
}) {
  const { t } = useLingui()
  const num = useNumber()
  const pace = usePaceSummary()(b.pace)
  const sentence = useTriggerSentence(b)
  const recipients = num(count)
  const triggered = b.kind === "triggered"
  return (
    <>
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-base font-semibold">
          {!triggered ? (
            <Plural value={count} one="It goes to # recipient." other="It goes to # recipients." />
          ) : count === 0 ? (
            <Trans>Nobody who signed in before gets it.</Trans>
          ) : (
            <Plural
              value={count}
              one="# person who signed in before gets it too."
              other="# people who signed in before get it too."
            />
          )}
        </p>
        <p>{[from && t`From ${from}`, pace].filter(Boolean).join(" · ")}</p>
        <p className="text-muted-foreground">
          {triggered ? (
            <Trans>
              Mails go out {sentence}, once to each person. Pausing stops sending but keeps counting people who sign in,
              so nobody is missed. You can stop it for good at any time.
            </Trans>
          ) : (
            <Trans>
              The recipients are taken when sending starts: people who subscribe later do not get it, and anyone who
              unsubscribes before their mail goes out is skipped. You can pause or cancel while it sends.
            </Trans>
          )}
        </p>
        {send.at && (
          <p className="text-muted-foreground">
            <Trans>Until it starts you can go back to a draft.</Trans>
          </p>
        )}
      </div>
      {changed ? (
        <Alert role="alert">
          <TriangleAlertIcon className="text-warn" />
          <AlertDescription>
            <Trans>
              The number of recipients changed while you looked. It is {recipients} now. Confirm again to send to them.
            </Trans>
          </AlertDescription>
        </Alert>
      ) : (
        <ErrorAlert error={error} />
      )}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onBack}>
          <Trans>Back</Trans>
        </Button>
        {/* The second half of a double click on Continue can land here. */}
        <Button type="button" disabled={pending} onClick={(e) => e.detail < 2 && onConfirm()}>
          {pending && <Spinner data-icon="inline-start" />}
          {send.at ? <Trans>Schedule</Trans> : triggered ? <Trans>Start now</Trans> : <Trans>Send now</Trans>}
        </Button>
      </DialogFooter>
    </>
  )
}
