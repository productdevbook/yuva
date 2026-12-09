import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, ClockIcon, MessageSquareWarningIcon } from "lucide-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Box } from "@/features/broadcasts/Box"
import { useWithdrawSignoff } from "@/features/broadcasts/signoff/queries"
import type { Broadcast, BroadcastSignoff } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

export function SignoffBox({
  b,
  signoff,
  canWithdraw,
  onAnswer,
}: {
  b: Broadcast
  signoff: BroadcastSignoff
  canWithdraw: boolean
  onAnswer: () => void
}) {
  const { i18n } = useLingui()
  const withdraw = useWithdrawSignoff(b.id)
  if (signoff.state === "none") return null
  const who = signoff.requested_by?.name || undefined
  const reviewer = signoff.reviewer?.name
  const at = signoff.send_at ? formatDateTime(signoff.send_at, i18n.locale) : ""
  const asked = signoff.requested_at ? formatDateTime(signoff.requested_at, i18n.locale) : ""
  const changes = signoff.state === "changes_requested"
  return (
    <Box
      id="broadcast-signoff"
      tone={changes ? "warn" : "plain"}
      title={changes ? <Trans>Changes asked for</Trans> : <Trans>Waiting for a sign-off</Trans>}
    >
      <div className="flex flex-col gap-3 p-4 text-sm">
        <p className="flex items-start gap-2">
          {changes ? (
            <MessageSquareWarningIcon className="mt-0.5 size-4 shrink-0 text-warn" />
          ) : (
            <ClockIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          )}
          <span>
            {changes ? (
              <Trans>Change what they asked for, then ask again from Review and send.</Trans>
            ) : reviewer ? (
              <Trans>{reviewer} has to approve it before it is scheduled.</Trans>
            ) : (
              <Trans>An owner or admin has to approve it before it is scheduled.</Trans>
            )}
          </span>
        </p>
        {!changes && who && (
          <p className="text-muted-foreground">
            <Trans>
              Asked by {who} on {asked}.
            </Trans>
          </p>
        )}
        {changes && signoff.comment && (
          <p className="border-s-2 ps-3 whitespace-pre-wrap" dir="auto">
            {signoff.comment}
          </p>
        )}
        {!changes && signoff.note && (
          <p className="border-s-2 ps-3 whitespace-pre-wrap text-muted-foreground" dir="auto">
            {signoff.note}
          </p>
        )}
        {!changes && at && (
          <p className="text-muted-foreground">
            <Trans>Asked to go out on {at}.</Trans>
          </p>
        )}
        {signoff.stale && !changes && (
          <p className="flex items-start gap-2 text-warn">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
            <span>
              <Trans>Changed since it was asked for. The reviewer sees what is different.</Trans>
            </span>
          </p>
        )}
        <ErrorAlert error={withdraw.error} />
        {(signoff.can_answer || canWithdraw) && (
          <div className="flex flex-wrap gap-2">
            {signoff.can_answer && !changes && (
              <Button title="v" onClick={onAnswer}>
                <Trans>Review it</Trans>
              </Button>
            )}
            {canWithdraw && (
              <Button variant="outline" title="w" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
                {changes ? <Trans>Drop the request</Trans> : <Trans>Withdraw</Trans>}
              </Button>
            )}
          </div>
        )}
      </div>
    </Box>
  )
}
