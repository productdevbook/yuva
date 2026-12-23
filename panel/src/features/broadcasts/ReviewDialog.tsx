import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { TriangleAlertIcon } from "lucide-react"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { RadioCards } from "@/components/RadioCards"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SubmitRow } from "@/components/SubmitRow"
import { problemOf, useSchedule, useUpdateBroadcast, type useReview } from "@/features/broadcasts/broadcastQueries"
import { Checklist } from "@/features/broadcasts/Checklist"
import { ConfirmSend, ConfirmTitle } from "@/features/broadcasts/ConfirmSend"
import { useNumber } from "@/features/broadcasts/numbers"
import type { Spot } from "@/features/broadcasts/review"
import { useSendAt } from "@/features/broadcasts/sendAt"
import { SendWhen } from "@/features/broadcasts/SendWhen"
import { ANYONE, RequestFields } from "@/features/broadcasts/signoff/RequestFields"
import { useRequestSignoff } from "@/features/broadcasts/signoff/queries"
import { useSignoff } from "@/features/broadcasts/signoff/queries"
import { StartFields } from "@/features/broadcasts/StartFields"
import { useListNames } from "@/features/broadcasts/trigger"
import type { Broadcast } from "@/lib/api"
import { useInboxes } from "@/lib/workspace"

export function ReviewDialog({
  b,
  review: query,
  saving,
  saveError,
  from,
  onFix,
  onClose,
}: {
  b: Broadcast
  review: ReturnType<typeof useReview>
  saving: boolean
  saveError: unknown
  from?: string
  onFix: (spot: Spot) => void
  onClose: () => void
}) {
  const review = query.data
  const triggered = b.kind === "triggered"
  const service = triggered && b.trigger?.basis === "service"
  const event = b.trigger?.event ?? "contact_identified"
  const backfill = triggered && event !== "attribute_changed"
  const stored = b.trigger?.backfill_days ?? 0
  const { t } = useLingui()
  const num = useNumber()
  const listName = useListNames(b.inbox_id)
  const inboxName = useInboxes().data?.find((i) => i.id === b.inbox_id)?.name ?? ""
  const send = useSendAt(b)
  const schedule = useSchedule(b.id)
  const update = useUpdateBroadcast(b.id)
  const { mutate: save } = update
  const policy = !!review?.items.some((i) => i.key === "signoff")
  const signoff = useSignoff(b, policy)
  const request = useRequestSignoff(b.id)
  const [note, setNote] = useState("")
  const [reviewer, setReviewer] = useState(ANYONE)
  const [confirming, setConfirming] = useState(false)
  const [confirmed, setConfirmed] = useState<number | null>(null)
  const [days, setDays] = useState(String(stored))
  const [serviceOk, setServiceOk] = useState(false)
  const daysValid = /^\d{1,2}$/.test(days) && Number(days) <= 30
  const settled = !saving && !saveError && !update.isPending && !query.isFetching
  const synced = settled && (!backfill || (daysValid && Number(days) === stored))
  const count = confirmed ?? review?.recipients ?? 0
  const allowed = triggered ? !service || serviceOk : count > 0

  useEffect(() => {
    if (!backfill || !daysValid || Number(days) === stored) return
    const timer = setTimeout(() => save({ trigger: { backfill_days: Number(days) } }), 500)
    return () => clearTimeout(timer)
  }, [backfill, daysValid, days, stored, save])

  const ready = !!review && (review.ready || review.items.every((i) => i.status !== "blocking" || i.key === "signoff"))
  const ask = () =>
    request.mutate(
      {
        note: note.trim() || undefined,
        reviewer_id: reviewer === ANYONE ? undefined : reviewer,
        send_at_local: send.local,
      },
      { onSuccess: onClose }
    )
  const submit = () =>
    schedule.mutate(
      {
        send_at_local: send.local,
        confirm_recipients: count,
        confirm_service: service ? true : undefined,
      },
      {
        onSuccess: onClose,
        onError: (err) => {
          const p = problemOf(err)
          if (p?.code === "audience_changed" && p.recipients !== undefined) setConfirmed(p.recipients)
        },
      }
    )

  if (!triggered && !policy) {
    const people = count
    const audience = plural(people, { one: "# subscriber", other: "# subscribers" })
    const lists = b.audience.list_ids.map((id) => listName(id)).join(", ")
    const { name } = b
    const blocking = review?.items.filter((i) => i.status === "blocking") ?? []
    const changed = problemOf(schedule.error)?.code === "audience_changed"
    const recipients = num(count)
    return (
      <PanelDialog
        title={<Trans>Send {name}</Trans>}
        className="sm:max-w-lg"
        onClose={() => !schedule.isPending && onClose()}
      >
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <div className="-m-1 flex max-h-[65svh] flex-col gap-4 overflow-y-auto p-1 text-sm">
            <p>
              <Trans>
                The e-mail goes to <strong>{audience}</strong> on {lists}. Sent e-mail cannot be taken back.
              </Trans>
            </p>
            <RadioCards
              id="send-when"
              label={t`When`}
              value={send.mode}
              options={[
                { value: "now", title: t`Now`, hint: t`Sending starts at once` },
                { value: "later", title: t`Later`, hint: t`On a day and at a time you pick` },
              ]}
              onChange={send.setMode}
            />
            {send.mode === "later" && <SendWhen b={b} send={send} update={update} bare />}
            {!b.last_test_at && (
              <Alert>
                <TriangleAlertIcon className="text-warn" />
                <AlertDescription>
                  <Trans>You have not sent a test yet. We suggest sending yourself one before you send.</Trans>
                </AlertDescription>
              </Alert>
            )}
            {review && blocking.length > 0 && (
              <Checklist
                b={b}
                review={{ ...review, items: blocking }}
                onFix={(spot) => {
                  onClose()
                  onFix(spot)
                }}
              />
            )}
            {!review && query.error && <ErrorAlert error={query.error} />}
            {changed ? (
              <Alert role="alert">
                <TriangleAlertIcon className="text-warn" />
                <AlertDescription>
                  <Trans>
                    The number of recipients changed while you looked. It is {recipients} now. Confirm again to send to
                    them.
                  </Trans>
                </AlertDescription>
              </Alert>
            ) : (
              <ErrorAlert error={schedule.error ?? saveError ?? update.error} />
            )}
          </div>
          <SubmitRow
            submit={
              send.at
                ? plural(people, { one: "Schedule for # person", other: "Schedule for # people" })
                : plural(people, { one: "Send to # person now", other: "Send to # people now" })
            }
            busy={schedule.isPending}
            ready={!!review?.ready && send.valid && settled && people > 0}
            onCancel={onClose}
          />
        </form>
      </PanelDialog>
    )
  }
  if (confirming)
    return (
      <PanelDialog title={<ConfirmTitle b={b} send={send} />} onClose={() => !schedule.isPending && onClose()}>
        <ConfirmSend
          b={b}
          send={send}
          from={from}
          count={count}
          changed={problemOf(schedule.error)?.code === "audience_changed"}
          error={schedule.error}
          pending={schedule.isPending}
          onBack={() => setConfirming(false)}
          onConfirm={submit}
        />
      </PanelDialog>
    )
  return (
    <PanelDialog
      title={
        triggered ? (
          <Trans>Review and start</Trans>
        ) : policy ? (
          <Trans>Ask for a sign-off</Trans>
        ) : (
          <Trans>Review and send</Trans>
        )
      }
      className="sm:max-w-xl"
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (policy) return ask()
          schedule.reset()
          setConfirmed(null)
          setConfirming(true)
        }}
      >
        <div className="-m-1 flex max-h-[65svh] flex-col gap-6 overflow-y-auto p-1">
          {review ? (
            <Checklist
              b={b}
              review={review}
              onFix={(spot) => {
                onClose()
                onFix(spot)
              }}
            />
          ) : query.error ? (
            <ErrorAlert error={query.error} />
          ) : (
            <RowSkeletons count={5} />
          )}
          {triggered && (
            <StartFields
              event={event}
              days={days}
              valid={daysValid}
              synced={synced}
              count={count}
              onDays={setDays}
              service={service ? { inboxName, checked: serviceOk, onChange: setServiceOk } : null}
            />
          )}
          <SendWhen b={b} send={send} update={update} />
          {policy && (
            <>
              <p className="text-sm text-muted-foreground">
                <Trans>With “Send now” it goes out as soon as someone approves it.</Trans>
              </p>
              <RequestFields
                signoff={signoff.data}
                note={note}
                reviewer={reviewer}
                onNote={setNote}
                onReviewer={setReviewer}
              />
            </>
          )}
          <ErrorAlert error={saveError ?? update.error ?? request.error} />
        </div>
        <SubmitRow
          submit={policy ? <Trans>Ask for sign-off</Trans> : <Trans>Continue</Trans>}
          busy={request.isPending}
          ready={(policy ? ready : !!review?.ready) && send.valid && synced && allowed}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
