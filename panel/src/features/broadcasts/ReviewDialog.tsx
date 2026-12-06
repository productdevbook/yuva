import { Trans } from "@lingui/react/macro"
import { useEffect, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SubmitRow } from "@/components/SubmitRow"
import { problemOf, useSchedule, useUpdateBroadcast, type useReview } from "@/features/broadcasts/broadcastQueries"
import { Checklist } from "@/features/broadcasts/Checklist"
import { ConfirmSend, ConfirmTitle } from "@/features/broadcasts/ConfirmSend"
import type { Spot } from "@/features/broadcasts/review"
import { useSendAt } from "@/features/broadcasts/sendAt"
import { SendWhen } from "@/features/broadcasts/SendWhen"
import { StartFields } from "@/features/broadcasts/StartFields"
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
  const inboxName = useInboxes().data?.find((i) => i.id === b.inbox_id)?.name ?? ""
  const send = useSendAt(b)
  const schedule = useSchedule(b.id)
  const update = useUpdateBroadcast(b.id)
  const { mutate: save } = update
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
      title={triggered ? <Trans>Review and start</Trans> : <Trans>Review and send</Trans>}
      className="sm:max-w-xl"
      onClose={onClose}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault()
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
          <ErrorAlert error={saveError ?? update.error} />
        </div>
        <SubmitRow
          submit={<Trans>Continue</Trans>}
          ready={!!review?.ready && send.valid && synced && allowed}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
