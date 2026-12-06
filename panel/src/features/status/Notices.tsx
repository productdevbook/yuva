import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { useCancelNotice } from "@/features/status/monitorQueries"
import type { StatusNotice, StatusNoticeSkipReason } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"

function useReasons(): Record<StatusNoticeSkipReason, string> {
  const { t } = useLingui()
  return {
    rate: t`The page already sent 10 notices in the last hour`,
    suspended: t`The workspace may not send bulk mail now`,
    email_off: t`E-mail subscribers are off`,
    unpublished: t`The page or the incident is not public`,
    sender_not_ready: t`The sending channel cannot send`,
    no_recipients: t`No subscriber matched`,
    nothing_earlier: t`This was a closing notice and no earlier notice was sent, so nobody had heard of the incident`,
    closed_quietly: t`The incident was closed without notifying subscribers`,
  }
}

export function Notices({ pageId, notices }: { pageId: string; notices: StatusNotice[] }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const reasons = useReasons()
  const cancel = useCancelNotice(pageId)
  if (notices.length === 0) return null
  const states: Record<StatusNotice["state"], (n: StatusNotice) => string> = {
    pending: (n) => {
      const due = formatDateTime(n.due_at, i18n.locale)
      return t`Scheduled for ${due}`
    },
    sending: () => t`Sending`,
    sent: () => t`Sent`,
    cancelled: () => t`Cancelled`,
    skipped: () => t`Not sent`,
  }
  const counts = ({ counts: { sent, failed, bounced, skipped } }: StatusNotice) =>
    [
      sent > 0 && t`Sent: ${sent}`,
      failed > 0 && t`Failed: ${failed}`,
      bounced > 0 && t`Bounced: ${bounced}`,
      skipped > 0 && t`Skipped: ${skipped}`,
    ]
      .filter(Boolean)
      .join(" · ")
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold">
        <Trans>Notices to subscribers</Trans>
      </h2>
      <ul className="flex flex-col gap-3">
        {notices.map((n) => (
          <li key={n.id} className="flex flex-col items-start gap-1">
            {states[n.state](n)}
            <span className="text-muted-foreground">
              {n.state === "skipped" && n.skip_reason ? reasons[n.skip_reason] : counts(n)}
            </span>
            {n.state === "pending" && canManage && (
              <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={() => cancel.mutate(n.id)}>
                <Trans>Do not send</Trans>
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ErrorAlert error={cancel.error} />
    </section>
  )
}
