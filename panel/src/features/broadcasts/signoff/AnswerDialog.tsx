import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SubmitRow } from "@/components/SubmitRow"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { problemOf, useUpdateBroadcast, type useReview } from "@/features/broadcasts/broadcastQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import { useSendAt } from "@/features/broadcasts/sendAt"
import { SendWhen } from "@/features/broadcasts/SendWhen"
import { useAnswerSignoff } from "@/features/broadcasts/signoff/queries"
import type { Broadcast, BroadcastSignoff, BroadcastSignoffChange } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

type FieldKey = BroadcastSignoffChange["field"]

function useFieldNames(): Record<FieldKey, string> {
  const { t } = useLingui()
  return {
    subject: t`Subject`,
    preheader: t`Preview text`,
    translations: t`Language versions`,
    design: t`Design`,
    send_at: t`Send time`,
    audience: t`Recipients`,
    channel: t`Sending channel`,
    pace: t`Sending pace`,
    send_window: t`Sending hours`,
    click_tracking: t`Click tracking`,
    utm: t`Campaign tags`,
  }
}

function Changes({ signoff }: { signoff: BroadcastSignoff }) {
  const { i18n } = useLingui()
  const names = useFieldNames()
  const changes = signoff.changes_since
  if (!changes || changes.items.length === 0) return null
  const at = formatDateTime(changes.at, i18n.locale)
  const by = changes.by.name
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h3 className="font-medium">
        <Trans>Changed since {at}</Trans>
      </h3>
      <ul className="flex flex-col divide-y rounded-lg border">
        {changes.items.map((c) => (
          <li key={c.field} className="grid gap-1 p-3 sm:grid-cols-[8rem_1fr]">
            <span className="text-muted-foreground">{names[c.field]}</span>
            <span className="flex flex-col gap-0.5 wrap-anywhere" dir="auto">
              <span className="text-muted-foreground line-through">{c.before || "—"}</span>
              <span>{c.after || "—"}</span>
            </span>
          </li>
        ))}
      </ul>
      {by && (
        <p className="text-xs text-muted-foreground">
          <Trans>Last change by {by}.</Trans>
        </p>
      )}
    </section>
  )
}

export function AnswerDialog({
  b,
  signoff,
  review,
  onClose,
}: {
  b: Broadcast
  signoff: BroadcastSignoff
  review: ReturnType<typeof useReview>
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const send = useSendAt(b)
  const update = useUpdateBroadcast(b.id)
  const answer = useAnswerSignoff(b.id)
  const [comment, setComment] = useState("")
  const [checked, setChecked] = useState(false)
  const [other, setOther] = useState(false)
  const count = review.data?.recipients ?? 0
  const people = num(count)
  const asked = signoff.send_at
  const choosing = !asked || other
  const text = comment.trim()
  const who = signoff.requested_by?.name || t`The author`
  const askedAt = asked ? formatDateTime(asked, i18n.locale) : ""
  const run = (decision: "approve" | "request_changes") =>
    answer.mutate(
      {
        decision,
        revision: signoff.revision,
        comment: text || undefined,
        ...(decision === "approve"
          ? { confirm_recipients: count, ...(choosing && send.local ? { send_at_local: send.local } : {}) }
          : {}),
      },
      { onSuccess: onClose }
    )
  const problem = problemOf(answer.error)
  return (
    <PanelDialog
      title={<Trans>Review “{b.name}”</Trans>}
      description={<Trans>{who} asks you to approve this broadcast. Approving schedules it.</Trans>}
      className="sm:max-w-xl"
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          run("approve")
        }}
      >
        <div className="-m-1 flex max-h-[65svh] flex-col gap-5 overflow-y-auto p-1">
          {signoff.note && (
            <p className="border-s-2 ps-3 text-sm whitespace-pre-wrap" dir="auto">
              {signoff.note}
            </p>
          )}
          <Changes signoff={signoff} />
          <section className="flex flex-col gap-1 text-sm">
            <h3 className="font-medium">{b.subject}</h3>
            {review.data ? (
              <p className="text-muted-foreground">
                <Trans>Goes to {people} people.</Trans>
              </p>
            ) : (
              <RowSkeletons count={1} />
            )}
          </section>
          {asked && (
            <div className="flex flex-col gap-2 text-sm">
              <p>
                <Trans>The author asked for {askedAt}.</Trans>
              </p>
              <Button type="button" variant="link" className="self-start px-0" onClick={() => setOther(!other)}>
                {other ? <Trans>Use the time they asked for</Trans> : <Trans>Pick another time</Trans>}
              </Button>
            </div>
          )}
          {choosing && <SendWhen b={b} send={send} update={update} />}
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="signoff-comment">
                <Trans>Comment</Trans>
              </FieldLabel>
              <Textarea
                id="signoff-comment"
                value={comment}
                maxLength={1000}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t`Needed to ask for changes`}
              />
            </Field>
            <Field orientation="horizontal">
              <Checkbox
                id="signoff-confirm"
                checked={checked}
                disabled={!review.data}
                onCheckedChange={(on) => setChecked(on === true)}
              />
              <FieldLabel htmlFor="signoff-confirm" className="font-normal">
                <Trans>I checked it and it goes to {people} people.</Trans>
              </FieldLabel>
            </Field>
          </FieldGroup>
          {problem?.code === "audience_changed" && (
            <Alert>
              <AlertDescription>
                <Trans>The number of recipients changed. Check the new count and confirm again.</Trans>
              </AlertDescription>
            </Alert>
          )}
          <ErrorAlert error={answer.error} />
        </div>
        <SubmitRow
          start={
            <Button
              type="button"
              variant="outline"
              className="me-auto"
              disabled={!text || answer.isPending}
              onClick={() => run("request_changes")}
            >
              <Trans>Ask for changes</Trans>
            </Button>
          }
          submit={<Trans>Approve and schedule</Trans>}
          busy={answer.isPending}
          ready={checked && !!review.data && count > 0 && (!choosing || send.valid)}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
