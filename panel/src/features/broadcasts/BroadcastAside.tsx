import { Trans, useLingui } from "@lingui/react/macro"

import { Side } from "@/components/Side"
import { useDetails, type DetailKey } from "@/features/broadcasts/Details"
import { BOUNCE_LIMIT, COMPLAINT_LIMIT, RateBar } from "@/features/broadcasts/sending/Rates"
import type { Broadcast } from "@/lib/api"

export const ASIDE_KEYS: DetailKey[] = ["lists", "from", "pace", "hours", "started", "finished"]

export function BroadcastAside({ b, all }: { b: Broadcast; all?: boolean }) {
  const { t } = useLingui()
  const rows = useDetails(b).filter(([, , key]) => all || (key && ASIDE_KEYS.includes(key)))
  const c = b.counts
  return (
    <>
      {rows.map(([label, value]) => (
        <Side key={label} title={label}>
          <div className="wrap-anywhere">{value}</div>
        </Side>
      ))}
      {b.started_at && c.sent > 0 && (
        <Side title={<Trans>Pause limits</Trans>}>
          <RateBar label={t`Bounced`} count={c.bounced} of={c.sent} limit={BOUNCE_LIMIT} />
          <RateBar label={t`Reported as spam`} count={c.complained} of={c.sent} limit={COMPLAINT_LIMIT} />
          <p className="text-xs text-muted-foreground">
            <Trans>A broadcast that reaches a limit pauses itself.</Trans>
          </p>
        </Side>
      )}
    </>
  )
}
