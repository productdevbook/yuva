import { Trans, useLingui } from "@lingui/react/macro"

import { Meter } from "@/features/broadcasts/Box"
import { useNumber } from "@/features/broadcasts/numbers"
import type { BroadcastsStatus, WorkspaceBroadcasts } from "@/lib/api"
import { cn } from "@/lib/utils"

export function useStatusText(): Record<BroadcastsStatus, string> {
  const { t } = useLingui()
  return {
    allowed: t`Allowed to send`,
    approval_required: t`Needs the operator's approval`,
    approval_requested: t`Waiting for the operator`,
    suspended: t`Suspended`,
  }
}

export function SendingStatus({ broadcasts }: { broadcasts: WorkspaceBroadcasts }) {
  const text = useStatusText()
  return (
    <span className={cn("font-medium", broadcasts.status === "allowed" ? "text-good" : "text-late")}>
      {text[broadcasts.status]}
    </span>
  )
}

export function Daily({ broadcasts }: { broadcasts: WorkspaceBroadcasts }) {
  const { i18n } = useLingui()
  const num = useNumber()
  const sent = num(broadcasts.sent_today)
  const limit = broadcasts.daily_limit
  const resumes = new Date(Date.UTC(2000, 0, 1)).toLocaleTimeString(i18n.locale, {
    hour: "2-digit",
    minute: "2-digit",
  })
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span>
          <Trans>Sent today</Trans>
        </span>
        <span className="tabular-nums">
          <span className="font-medium">{sent}</span>
          {limit !== undefined && <span className="text-muted-foreground"> / {num(limit)}</span>}
        </span>
      </span>
      {limit !== undefined && <Meter value={broadcasts.sent_today} limit={limit} />}
      <span className="text-xs text-muted-foreground">
        {limit !== undefined ? (
          <Trans>
            The workspace's daily limit, all broadcasts together. When it is reached, sending goes on at {resumes}{" "}
            (00:00 UTC).
          </Trans>
        ) : (
          <Trans>This workspace has no daily limit.</Trans>
        )}
      </span>
    </div>
  )
}
